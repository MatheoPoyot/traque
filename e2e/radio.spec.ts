import { expect, test, type Page } from '@playwright/test';
import { CENTER, newPlayer, setupGame } from './helpers';

const openRadio = (page: Page) => page.getByTestId('radio-fab').click();
const closeRadio = (page: Page) => page.getByRole('button', { name: 'Fermer' }).click();

test('radio d\'équipe : chaque équipe n\'entend que ses coéquipiers', async ({ browser }) => {
  const hugo = await newPlayer(browser, 'Hugo');
  const lea = await newPlayer(browser, 'Léa');
  const remi = await newPlayer(browser, 'Rémi', { lat: CENTER.lat - 0.0005, lng: CENTER.lng });
  const rose = await newPlayer(browser, 'Rose', { lat: CENTER.lat + 0.0005, lng: CENTER.lng });
  await setupGame(
    hugo,
    [
      { player: lea, team: 'Chasseur' },
      { player: remi, team: 'Fuyard' },
      { player: rose, team: 'Fuyard' },
    ],
    async (page) => {
      await page.locator('input[type=range]').nth(1).fill('0'); // pas d'avance
    },
  );
  // Réglages des alertes visibles dans la salle d'attente.
  await expect(hugo.page.getByTestId('alert-settings')).toContainText('Vibrations');
  await expect(hugo.page.getByTestId('alert-settings')).toContainText('Son (chasseurs)');
  await expect(remi.page.getByTestId('alert-settings')).not.toContainText('Son (chasseurs)');
  await hugo.page.getByRole('button', { name: 'Lancer la partie' }).click();

  // Hugo envoie un message rapide.
  await openRadio(hugo.page);
  await expect(hugo.page.getByRole('dialog')).toContainText('Radio des chasseurs');
  await hugo.page.getByRole('button', { name: '👀 Je le vois !' }).click();
  await expect(hugo.page.getByTestId('radio-list')).toContainText('Je le vois !');

  // Léa (chasseuse) voit la pastille « 1 message non lu », puis le message.
  await expect(lea.page.getByTestId('radio-unread')).toHaveText('1');
  await openRadio(lea.page);
  await expect(lea.page.getByTestId('radio-list')).toContainText('Hugo');
  await expect(lea.page.getByTestId('radio-list')).toContainText('Je le vois !');
  await expect(lea.page.getByTestId('radio-unread')).toBeHidden();

  // Rémi (fuyard) ne voit rien passer, et ses messages rapides sont ceux des fuyards.
  await expect(remi.page.getByTestId('radio-unread')).toBeHidden();
  await openRadio(remi.page);
  await expect(remi.page.getByRole('dialog')).toContainText('Radio des fuyards');
  await expect(remi.page.getByTestId('radio-list')).toContainText('Aucun message');
  await expect(remi.page.getByRole('button', { name: '👀 Je le vois !' })).toHaveCount(0);
  await remi.page.getByPlaceholder('Écris un message…').fill('Je suis derrière le kiosque');
  await remi.page.getByRole('button', { name: 'Envoyer' }).click();
  await expect(rose.page.getByTestId('radio-unread')).toHaveText('1');
  await closeRadio(remi.page);

  // Les chasseurs n'ont JAMAIS reçu le message des fuyards (même dans les données réseau).
  await hugo.page.waitForTimeout(500);
  await expect(hugo.page.getByTestId('radio-list')).not.toContainText('kiosque');
  for (const hunter of [hugo, lea]) expect(hunter.frames.join('\n')).not.toContain('kiosque');
  for (const runner of [remi, rose]) expect(runner.frames.join('\n')).not.toContain('see_him');
});
