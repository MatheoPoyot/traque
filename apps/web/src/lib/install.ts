import { create } from 'zustand';

// Installation de l'appli sur l'écran d'accueil.
//  - Android (Chrome, Edge, Samsung…) : le navigateur propose un bouton « Installer »
//    via l'événement `beforeinstallprompt`, qu'on garde pour l'afficher au bon moment.
//  - iPhone (Safari) : pas de bouton possible, il faut passer par Partager → « Sur l'écran d'accueil ».

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type Platform = 'ios' | 'android' | 'other';

export function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  // Les iPad récents se présentent comme des Mac : on les reconnaît à l'écran tactile.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'other';
}

/** Vrai si l'appli est lancée depuis son icône (installée). */
export function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

interface InstallStore {
  /** Proposition d'installation gardée de côté (Android). */
  deferred: BeforeInstallPromptEvent | null;
  installed: boolean;
}

export const useInstallStore = create<InstallStore>(() => ({ deferred: null, installed: isInstalled() }));

/** À appeler une fois au démarrage. */
export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // on affichera notre propre bouton
    useInstallStore.setState({ deferred: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => useInstallStore.setState({ deferred: null, installed: true }));
}

/** Affiche la fenêtre d'installation du navigateur (Android). Renvoie vrai si acceptée. */
export async function promptInstall(): Promise<boolean> {
  const { deferred } = useInstallStore.getState();
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  useInstallStore.setState({ deferred: null, installed: outcome === 'accepted' });
  return outcome === 'accepted';
}
