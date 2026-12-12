import { expect, test } from '@playwright/test';
import { CENTER, newPlayer, setupGame } from './helpers';

// Temps accéléré : 1 min = 2 s → une prise sans réponse est validée au bout de 2 s.
test('prises : confirmation, contestation, validation auto, scores et revanche', async ({ browser }) => {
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
      await page.locator('input[type=range]').nth(1).fill('0'); // pas d'avance
    },
  );
  await host.page.getByRole('button', { name: 'Lancer la partie' }).click();

  const claim = async (name: string) => {
    await host.page.getByRole('button', { name: "✋ J'ai attrapé…" }).click();
    await host.page.locator('.sheet').getByText(name).click();
    await host.page.getByRole('button', { name: `Confirmer : j'ai attrapé ${name}` }).click();
  };

  // 1. Rémi conteste.
  await claim('Rémi');
  await expect(remi.page.getByTestId('catch-prompt')).toBeVisible();
  await expect(rose.page.getByTestId('catch-prompt')).toBeHidden(); // sa coéquipière n'est pas concernée
  await remi.page.getByRole('button', { name: 'Non, je conteste' }).click();
  await expect(host.page.getByText('Rémi conteste la prise de Hugo.')).toBeVisible();

  // 2. Rose confirme.
  await claim('Rose');
  await rose.page.getByRole('button', { name: 'Oui, je suis attrapé' }).click();
  await expect(remi.page.getByText('Rose a été attrapé par Hugo !')).toBeVisible();
  await expect(rose.page.getByText('Tu es spectateur : tu vois tout le monde.')).toBeVisible();

  // 3. Rémi ne répond pas : validé automatiquement (après le délai anti-abus de 20 s = 0,7 s).
  await host.page.waitForTimeout(1000);
  await claim('Rémi');
  await expect(remi.page.getByTestId('catch-prompt')).toBeVisible();

  // Plus aucun fuyard → victoire des chasseurs, classement avec les points.
  await expect(host.page.getByTestId('winner')).toHaveText('Les chasseurs gagnent', { timeout: 10_000 });
  await expect(host.page.getByTestId('scoreboard')).toContainText('Hugo');
  await expect(host.page.getByTestId('scoreboard').locator('.score-row').first()).toContainText('16 pts'); // 2 prises + bonus
  await expect(remi.page.getByTestId('scoreboard')).toContainText('attrapé par Hugo');

  // Revanche : tout le monde revient dans la salle d'attente.
  await host.page.getByRole('button', { name: '🔁 Rejouer' }).click();
  for (const p of [host, remi, rose]) await expect(p.page.getByText("Salle d'attente")).toBeVisible();
  await expect(remi.page.getByRole('button', { name: 'Je suis prêt' })).toBeVisible();
});
