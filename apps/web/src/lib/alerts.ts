import type { Team } from '@traque/shared';

// Alertes pendant la partie : vibration (par défaut) et son (option, chasseurs seulement).
// ⚠️ Un fuyard ne doit JAMAIS faire de bruit : ça trahirait sa cachette.

export type AlertKind = 'ping' | 'shrinkSoon' | 'outOfZone' | 'caught' | 'catchClaim' | 'ended' | 'radio' | 'start';

export interface AlertPrefs {
  vibrate: boolean;
  /** Son pour les chasseurs (ignoré pour les fuyards). */
  hunterSound: boolean;
}

const KEY = 'traque.alerts';
const DEFAULT_PREFS: AlertPrefs = { vibrate: true, hunterSound: false };

export function loadAlertPrefs(): AlertPrefs {
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AlertPrefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveAlertPrefs(prefs: AlertPrefs): void {
  localStorage.setItem(KEY, JSON.stringify(prefs));
}

/** Motifs de vibration (ms : vibre, pause, vibre…). Chaque alerte se reconnaît « dans la poche ». */
const PATTERNS: Record<AlertKind, number[]> = {
  ping: [200, 100, 200],
  shrinkSoon: [400, 150, 400],
  outOfZone: [600, 200, 600, 200, 600],
  caught: [1000],
  catchClaim: [300, 100, 300, 100, 300, 100, 300],
  ended: [200, 100, 200, 100, 600],
  radio: [80],
  start: [500, 200, 500],
};

/** Notes (fréquence Hz, durée ms) du petit son de chaque alerte. */
const TONES: Record<AlertKind, [number, number][]> = {
  ping: [[880, 120], [1320, 160]],
  shrinkSoon: [[660, 200], [660, 200]],
  outOfZone: [[440, 300]],
  caught: [[1320, 120], [1760, 240]],
  catchClaim: [[880, 150]],
  ended: [[660, 150], [880, 150], [1320, 300]],
  radio: [[1500, 60]],
  start: [[440, 200], [880, 300]],
};

let audio: AudioContext | null = null;

/**
 * Le navigateur n'autorise le son qu'après un geste de l'utilisateur :
 * on prépare le son au moment où il active l'option (appui sur l'interrupteur).
 */
export function unlockAudio(): void {
  audio ??= new AudioContext();
  void audio.resume();
}

function beep(kind: AlertKind): void {
  if (!audio) return;
  let at = audio.currentTime;
  for (const [freq, ms] of TONES[kind]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = freq;
    osc.type = 'square';
    gain.gain.setValueAtTime(0.15, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + ms / 1000);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + ms / 1000);
    at += ms / 1000 + 0.05;
  }
}

/** Déclenche une alerte (vibration, et son si chasseur et option activée). */
export function alertFor(kind: AlertKind, team: Team | undefined): void {
  const prefs = loadAlertPrefs();
  if (prefs.vibrate && 'vibrate' in navigator) navigator.vibrate(PATTERNS[kind]);
  if (prefs.hunterSound && team === 'hunter') beep(kind);
}
