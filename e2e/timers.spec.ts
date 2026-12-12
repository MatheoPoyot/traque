import { expect, test } from '@playwright/test';
import { CENTER, newPlayer, pingPins, setupGame } from './helpers';

// Temps accéléré (voir playwright.config.ts) : 1 min de jeu = 2 s.
test('minuteries : avance → chasse avec ping → fin de manche', async ({ browser }) => {
  const host = await newPlayer(browser, 'Hugo');
  const remi = await newPlayer(browser, 'Rémi', { lat: CENTER.lat - 0.0005, lng: CENTER.lng });
  const rose = await newPlayer(browser, 'Rose', { lat: CENTER.lat + 0.0005, lng: CENTER.lng });

  await setupGame(
    host,
    [
      { player: remi, team: 'Fuyard' },
      { player: rose, team: 'Fuyard' },
    ],
    async (page) => {
      // Manche de 5 min (= 10 s), avance de 2 min (= 4 s). Les curseurs : durée puis avance.
      await page.locator('input[type=range]').nth(0).fill('5');
      await page.locator('input[type=range]').nth(1).fill('2');
    },
  );
  await host.page.getByRole('button', { name: 'Lancer la partie' }).click();

  // Avance : le chasseur attend.
  await expect(host.page.getByText('Les fuyards se cachent…')).toBeVisible();

  // Chasse : l'écran d'attente disparaît, le premier ping montre les 2 fuyards au chasseur.
  await expect(host.page.getByText('Les fuyards se cachent…')).toBeHidden({ timeout: 10_000 });
  await expect(host.page.getByText('Chasse', { exact: true })).toBeVisible();
  await expect.poll(() => pingPins(host.page)).toEqual(['Rose', 'Rémi']);
  // Les fuyards sont prévenus du ping… mais ne reçoivent aucune position de ping.
  await expect(remi.page.getByText(/Ping ! Les chasseurs/)).toBeVisible();
  expect(await pingPins(remi.page)).toEqual([]);
  expect(remi.frames.some((f) => f.includes('"ping:snapshot"'))).toBe(false);

  // Fin du temps : les fuyards gagnent.
  await expect(remi.page.getByTestId('winner')).toHaveText('Les fuyards gagnent', { timeout: 15_000 });
  await expect(host.page.getByTestId('winner')).toHaveText('Les fuyards gagnent');
  await expect(remi.page.getByText('Bravo, tu as gagné !')).toBeVisible();
});
