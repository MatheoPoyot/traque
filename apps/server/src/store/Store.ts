import { createHash } from 'node:crypto';
import { and, desc, eq, gte, inArray, lt } from 'drizzle-orm';
import type { PushSubscription } from 'web-push';
import {
  REPLAY_KEEP_DAYS,
  type LeaderboardPeriod,
  type LeaderboardRow,
  type LeaderboardView,
  type RecentGame,
  type ReplayData,
} from '@traque/shared';
import type { Db } from '../db';
import { groups, pushSubscriptions, replays, results, scores } from '../db/schema';
import { GameError } from '../game/errors';
import type { GameRoom } from '../game/GameRoom';

/**
 * Empreinte d'un appareil : reconnaît un joueur d'une partie à l'autre (classement)
 * sans stocker son identifiant. Impossible de retrouver l'identifiant à partir d'elle.
 */
export function playerKey(deviceId: string): string {
  return createHash('sha256').update(`traque:${deviceId}`).digest('hex').slice(0, 32);
}

const DAY_MS = 24 * 3600 * 1000;

/** Début du mois en cours (heure de Paris approximée par l'heure du serveur). */
function startOfMonth(now: number): Date {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Tout ce qui est enregistré durablement : résultats, classement, replays, notifications. */
export class Store {
  constructor(private readonly db: Db) {}

  /** Enregistre une manche terminée (sauf démo). À appeler une seule fois par manche. */
  async saveResult(room: GameRoom): Promise<void> {
    const result = room.result;
    if (!result?.resultId || !room.group) return;
    const resultId = result.resultId;
    const endedAt = new Date(result.endedAt);
    const players = [...room.players.values()].filter((p) => !p.isBot);
    const scoreOf = new Map(result.scores.map((s) => [s.playerId, s.total]));

    const replay: ReplayData = {
      resultId,
      groupName: room.group.name,
      startedAt: room.zoneHistory[0]?.at ?? room.huntStartedAt ?? result.endedAt,
      endedAt: result.endedAt,
      winner: result.winner,
      players: [...room.players.values()].map((p) => ({
        id: p.id,
        name: p.profile.name,
        color: p.profile.color,
        avatar: p.profile.avatar,
        team: p.startTeam,
        caughtAt: result.catches.find((c) => c.runnerId === p.id)?.at ?? null,
        track: p.track,
      })),
      catches: result.catches,
      zones: room.zoneHistory,
    };

    const group = room.group;
    await this.db.transaction(async (tx) => {
      await tx.insert(groups).values({ id: group.id, name: group.name }).onConflictDoNothing();
      await tx.insert(results).values({
        id: resultId,
        groupId: group.id,
        gameCode: room.code,
        endedAt,
        winner: result.winner,
        reason: result.reason,
        playerCount: room.players.size,
      });
      if (players.length) {
        await tx.insert(scores).values(
          players.map((p) => ({
            resultId,
            groupId: group.id,
            playerKey: playerKey(p.deviceId),
            name: p.profile.name,
            color: p.profile.color,
            avatar: p.profile.avatar,
            team: p.startTeam,
            points: scoreOf.get(p.id) ?? 0,
            won: (p.startTeam === 'hunter') === (result.winner === 'hunters'),
            endedAt,
          })),
        );
      }
      await tx.insert(replays).values({ resultId, data: replay });
    });
  }

  /** Classement d'un groupe (total ou mois en cours) + dernières parties. */
  async leaderboard(groupId: string, period: LeaderboardPeriod, viewerKey: string, now: number): Promise<LeaderboardView> {
    const [group] = await this.db.select().from(groups).where(eq(groups.id, groupId));
    if (!group) throw new GameError('not_found');

    const since = period === 'month' ? startOfMonth(now) : new Date(0);
    const rows = await this.db
      .select()
      .from(scores)
      .where(and(eq(scores.groupId, groupId), gte(scores.endedAt, since)))
      .orderBy(desc(scores.endedAt));

    // Regroupement par joueur. Le nom/couleur affichés sont ceux de sa DERNIÈRE partie.
    const byPlayer = new Map<string, LeaderboardRow>();
    for (const r of rows) {
      const row = byPlayer.get(r.playerKey) ?? {
        name: r.name,
        color: r.color,
        avatar: r.avatar,
        points: 0,
        games: 0,
        wins: 0,
        isYou: r.playerKey === viewerKey,
      };
      row.points += r.points;
      row.games += 1;
      row.wins += r.won ? 1 : 0;
      byPlayer.set(r.playerKey, row);
    }
    const ranking = [...byPlayer.values()].sort((a, b) => b.points - a.points || b.wins - a.wins);

    const last = await this.db
      .select()
      .from(results)
      .where(eq(results.groupId, groupId))
      .orderBy(desc(results.endedAt))
      .limit(10);
    const ids = last.map((r) => r.id);
    const played = ids.length
      ? await this.db
          .select({ resultId: scores.resultId })
          .from(scores)
          .where(and(inArray(scores.resultId, ids), eq(scores.playerKey, viewerKey)))
      : [];
    const withReplay = ids.length
      ? await this.db.select({ resultId: replays.resultId }).from(replays).where(inArray(replays.resultId, ids))
      : [];
    const playedSet = new Set(played.map((p) => p.resultId));
    const replaySet = new Set(withReplay.map((r) => r.resultId));
    const recent: RecentGame[] = last.map((r) => ({
      resultId: r.id,
      endedAt: r.endedAt.getTime(),
      winner: r.winner,
      playerCount: r.playerCount,
      youPlayed: playedSet.has(r.id),
      replayAvailable: replaySet.has(r.id),
    }));

    return { group: { id: group.id, name: group.name }, period, rows: ranking, recent };
  }

  /** Replay d'une partie : seulement pour ceux qui y ont joué (les trajets sont des données personnelles). */
  async replay(resultId: string, viewerKey: string): Promise<ReplayData> {
    const [participant] = await this.db
      .select({ id: scores.id })
      .from(scores)
      .where(and(eq(scores.resultId, resultId), eq(scores.playerKey, viewerKey)))
      .limit(1);
    if (!participant) throw new GameError('not_allowed');
    const [row] = await this.db.select().from(replays).where(eq(replays.resultId, resultId));
    if (!row) throw new GameError('not_found');
    return row.data as ReplayData;
  }

  /** Ménage : efface les trajets de plus de 7 jours. Renvoie le nombre de replays effacés. */
  async purgeOldReplays(now: number): Promise<number> {
    const limit = new Date(now - REPLAY_KEEP_DAYS * DAY_MS);
    const deleted = await this.db.delete(replays).where(lt(replays.createdAt, limit)).returning({ id: replays.resultId });
    // Abonnements aux notifications inutilisés depuis 6 mois : on les oublie aussi.
    await this.db.delete(pushSubscriptions).where(lt(pushSubscriptions.updatedAt, new Date(now - 180 * DAY_MS)));
    return deleted.length;
  }

  // --- Notifications Web Push ------------------------------------------------

  async savePushSubscription(deviceId: string, sub: PushSubscription): Promise<void> {
    await this.db
      .insert(pushSubscriptions)
      .values({ deviceId, subscription: sub, updatedAt: new Date() })
      .onConflictDoUpdate({ target: pushSubscriptions.deviceId, set: { subscription: sub, updatedAt: new Date() } });
  }

  async deletePushSubscription(deviceId: string): Promise<void> {
    await this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.deviceId, deviceId));
  }

  async loadPushSubscriptions(): Promise<{ deviceId: string; subscription: PushSubscription }[]> {
    const rows = await this.db.select().from(pushSubscriptions);
    return rows.map((r) => ({ deviceId: r.deviceId, subscription: r.subscription as PushSubscription }));
  }
}
