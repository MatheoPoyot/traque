import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// En développement, Vite transmet les appels /api et le WebSocket au serveur Node (port 3100).
// En production, c'est Nginx qui fait ce travail.
// Adresse du serveur Node (modifiable pour les tests de bout en bout).
const API = process.env.VITE_API_TARGET ?? 'http://127.0.0.1:3100';

export default defineConfig({
  plugins: [
    react(),
    // Service worker « maison » (src/sw.ts) : cache de l'appli + notifications Web Push.
    // Le manifeste complet (icônes, installation) est ajouté à l'étape PWA.
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false, // enregistré à la main dans main.tsx
      manifest: false,
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      // En développement, pas de service worker (il gênerait le rechargement à chaud).
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': API,
      '/socket.io': { target: API, ws: true },
    },
  },
});
