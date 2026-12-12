import { PLAYER_AVATARS, PLAYER_COLORS, profileSchema, type Profile } from '@traque/shared';

// Tout ce qui identifie le joueur est stocké sur SON téléphone (localStorage).
// Pas de compte : un identifiant anonyme aléatoire suffit pour se reconnecter.

const KEYS = {
  deviceId: 'traque.deviceId',
  profile: 'traque.profile',
  currentGame: 'traque.currentGame',
} as const;

/** Génère un UUID même sur les vieux navigateurs (crypto.randomUUID exige HTTPS). */
function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function getDeviceId(): string {
  let id = localStorage.getItem(KEYS.deviceId);
  if (!id) {
    id = uuid();
    localStorage.setItem(KEYS.deviceId, id);
  }
  return id;
}

export function loadProfile(): Profile | null {
  try {
    const parsed = profileSchema.safeParse(JSON.parse(localStorage.getItem(KEYS.profile) ?? 'null'));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveProfile(profile: Profile): void {
  localStorage.setItem(KEYS.profile, JSON.stringify(profile));
}

export function randomProfileDefaults(): Pick<Profile, 'color' | 'avatar'> {
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)]!;
  return { color: pick(PLAYER_COLORS), avatar: pick(PLAYER_AVATARS) };
}

/** Code de la partie en cours, pour la retrouver après un rechargement. */
export function getCurrentGame(): string | null {
  return localStorage.getItem(KEYS.currentGame);
}

export function setCurrentGame(code: string | null): void {
  if (code) localStorage.setItem(KEYS.currentGame, code);
  else localStorage.removeItem(KEYS.currentGame);
}
