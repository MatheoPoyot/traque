import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Polices hébergées avec l'application (aucun appel à Google Fonts, fonctionne hors ligne).
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/900-italic.css';
import './styles.css';
import { App } from './App';
import { listenForInstall } from './lib/install';
import { startConnection } from './net/socket';

startConnection();
listenForInstall();

// Service worker (uniquement sur la version « construite » : cache + notifications).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js', { type: 'module' });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
