import { defineConfig, devices } from '@playwright/test';

// Tests de bout en bout : de vrais navigateurs (téléphones simulés) jouent une partie.
// Lancement : `pnpm e2e` (démarre automatiquement le serveur et le site si besoin).
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:5174',
    trace: 'off',
    // Chemin vers un Chromium déjà installé (optionnel, ex. dans un conteneur).
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  // Serveur et site DÉDIÉS aux tests (ports 3101 / 5174), en temps accéléré :
  // 1 minute de jeu = 2 secondes. Ainsi une manche de 5 min dure 10 s.
  webServer: [
    {
      command: 'pnpm --filter @traque/server exec tsx src/index.ts',
      env: { PORT: '3101', DEV_MINUTE_MS: '2000', PGLITE_DIR: 'memory' },
      url: 'http://127.0.0.1:3101/api/health',
      reuseExistingServer: false,
    },
    {
      command: 'pnpm --filter @traque/web exec vite --port 5174 --strictPort --bypass-lock',
      env: { VITE_API_TARGET: 'http://127.0.0.1:3101' },
      url: 'http://localhost:5174',
      reuseExistingServer: false,
    },
  ],
});
