import { describe, expect, it } from 'vitest';
import { computeScores } from '../src';

const MIN = 60_000;

describe('points', () => {
  it('fuyard jamais attrapé : +1 toutes les 3 min, +10', () => {
    const [s] = computeScores({
      players: [{ id: 'r', startTeam: 'runner', endTeam: 'runner' }],
      catches: [],
      huntStartedAt: 0,
      endedAt: 45 * MIN,
      allRunnersCaught: false,
      minuteMs: MIN,
    });
    expect(s).toMatchObject({ survival: 15, neverCaught: 10, total: 25 });
  });

  it('fuyard attrapé à 10 min : 3 points de survie, pas de bonus', () => {
    const [s] = computeScores({
      players: [{ id: 'r', startTeam: 'runner', endTeam: 'runner' }],
      catches: [{ runnerId: 'r', by: 'h', at: 10 * MIN }],
      huntStartedAt: 0,
      endedAt: 45 * MIN,
      allRunnersCaught: false,
      minuteMs: MIN,
    });
    expect(s).toMatchObject({ survival: 3, neverCaught: 0, total: 3 });
  });

  it('chasseurs : +3 par prise, +10 chacun si tous les fuyards sont éliminés', () => {
    const scores = computeScores({
      players: [
        { id: 'h1', startTeam: 'hunter', endTeam: 'hunter' },
        { id: 'h2', startTeam: 'hunter', endTeam: 'hunter' },
        { id: 'r1', startTeam: 'runner', endTeam: 'runner' },
        { id: 'r2', startTeam: 'runner', endTeam: 'runner' },
      ],
      catches: [
        { runnerId: 'r1', by: 'h1', at: 4 * MIN },
        { runnerId: 'r2', by: 'zone', at: 7 * MIN },
      ],
      huntStartedAt: 0,
      endedAt: 7 * MIN,
      allRunnersCaught: true,
      minuteMs: MIN,
    });
    const byId = Object.fromEntries(scores.map((s) => [s.playerId, s]));
    expect(byId.h1).toMatchObject({ catches: 3, teamBonus: 10, total: 13 });
    expect(byId.h2).toMatchObject({ catches: 0, teamBonus: 10, total: 10 }); // la zone ne rapporte rien
    expect(byId.r1!.total).toBe(1);
    expect(byId.r2!.total).toBe(2);
    expect(scores[0]!.playerId).toBe('h1'); // trié du meilleur au moins bon
  });

  it('fuyard devenu chasseur : garde ses points de fuyard et marque comme chasseur', () => {
    const scores = computeScores({
      players: [{ id: 'x', startTeam: 'runner', endTeam: 'hunter' }],
      catches: [
        { runnerId: 'x', by: 'h', at: 6 * MIN },
        { runnerId: 'y', by: 'x', at: 20 * MIN },
      ],
      huntStartedAt: 0,
      endedAt: 20 * MIN,
      allRunnersCaught: true,
      minuteMs: MIN,
    });
    expect(scores[0]).toMatchObject({ survival: 2, neverCaught: 0, catches: 3, teamBonus: 10, total: 15 });
  });
});
