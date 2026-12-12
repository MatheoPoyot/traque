import { expect, test } from '@playwright/test';
import { CENTER, newPlayer, pingPins, setupGame } from './helpers';

test('tutoriel : 4 écrans', async ({ browser }) => {
  const nina = await newPlayer(browser, 'Nina');
  await nina.page.getByRole('button', { name: '📖 Comment jouer' }).click();
  await expect(nina.page.getByTestId('tutorial')).toContainText('Deux équipes');
  for (const title of ['Les pings', 'La zone', 'Attraper et marquer']) {
    await nina.page.getByRole('button', { name: 'Suivant' }).click();
    await expect(nina.page.getByRole('heading', { name: title })).toBeVisible();
  }
  await expect(nina.page.getByRole('button', { name: '🤖 Essayer contre des bots' })).toBeVisible();
  await nina.page.getByRole('button', { name: "J'ai compris" }).click();
  await expect(nina.page.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
});

test('démo contre des bots : les bots fuyards apparaissent au ping', async ({ browser }) => {
  const nina = await newPlayer(browser, 'Nina');
  await nina.page.getByRole('button', { name: '🤖 Démo contre des bots' }).click();
  await nina.page.getByRole('button', { name: /Je chasse 3 bots/ }).click();
  await nina.page.getByRole('button', { name: '🤖 Lancer la démo' }).click();
  await expect(nina.page.locator('.demo-badge')).toHaveText('DÉMO');
  // Avance d'1 min (= 2 s en temps accéléré), puis premier ping : les 3 bots.
  await expect
    .poll(() => pingPins(nina.page), { timeout: 10_000 })
    .toEqual(['Bot Hibou', 'Bot Loup', 'Bot Renard']);
  // Quitter la démo (fin) → retour à l'accueil.
  await nina.page.goto('/');
  await expect(nina.page.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
});

test('groupe d\'amis : classement et replay après une manche', async ({ browser }) => {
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
      await page.getByLabel('Nom du groupe').fill('Les potes du foot');
      await page.locator('input[type=range]').nth(1).fill('0'); // pas d'avance
    },
  );
  await hugo.page.getByRole('button', { name: 'Lancer la partie' }).click();
  for (const [name, player] of [['Rémi', remi], ['Rose', rose]] as const) {
    await hugo.page.getByRole('button', { name: "✋ J'ai attrapé…" }).click();
    await hugo.page.locator('.sheet').getByText(name).click();
    await hugo.page.getByRole('button', { name: `Confirmer : j'ai attrapé ${name}` }).click();
    await player.page.getByRole('button', { name: 'Oui, je suis attrapé' }).click();
  }
  await expect(rose.page.getByTestId('winner')).toHaveText('Les chasseurs gagnent', { timeout: 10_000 });

  // Classement du groupe (vu par Rose).
  await rose.page.getByRole('button', { name: '🏆 Classement du groupe' }).click();
  await expect(rose.page.getByRole('heading', { name: 'Les potes du foot' })).toBeVisible();
  const board = rose.page.getByTestId('leaderboard');
  await expect(board.locator('.score-row').first()).toContainText('Hugo');
  await expect(board.locator('.score-row').first()).toContainText('16 pts');
  await expect(board).toContainText('Rose (toi)');
  await rose.page.getByRole('button', { name: 'Ce mois-ci' }).click();
  await expect(board.locator('.score-row')).toHaveCount(3);

  // Replay.
  await rose.page.getByRole('button', { name: '🎬 Revoir' }).click();
  await expect(rose.page.getByTestId('replay')).toBeVisible();
  await expect(rose.page.locator('.leaflet-marker-pane .pin')).toHaveCount(3);
  await rose.page.getByRole('button', { name: '▶ Lecture' }).click();
  await expect(rose.page.getByText('Rémi attrapé')).toBeVisible({ timeout: 10_000 });

  // Le groupe est proposé par défaut à la prochaine création.
  await hugo.page.goto('/creer');
  await expect(hugo.page.getByLabel('Choisir le groupe')).toHaveValue(/.+/);
  await expect(hugo.page.getByLabel('Choisir le groupe').locator('option:checked')).toHaveText('Les potes du foot');
});
