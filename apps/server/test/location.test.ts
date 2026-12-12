import { describe, expect, it } from 'vitest';
import { checkFix } from '../src/game/location';

// ~0,0009° de latitude ≈ 100 m.
const base = { lat: 48.85, lng: 2.35, accuracy: 10, at: 0 };

describe('filtrage des positions GPS', () => {
  it('accepte une première position précise', () => {
    expect(checkFix(base, undefined)).toBe('ok');
  });
  it('refuse une position trop imprécise (> 100 m)', () => {
    expect(checkFix({ ...base, accuracy: 150 }, undefined)).toBe('inaccurate');
  });
  it('refuse plus d\'une position toutes les 3 s', () => {
    expect(checkFix({ ...base, at: 1000 }, base)).toBe('too_soon');
    expect(checkFix({ ...base, at: 3000 }, base)).toBe('ok');
  });
  it('accepte un sprint (100 m en 15 s)', () => {
    expect(checkFix({ ...base, lat: base.lat + 0.0009, at: 15_000 }, base)).toBe('ok');
  });
  it('refuse une téléportation (1 km en 5 s)', () => {
    expect(checkFix({ ...base, lat: base.lat + 0.009, at: 5000 }, base)).toBe('teleport');
  });
  it('tolère un petit saut dû à l\'imprécision du GPS', () => {
    expect(checkFix({ ...base, lat: base.lat + 0.0009, at: 3000 }, base)).toBe('ok');
  });
});
