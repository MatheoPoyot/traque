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
export async function newPlayer(
  browser: Browser,
  name: string,
  pos = CENTER,
  opts: { onboarded?: boolean } = {},
): Promise<FakePlayer> {
  const context = await browser.newContext({
    geolocation: { latitude: pos.lat, longitude: pos.lng, accuracy: 10 },
    permissions: ['geolocation'],
  });
  // L'écran « Bienvenue » du premier lancement est testé à part (pwa.spec.ts).
  if (opts.onboarded !== false) await context.addInitScript(() => localStorage.setItem('traque.onboarded', '1'));
  // Les tuiles de la carte ne sont pas utiles aux tests (et peuvent être bloquées par le réseau).
  await context.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  const page = await context.newPage();
  const frames: string[] = [];
  page.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
  page.on('pageerror', (e) => console.error(`[${name}] erreur JS :`, e.message));
  await page.goto('/');
  if (opts.onboarded === false) await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByPlaceholder('Ex. : Max').fill(name);
  await page.getByRole('button', { name: 'Continuer' }).click();
  return {
    name,
    page,
    frames,
    moveTo: (lat, lng) => context.setGeolocation({ latitude: lat, longitude: lng, accuracy: 10 }),
  };
}

/** Noms affichés sur les marqueurs EN DIRECT de la carte. */
export async function visiblePins(page: Page): Promise<string[]> {
  return (await page.locator('.leaflet-marker-pane .pin .pin-name').allTextContents()).sort();
}

/** Noms affichés sur les marqueurs de PING (« Rémi · il y a 4 s » → « Rémi »). */
export async function pingPins(page: Page): Promise<string[]> {
  const texts = await page.locator('.leaflet-marker-pane .ping-pin .pin-name').allTextContents();
  return texts.map((t) => t.split(' · ')[0]!).sort();
}

/** Crée une partie (l'hôte est chasseur) et fait rejoindre les autres. Renvoie le code. */
export async function setupGame(
  host: FakePlayer,
  others: { player: FakePlayer; team: 'Chasseur' | 'Fuyard' }[],
  tweak?: (page: Page) => Promise<void>,
): Promise<string> {
  await host.page.getByRole('button', { name: 'Créer une partie' }).click();
  await host.page.getByRole('button', { name: /^Chasseur/ }).click();
  await host.page.locator('.zone-picker path.leaflet-interactive').waitFor();
  if (tweak) await tweak(host.page);
  await host.page.getByRole('button', { name: 'Créer la partie' }).click();
  const code = (await host.page.getByTestId('game-code').textContent())!.trim();
  for (const { player, team } of others) {
    await player.page.goto(`/j/${code}`);
    await player.page.getByRole('button', { name: new RegExp(`^${team}`) }).click();
    await player.page.getByRole('button', { name: 'Rejoindre la partie' }).click();
    await player.page.getByRole('button', { name: 'Je suis prêt' }).click();
  }
  return code;
}
