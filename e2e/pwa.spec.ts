import { expect, test } from '@playwright/test';
import { CENTER, newPlayer, setupGame } from './helpers';

test('premier lancement : bienvenue, position, installation, notifications, conseils', async ({ browser }) => {
  const context = await browser.newContext({
    geolocation: { latitude: CENTER.lat, longitude: CENTER.lng, accuracy: 10 },
    permissions: ['geolocation'],
  });
  const page = await context.newPage();
  // Lien d'invitation ouvert pour la 1re fois : on passe par « Bienvenue », puis le profil, puis on rejoint.
  await page.goto('/j/ABCDEF');
  await expect(page.getByTestId('onboarding')).toContainText('Bienvenue !');
  await page.getByRole('button', { name: 'Suivant' }).click();

  await expect(page.getByRole('heading', { name: 'Ta position' })).toBeVisible();
  await page.getByRole('button', { name: 'Autoriser ma position' }).click();
  await expect(page.getByText('Position autorisée')).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();

  await expect(page.getByRole('heading', { name: "Installe l'appli" })).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByRole('heading', { name: 'Les alertes' })).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('mode cachette')).toBeVisible();
  await page.getByRole('button', { name: "C'est parti !" }).click();

  // Puis le profil, puis retour sur le lien d'invitation.
  await page.getByPlaceholder('Ex. : Max').fill('Nina');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page).toHaveURL(/\/j\/ABCDEF$/);

  // L'écran de bienvenue ne revient plus.
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
  await context.close();
});

test('mode cachette : écran noir, sortie par appui long, et sortie automatique si on est attrapé', async ({ browser }) => {
  const hugo = await newPlayer(browser, 'Hugo');
  const remi = await newPlayer(browser, 'Rémi', { lat: CENTER.lat - 0.0005, lng: CENTER.lng });
  const rose = await newPlayer(browser, 'Rose', { lat: CENTER.lat + 0.0005, lng: CENTER.lng });
  await setupGame(
    hugo,
    [
      { player: remi, team: 'Fuyard' },
      { player: rose, team: 'Fuyard' },
    ],
    async (page) => {
      await page.locator('input[type=range]').nth(1).fill('0'); // pas d'avance
    },
  );
  await hugo.page.getByRole('button', { name: 'Lancer la partie' }).click();

  const page = remi.page;
  await page.getByTestId('hideout-fab').click();
  const hideout = page.getByTestId('hideout');
  await expect(hideout).toBeVisible();
  await expect(hideout).toContainText('Appui long pour sortir');

  // Un appui court ne fait rien (évite les sorties par erreur dans la poche).
  await hideout.click();
  await expect(hideout).toBeVisible();

  // Appui long (1,5 s) : on sort.
  const box = (await hideout.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1800);
  await page.mouse.up();
  await expect(hideout).toBeHidden();

  // On y retourne… et un chasseur annonce une prise : l'écran se rallume tout seul.
  await page.getByTestId('hideout-fab').click();
  await expect(hideout).toBeVisible();
  await hugo.page.getByRole('button', { name: "J'ai attrapé…" }).click();
  await hugo.page.locator('.sheet').getByText('Rémi').click();
  await hugo.page.getByRole('button', { name: "Confirmer : j'ai attrapé Rémi" }).click();
  await expect(hideout).toBeHidden();
  await expect(page.getByTestId('catch-prompt')).toBeVisible();
});
