import { generateGameCode, type GameSettings } from '@traque/shared';
import { GameRoom } from './GameRoom';

/** Toutes les parties en cours, gardées en mémoire et retrouvées par leur code. */
export class GameManager {
  private readonly games = new Map<string, GameRoom>();

  /** @param minuteMs durée d'une « minute » de jeu (raccourcie en test/dév). */
  constructor(
    private readonly minuteMs = 60_000,
    private readonly random: () => number = Math.random,
  ) {}

  create(settings: GameSettings, now: number): GameRoom {
    // On tire un code jusqu'à en trouver un libre (collision quasi impossible).
    let code = generateGameCode();
    while (this.games.has(code)) code = generateGameCode();
    const room = new GameRoom(code, settings, now, this.minuteMs, this.random);
    this.games.set(code, room);
    return room;
  }

  get(code: string): GameRoom | undefined {
    return this.games.get(code);
  }

  delete(code: string): void {
    this.games.delete(code);
  }

  /** La partie où se trouve cet appareil, s'il y en a une. */
  findByDevice(deviceId: string): GameRoom | undefined {
    for (const room of this.games.values()) if (room.findByDevice(deviceId)) return room;
    return undefined;
  }

  all(): IterableIterator<GameRoom> {
    return this.games.values();
  }

  get size(): number {
    return this.games.size;
  }

  /**
   * Ménage : supprime de la mémoire les parties inactives depuis trop longtemps.
   * (La suppression en base après 7 jours sera gérée séparément.)
   */
  sweep(now: number, maxIdleMs: number): string[] {
    const removed: string[] = [];
    for (const room of this.games.values()) {
      const anyoneConnected = [...room.players.values()].some((p) => p.connected && !p.isBot);
      if (!anyoneConnected && now - room.lastActivityAt > maxIdleMs) {
        this.games.delete(room.code);
        removed.push(room.code);
      }
    }
    return removed;
  }
}
