import type { Browser, Page } from '@playwright/test';

export interface FakePlayer {
  name: string;
  page: Page;
  /** Déplace le faux GPS du joueur. */
  moveTo(lat: number, lng: number): Promise<void>;
  /** Tous les messages WebSocket reçus par ce joueur (texte brut). */
  frames: string[];
}

/** Centre de la zone de test (Paris, place de l'Hôtel-de-Ville). */
export const CENTER = { lat: 48.8566, lng: 2.3522 };

/** Ouvre un « téléphone » avec une fausse position GPS. */
export async function newPlayer(browser: Browser, name: string, pos = CENTER): Promise<FakePlayer> {
  const context = await browser.newContext({
    geolocation: { latitude: pos.lat, longitude: pos.lng, accuracy: 10 },
    permissions: ['geolocation'],
  });
  // Les tuiles de la carte ne sont pas utiles aux tests (et peuvent être bloquées par le réseau).
  await context.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  const page = await context.newPage();
  const frames: string[] = [];
  page.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
  page.on('pageerror', (e) => console.error(`[${name}] erreur JS :`, e.message));
  await page.goto('/');
  await page.getByPlaceholder('Ex. : Max').fill(name);
  await page.getByRole('button', { name: 'Continuer' }).click();
  return {
    name,
    page,
    frames,
    moveTo: (lat, lng) => context.setGeolocation({ latitude: lat, longitude: lng, accuracy: 10 }),
  };
}

/** Noms affichés sur les marqueurs de la carte. */
export async function visiblePins(page: Page): Promise<string[]> {
  return (await page.locator('.leaflet-marker-pane .pin-name').allTextContents()).sort();
}
