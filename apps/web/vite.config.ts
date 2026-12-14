import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import { APP } from './src/config';

// En développement, Vite transmet les appels /api et le WebSocket au serveur Node (port 3100).
// En production, c'est Nginx qui fait ce travail.
// Adresse du serveur Node (modifiable pour les tests de bout en bout).
const API = process.env.VITE_API_TARGET ?? 'http://127.0.0.1:3100';
// `pnpm dev:telephone` : HTTPS avec un certificat de test, pour que le GPS marche
// sur un téléphone du même Wi-Fi (le téléphone affichera un avertissement à accepter).

export default defineConfig(({ mode }) => ({
  plugins: [
    ...(mode === 'telephone' ? [basicSsl()] : []),
    react(),
    // Le nom de l'appli (src/config.ts) est aussi mis dans index.html.
    { name: 'app-name', transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP.name) },
    // Service worker « maison » (src/sw.ts) : cache de l'appli + notifications Web Push.
    // Le manifeste permet d'installer l'appli sur l'écran d'accueil (comme une vraie appli).
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false, // enregistré à la main dans main.tsx
      manifest: {
        name: APP.name,
        short_name: APP.name,
        description: APP.tagline,
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: APP.colors.background,
        theme_color: APP.colors.primary,
        categories: ['games', 'sports'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Rejoindre une partie', url: '/rejoindre' },
          { name: 'Créer une partie', url: '/creer' },
        ],
      },
      // Polices : seulement les caractères latins (les autres alphabets ne servent pas ici).
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png}', '**/*-latin-wdth-*.woff2'] },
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
}));
