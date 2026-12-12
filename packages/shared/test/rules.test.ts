import { describe, expect, it } from 'vitest';
import {
  CODE_ALPHABET,
  DEFAULT_SETTINGS,
  generateGameCode,
  gameSettingsSchema,
  isValidGameCode,
  normalizeGameCode,
  pickTeamForRandom,
  teamProblems,
} from '../src';

describe('codes de partie', () => {
  it('génère des codes de 6 caractères sans caractères ambigus', () => {
    for (let i = 0; i < 500; i++) {
      const code = generateGameCode();
      expect(code).toHaveLength(6);
      expect(code).not.toMatch(/[01OIL]/);
      expect(isValidGameCode(code)).toBe(true);
    }
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it('nettoie ce que tape le joueur', () => {
    expect(normalizeGameCode(' abc-def ')).toBe('ABCDEF');
    expect(normalizeGameCode('ab2 x9yz77')).toBe('AB2X9Y');
  });
});

describe('équilibre des équipes', () => {
  it('refuse moins de 3 joueurs', () => {
    expect(teamProblems(1, 1)).toContain('not_enough_players');
  });
  it('exige au moins 1 chasseur pour 10 joueurs', () => {
    expect(teamProblems(0, 5)).toContain('not_enough_hunters');
    expect(teamProblems(1, 10)).toContain('not_enough_hunters'); // 11 joueurs → 2 chasseurs
    expect(teamProblems(2, 9)).toEqual([]);
  });
  it('interdit plus de chasseurs que de fuyards', () => {
    expect(teamProblems(3, 2)).toContain('too_many_hunters');
    expect(teamProblems(2, 2)).toEqual([]);
  });
  it('« Aléatoire » remplit l\'équipe qui manque de monde', () => {
    // Seul, on ne peut pas être chasseur (sinon plus de chasseurs que de fuyards).
    expect(pickTeamForRandom(0, 0)).toBe('runner');
    expect(pickTeamForRandom(0, 1)).toBe('hunter');
    expect(pickTeamForRandom(1, 1)).toBe('runner');
    expect(pickTeamForRandom(1, 5)).toBe('hunter'); // 7 joueurs → 2 chasseurs idéalement
    // Simule 30 arrivées « Aléatoire » : les équipes restent valides à partir de 3 joueurs.
    let h = 0;
    let r = 0;
    for (let i = 0; i < 30; i++) {
      if (pickTeamForRandom(h, r) === 'hunter') h++;
      else r++;
      if (h + r >= 3) expect(teamProblems(h, r)).toEqual([]);
    }
  });
});

describe('paramètres', () => {
  it('les valeurs par défaut sont valides', () => {
    expect(gameSettingsSchema.safeParse(DEFAULT_SETTINGS).success).toBe(true);
  });
  it('refuse une taille finale plus grande que la zone', () => {
    const s = { ...DEFAULT_SETTINGS, shrink: { enabled: true, finalDiameterM: 900, intervalMin: 5 } };
    expect(gameSettingsSchema.safeParse(s).success).toBe(false);
  });
});
