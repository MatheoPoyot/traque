import { z } from 'zod';

// Paramètres réglables par l'hôte. Les bornes (min/max) et les valeurs par défaut
// sont définies UNE seule fois ici, et utilisées à la fois par le formulaire
// du client et par la validation du serveur.

export const LIMITS = {
  durationMin: { min: 5, max: 180, default: 45 },
  pingIntervalMin: { min: 1, max: 30, default: 5 },
  headStartMin: { min: 0, max: 30, default: 3 },
  zoneDiameterM: { min: 200, max: 3000, default: 840 },
  shrinkFinalDiameterM: { min: 100, max: 2500, default: 300 },
  shrinkIntervalMin: { min: 1, max: 30, default: 10 },
} as const;

const range = (l: { min: number; max: number }) => z.number().int().min(l.min).max(l.max);

export const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type LatLng = z.infer<typeof latLngSchema>;

export const gameSettingsSchema = z
  .object({
    /** Durée de la chasse (sans compter l'avance des fuyards), en minutes. */
    durationMin: range(LIMITS.durationMin),
    /** Intervalle entre deux pings, en minutes. `null` = pings désactivés. */
    pingIntervalMin: range(LIMITS.pingIntervalMin).nullable(),
    /** Avance donnée aux fuyards pour se cacher, en minutes. */
    headStartMin: range(LIMITS.headStartMin),
    zone: z.object({
      enabled: z.boolean(),
      /** Centre de la zone ; `null` tant que l'hôte ne l'a pas placé sur la carte. */
      center: latLngSchema.nullable(),
      diameterM: range(LIMITS.zoneDiameterM),
    }),
    shrink: z.object({
      enabled: z.boolean(),
      /** Diamètre final de la zone après tous les rétrécissements. */
      finalDiameterM: range(LIMITS.shrinkFinalDiameterM),
      /** Temps entre deux rétrécissements, en minutes. */
      intervalMin: range(LIMITS.shrinkIntervalMin),
    }),
    /** Que devient un fuyard attrapé : spectateur, ou il rejoint les chasseurs. */
    caughtMode: z.enum(['spectator', 'hunter']),
  })
  .refine((s) => !s.shrink.enabled || s.shrink.finalDiameterM < s.zone.diameterM, {
    message: 'La taille finale doit être plus petite que la zone de départ',
    path: ['shrink', 'finalDiameterM'],
  });

export type GameSettings = z.infer<typeof gameSettingsSchema>;

export const DEFAULT_SETTINGS: GameSettings = {
  durationMin: LIMITS.durationMin.default,
  pingIntervalMin: LIMITS.pingIntervalMin.default,
  headStartMin: LIMITS.headStartMin.default,
  zone: { enabled: true, center: null, diameterM: LIMITS.zoneDiameterM.default },
  shrink: {
    enabled: false,
    finalDiameterM: LIMITS.shrinkFinalDiameterM.default,
    intervalMin: LIMITS.shrinkIntervalMin.default,
  },
  caughtMode: 'spectator',
};
