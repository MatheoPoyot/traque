import { describe, expect, it } from 'vitest';
import type { Player } from '../src/game/GameRoom';
import { canSeeLive, canSeeSignal, receivesPings } from '../src/game/visibility';

// Tests « purs » des règles de visibilité (sans réseau).
const mk = (id: string, team: Player['team'], extra: Partial<Player> = {}): Player => ({
  id,
  deviceId: `dev-${id}`,
  profile: { name: id, color: '#FF2D2D', avatar: '🦊' },
  team,
  ready: true,
  connected: true,
  isBot: false,
  joinedAt: 0,
  status: 'active',
  signalLost: false,
  exposed: false,
  outOfZoneSince: null,
  track: [],
  startTeam: team,
  left: false,
  ...extra,
});

describe('règles de visibilité', () => {
  const hunterA = mk('hA', 'hunter');
  const hunterB = mk('hB', 'hunter');
  const runnerA = mk('rA', 'runner');
  const runnerB = mk('rB', 'runner');
  const spectator = mk('s', 'runner', { status: 'spectator' });

  it('les chasseurs voient leurs coéquipiers en direct', () => {
    expect(canSeeLive(hunterA, hunterB)).toBe(true);
  });
  it('les fuyards voient leurs coéquipiers en direct', () => {
    expect(canSeeLive(runnerA, runnerB)).toBe(true);
  });
  it('les fuyards ne voient JAMAIS les chasseurs', () => {
    expect(canSeeLive(runnerA, hunterA)).toBe(false);
    expect(canSeeLive(runnerA, mk('hx', 'hunter', { exposed: true }))).toBe(false);
  });
  it('les chasseurs ne voient pas les fuyards en direct (seulement par pings)', () => {
    expect(canSeeLive(hunterA, runnerA)).toBe(false);
    expect(receivesPings(hunterA)).toBe(true);
    expect(receivesPings(runnerA)).toBe(false);
  });
  it('un fuyard exposé (hors zone > 30 s) est visible par les chasseurs', () => {
    expect(canSeeLive(hunterA, mk('rx', 'runner', { exposed: true }))).toBe(true);
  });
  it('un spectateur voit tout le monde, mais personne ne le voit', () => {
    expect(canSeeLive(spectator, hunterA)).toBe(true);
    expect(canSeeLive(spectator, runnerA)).toBe(true);
    expect(receivesPings(spectator)).toBe(true);
    expect(canSeeLive(runnerA, spectator)).toBe(false);
    expect(canSeeLive(hunterA, spectator)).toBe(false);
  });
  it('« signal perdu » visible seulement par les coéquipiers', () => {
    expect(canSeeSignal(runnerA, runnerB)).toBe(true);
    expect(canSeeSignal(hunterA, runnerA)).toBe(false);
    expect(canSeeSignal(runnerA, hunterA)).toBe(false);
  });
});
