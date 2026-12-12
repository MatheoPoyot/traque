import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En développement, Vite transmet les appels /api et le WebSocket au serveur Node (port 3100).
// En production, c'est Nginx qui fait ce travail.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3100',
      '/socket.io': { target: 'http://127.0.0.1:3100', ws: true },
    },
  },
});
