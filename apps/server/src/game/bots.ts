import {
  DEFAULT_SETTINGS,
  destinationPoint,
  distanceMeters,
  type GameSettings,
  type LatLng,
  type Profile,
  type Team,
} from '@traque/shared';
import type { GameRoom, Player } from './GameRoom';

// ============================================================================
// Démo contre des bots. Les bots « vivent » sur le serveur : à chaque tic, ils se
// déplacent comme des joueurs à pied. Ils respectent les mêmes règles que tout le
// monde (un bot chasseur ne connaît les fuyards que par les pings, comme un humain).
// ============================================================================

const BOT_PROFILES: Profile[] = [
  { name: 'Bot Renard', color: '#FF8A00', avatar: '🦊' },
  { name: 'Bot Loup', color: '#7C5CFF', avatar: '🐺' },
  { name: 'Bot Hibou', color: '#22D3A6', avatar: '🦉' },
  { name: 'Bot Raton', color: '#FFD60A', avatar: '🦝' },
];

/** Vitesses de marche/course des bots (m/s). */
const RUNNER_SPEED = 2;
const HUNTER_SPEED = 2.4;
/** Un bot chasseur « voit » un fuyard à moins de 25 m (comme dans la vraie vie). */
const BOT_SIGHT_M = 25;
/** Distance max pour qu'un bot fuyard accepte une prise annoncée par un humain. */
const BOT_ACCEPT_CATCH_M = 40;
/** Délai de réponse d'un bot à une prise (ms). */
const BOT_REPLY_MS = 2000;

/** Paramètres d'une démo : courte et dans une petite zone autour du joueur. */
export function demoSettings(center: LatLng): GameSettings {
  return {
    ...DEFAULT_SETTINGS,
    durationMin: 10,
    headStartMin: 1,
    pingIntervalMin: 2,
    zone: { enabled: true, center, diameterM: 600 },
    shrink: { enabled: true, finalDiameterM: 300, intervalMin: 3 },
  };
}

/** Bots à ajouter selon l'équipe choisie par le joueur. */
export function demoBots(humanTeam: Team): { team: Team; profile: Profile }[] {
  const [a, b, c] = BOT_PROFILES as [Profile, Profile, Profile];
  return humanTeam === 'hunter'
    ? [
        { team: 'runner', profile: a },
        { team: 'runner', profile: b },
        { team: 'runner', profile: c },
      ]
    : [
        { team: 'hunter', profile: a },
        { team: 'runner', profile: b },
        { team: 'runner', profile: c },
      ];
}

/** Mémoire d'un bot : où il va. */
interface BotMind {
  target: LatLng | null;
  /** Dernier ping déjà pris en compte. */
  seenPingAt: number | null;
}

/** Fait avancer `from` vers `to` d'au plus `meters`. */
function stepTowards(from: LatLng, to: LatLng, meters: number): LatLng {
  const d = distanceMeters(from, to);
  if (d <= meters) return to;
  const f = meters / d;
  return { lat: from.lat + (to.lat - from.lat) * f, lng: from.lng + (to.lng - from.lng) * f };
}

export class BotBrain {
  private readonly minds = new Map<string, BotMind>();
  private lastStepAt: number | null = null;
  /** Prises annoncées sur un bot, et heure de sa réponse. */
  private readonly replies = new Map<string, number>();

  constructor(private readonly random: () => number = Math.random) {}

  private mind(id: string): BotMind {
    let m = this.minds.get(id);
    if (!m) {
      m = { target: null, seenPingAt: null };
      this.minds.set(id, m);
    }
    return m;
  }

  /** Point au hasard dans un cercle (avec une marge pour rester bien dedans). */
  private randomPointIn(center: LatLng, diameterM: number): LatLng {
    const r = (diameterM / 2) * 0.75 * Math.sqrt(this.random());
    return destinationPoint(center, r, this.random() * 360);
  }

  /** Place les bots près du centre au lancement. */
  placeBots(room: GameRoom, now: number): void {
    const center = room.settings.zone.center;
    if (!center) return;
    for (const p of room.players.values()) {
      if (!p.isBot) continue;
      const start = destinationPoint(center, this.random() * 40, this.random() * 360);
      room.moveBot(p.id, start.lat, start.lng, now);
    }
    this.lastStepAt = now;
  }

  /**
   * Un pas de simulation. Renvoie les bots qui ont bougé (pour envoyer leur position)
   * et les actions de prise effectuées (pour prévenir les joueurs).
   */
  step(room: GameRoom, now: number): { moved: Player[]; catchChanged: boolean; caught: boolean } {
    const dt = this.lastStepAt === null ? 1 : Math.min(5, (now - this.lastStepAt) / 1000);
    this.lastStepAt = now;
    const moved: Player[] = [];
    let catchChanged = false;
    let caught = false;
    if (!room.isRunning()) return { moved, catchChanged, caught };

    // Temps « de jeu » : en démo accélérée (tests), les bots vont plus vite d'autant.
    const speedFactor = 60_000 / room.minuteMs;
    const zone = room.nextZone ?? room.zone;

    for (const bot of room.players.values()) {
      if (!bot.isBot || bot.status !== 'active' || !bot.lastFix) continue;
      const m = this.mind(bot.id);
      const here: LatLng = bot.lastFix;

      if (bot.team === 'runner') {
        // Choisit une cachette ; en change parfois après un ping, ou si elle sort de la (prochaine) zone.
        const newPing = room.lastPing && room.lastPing.takenAt !== m.seenPingAt;
        if (newPing) m.seenPingAt = room.lastPing!.takenAt;
        const targetOut = m.target && zone && distanceMeters(m.target, zone.center) > zone.diameterM / 2 - 20;
        if (zone && (!m.target || targetOut || (newPing && this.random() < 0.4))) {
          m.target = this.randomPointIn(zone.center, zone.diameterM);
        }
        if (m.target) {
          const next = stepTowards(here, m.target, RUNNER_SPEED * dt * speedFactor);
          room.moveBot(bot.id, next.lat, next.lng, now);
          moved.push(bot);
        }
      } else if (room.phase === 'hunt') {
        // Bot chasseur : va vers le dernier ping, puis fouille autour.
        const ping = room.lastPing;
        if (ping && ping.takenAt !== m.seenPingAt) {
          m.seenPingAt = ping.takenAt;
          const spots = ping.positions;
          const nearest = [...spots].sort((a, b) => distanceMeters(here, a) - distanceMeters(here, b))[0];
          if (nearest) m.target = { lat: nearest.lat, lng: nearest.lng };
        }
        if (!m.target || distanceMeters(here, m.target) < 5) {
          m.target = zone ? this.randomPointIn(zone.center, zone.diameterM) : here;
        }
        const next = stepTowards(here, m.target, HUNTER_SPEED * dt * speedFactor);
        room.moveBot(bot.id, next.lat, next.lng, now);
        moved.push(bot);

        // Un fuyard tout proche ? Le bot annonce la prise (le fuyard confirme ou conteste).
        for (const r of room.players.values()) {
          if (r.team !== 'runner' || r.status !== 'active' || !r.lastFix) continue;
          if (distanceMeters(next, r.lastFix) > BOT_SIGHT_M) continue;
          try {
            room.claimCatch(bot.id, r.id, now);
            catchChanged = true;
          } catch {
            // déjà annoncée, ou délai après contestation : on réessaiera plus tard
          }
        }
      }
    }

    // Réponse des bots fuyards aux prises annoncées par les humains.
    for (const c of room.pendingCatches.values()) {
      const target = room.players.get(c.targetId);
      if (!target?.isBot) continue;
      const replyAt = this.replies.get(c.id) ?? now + BOT_REPLY_MS;
      this.replies.set(c.id, replyAt);
      if (now < replyAt) continue;
      const hunter = room.players.get(c.hunterId);
      const close =
        !!hunter?.lastFix && !!target.lastFix && distanceMeters(hunter.lastFix, target.lastFix) <= BOT_ACCEPT_CATCH_M;
      room.respondCatch(target.id, c.id, close, now);
      this.replies.delete(c.id);
      catchChanged = true;
      caught ||= close;
    }
    return { moved, catchChanged, caught };
  }
}
