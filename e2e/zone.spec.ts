import { expect, test } from '@playwright/test';
import { CENTER, newPlayer, setupGame, visiblePins } from './helpers';

// Temps accéléré : 1 min de jeu = 2 s → visible après 1 s hors zone, attrapé après 4 s.
const M = 1 / 111_320; // ≈ 1 mètre en degrés de latitude

test('hors zone : alerte, visible par les chasseurs, puis attrapé', async ({ browser }) => {
  const host = await newPlayer(browser, 'Hugo');
  // Rémi commence près du bord (380 m au sud ; rayon de la zone : 420 m).
  const remi = await newPlayer(browser, 'Rémi', { lat: CENTER.lat - 380 * M, lng: CENTER.lng });
  const rose = await newPlayer(browser, 'Rose', { lat: CENTER.lat + 100 * M, lng: CENTER.lng });
  await setupGame(
    host,
    [
      { player: remi, team: 'Fuyard' },
      { player: rose, team: 'Fuyard' },
    ],
    async (page) => {
      await page.locator('input[type=range]').nth(1).fill('0'); // pas d'avance
    },
  );
  await host.page.getByRole('button', { name: 'Lancer la partie' }).click();
  await expect(host.page.getByText('Chasse', { exact: true })).toBeVisible();
  // Au début, le chasseur ne voit aucun fuyard en direct.
  await expect.poll(() => visiblePins(host.page)).toEqual(['toi']);

  // Rémi sort de la zone (470 m : saut de 90 m, vitesse plausible).
  await remi.moveTo(CENTER.lat - 470 * M, CENTER.lng);
  await expect(remi.page.getByTestId('zone-alert')).toBeVisible({ timeout: 10_000 });
  // Sa coéquipière voit qu'il est hors zone.
  await expect(rose.page.locator('.pin-tooltip-danger')).toBeVisible({ timeout: 10_000 });

  // Après « 30 s », il devient visible EN DIRECT chez le chasseur (avec un halo).
  await expect(host.page.locator('.pin-exposed')).toBeVisible({ timeout: 10_000 });
  await expect(remi.page.getByText(/Tu es VISIBLE/)).toBeVisible();

  // Après « 2 min », il est attrapé automatiquement → spectateur.
  await expect(remi.page.getByText('Tu es spectateur : tu vois tout le monde.')).toBeVisible({ timeout: 10_000 });
  // Spectateur : il voit maintenant aussi le chasseur.
  await expect.poll(() => visiblePins(remi.page), { timeout: 10_000 }).toContain('Hugo');
});

test('zone qui rétrécit : prochaine zone annoncée en pointillés, puis réduction', async ({ browser }) => {
  const host = await newPlayer(browser, 'Hugo');
  const remi = await newPlayer(browser, 'Rémi', { lat: CENTER.lat - 50 * M, lng: CENTER.lng });
  const rose = await newPlayer(browser, 'Rose', { lat: CENTER.lat + 50 * M, lng: CENTER.lng });
  await setupGame(
    host,
    [
      { player: remi, team: 'Fuyard' },
      { player: rose, team: 'Fuyard' },
    ],
    async (page) => {
      await page.locator('input[type=range]').nth(1).fill('0'); // pas d'avance
      await page.getByLabel('Zone qui rétrécit').check();
      // Curseurs : durée, avance, pings, diamètre, taille finale, intervalle.
      await page.locator('input[type=range]').nth(5).fill('2'); // un palier toutes les 2 min (= 4 s)
    },
  );
  await host.page.getByRole('button', { name: 'Lancer la partie' }).click();
  await expect(remi.page.getByTestId('next-shrink')).toBeVisible();
  // Cercle en pointillés = prochaine zone.
  const dashed = remi.page.locator('path[stroke-dasharray]');
  await expect(dashed).toHaveCount(1);
  const sizeOf = async () => (await remi.page.locator('path[stroke="#FF2E1F"]').boundingBox())!.width;
  const before = await sizeOf();
  await expect.poll(sizeOf, { timeout: 10_000 }).toBeLessThan(before - 5);
});
