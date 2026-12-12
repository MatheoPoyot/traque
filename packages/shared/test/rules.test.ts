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

import { circlePolygon, destinationPoint, distanceMeters, isInsideCircle, shrinkDiameter, shrinkOffsets } from '../src';

describe('géométrie et rétrécissement', () => {
  const c = { lat: 48.8566, lng: 2.3522 };
  it('distance et point dans le cercle', () => {
    const p = destinationPoint(c, 300, 90);
    expect(distanceMeters(c, p)).toBeCloseTo(300, 0);
    expect(isInsideCircle(p, c, 840)).toBe(true); // rayon 420 m
    expect(isInsideCircle(destinationPoint(c, 450, 0), c, 840)).toBe(false);
  });
  it('polygone du cercle', () => {
    const ring = circlePolygon(c, 1000, 32);
    expect(ring.length).toBe(33); // fermé : le premier point est répété
    for (const p of ring) expect(distanceMeters(c, p)).toBeCloseTo(500, -1);
  });
  it('heures des paliers', () => {
    expect(shrinkOffsets(45, 10, 1)).toEqual([10, 20, 30, 40]);
    expect(shrinkOffsets(40, 10, 1)).toEqual([10, 20, 30]);
    expect(shrinkOffsets(10, 15, 1)).toEqual([]);
  });
  it('diamètres des paliers', () => {
    expect([1, 2, 3, 4].map((k) => shrinkDiameter(840, 300, k, 4))).toEqual([705, 570, 435, 300]);
  });
});
