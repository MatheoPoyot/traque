import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En développement, Vite transmet les appels /api et le WebSocket au serveur Node (port 3100).
// En production, c'est Nginx qui fait ce travail.
// Adresse du serveur Node (modifiable pour les tests de bout en bout).
const API = process.env.VITE_API_TARGET ?? 'http://127.0.0.1:3100';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': API,
      '/socket.io': { target: API, ws: true },
    },
  },
});
