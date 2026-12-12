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
import { startConnection } from './net/socket';

startConnection();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
