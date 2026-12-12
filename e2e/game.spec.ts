import { expect, test } from '@playwright/test';
import { CENTER, newPlayer, visiblePins, type FakePlayer } from './helpers';

test('partie à 4 joueurs : lobby, lancement, positions filtrées par équipe', async ({ browser }) => {
  // --- L'hôte crée la partie (chasseur), la zone se place sur sa position GPS.
  const host = await newPlayer(browser, 'Hugo');
  await host.page.getByRole('button', { name: 'Créer une partie' }).click();
  await host.page.getByRole('button', { name: /^Chasseur/ }).click();
  await expect(host.page.locator('.zone-picker path.leaflet-interactive')).toBeVisible();
  await host.page.getByRole('button', { name: 'Créer la partie' }).click();
  const code = (await host.page.getByTestId('game-code').textContent())!.trim();

  // --- Trois amis rejoignent, à des positions différentes autour du centre.
  const joiners: [string, string, number][] = [
    ['Hélène', 'Chasseur', 0.0004],
    ['Rémi', 'Fuyard', -0.0006],
    ['Rose', 'Fuyard', 0.0008],
  ];
  const players: FakePlayer[] = [host];
  for (const [name, team, dLat] of joiners) {
    const p = await newPlayer(browser, name, { lat: CENTER.lat + dLat, lng: CENTER.lng + dLat / 2 });
    await p.page.goto(`/j/${code}`);
    await p.page.getByRole('button', { name: new RegExp(`^${team}`) }).click();
    await p.page.getByRole('button', { name: 'Rejoindre la partie' }).click();
    await p.page.getByRole('button', { name: 'Je suis prêt' }).click();
    players.push(p);
  }
  const [, helene, remi, rose] = players as [FakePlayer, FakePlayer, FakePlayer, FakePlayer];

  // --- L'hôte lance la partie.
  const start = host.page.getByRole('button', { name: 'Lancer la partie' });
  await expect(start).toBeEnabled();
  await start.click();

  // --- Les chasseurs attendent derrière l'écran de compte à rebours (avance : 3 min = 6 s).
  await expect(host.page.getByText('Les fuyards se cachent…')).toBeVisible();
  await expect(remi.page.getByTestId('hud-timer')).toBeVisible();

  // --- Chacun voit sur la carte : lui-même + ses coéquipiers, jamais l'équipe adverse.
  await expect.poll(() => visiblePins(remi.page)).toEqual(['Rose', 'toi']);
  await expect.poll(() => visiblePins(rose.page)).toEqual(['Rémi', 'toi']);
  await expect.poll(() => visiblePins(host.page)).toEqual(['Hélène', 'toi']);
  await expect.poll(() => visiblePins(helene.page)).toEqual(['Hugo', 'toi']);

  // --- Le fuyard Rémi se déplace : sa coéquipière reçoit la nouvelle position.
  const before = await rose.page.locator('.pin-name', { hasText: 'Rémi' }).boundingBox();
  await remi.moveTo(CENTER.lat - 0.0012, CENTER.lng);
  await expect
    .poll(async () => (await rose.page.locator('.pin-name', { hasText: 'Rémi' }).boundingBox())?.y, { timeout: 15_000 })
    .not.toBe(before?.y);

  // --- Vérification anti-triche au niveau du réseau : aucun message « pos:live »
  //     reçu par un fuyard ne contient l'identifiant d'un chasseur.
  for (const runner of [remi, rose]) {
    const posFrames = runner.frames.filter((f) => f.includes('"pos:live"'));
    expect(posFrames.length).toBeGreaterThan(0);
    for (const hunterName of ['Hugo', 'Hélène']) {
      const hunterId = await idOf(runner, hunterName);
      expect(posFrames.some((f) => f.includes(`"${hunterId}"`))).toBe(false);
    }
  }
});

/** Retrouve l'identifiant public d'un joueur à partir du dernier état reçu. */
async function idOf(p: FakePlayer, name: string): Promise<string> {
  const states = p.frames.filter((f) => f.includes('"game:state"'));
  const last = states[states.length - 1]!;
  const json = JSON.parse(last.slice(last.indexOf('[')));
  const player = json[1].players.find((x: { name: string }) => x.name === name);
  return player.id;
}
