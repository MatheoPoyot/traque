import { defineConfig } from 'tsup';

// Produit un seul fichier dist/index.js qui inclut le paquet partagé @traque/shared.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  noExternal: ['@traque/shared'],
});
