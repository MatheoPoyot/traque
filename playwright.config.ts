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
    baseURL: 'http://localhost:5173',
    trace: 'off',
    // Chemin vers un Chromium déjà installé (optionnel, ex. dans un conteneur).
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  webServer: [
    {
      command: 'pnpm --filter @traque/server dev',
      url: 'http://127.0.0.1:3100/api/health',
      reuseExistingServer: true,
    },
    {
      command: 'pnpm --filter @traque/web dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
    },
  ],
});
