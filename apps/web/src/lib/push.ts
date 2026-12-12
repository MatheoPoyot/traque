import { call } from '../net/socket';

// Notifications Web Push : utiles quand l'appli est fermée ou l'écran éteint.
// Android : marche dans le navigateur. iPhone : seulement si l'appli est installée
// sur l'écran d'accueil (iOS 16.4 ou plus récent).

export type PushStatus = 'unsupported' | 'needs_install' | 'denied' | 'off' | 'on';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

function supported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** État actuel des notifications sur ce téléphone. */
export async function getPushStatus(): Promise<PushStatus> {
  if (!supported()) return isIos() && !isStandalone() ? 'needs_install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Convertit la clé publique (base64 « URL ») au format attendu par le navigateur. */
function keyToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function sendToServer(sub: PushSubscription): Promise<boolean> {
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return false;
  const res = await call('push:subscribe', {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  });
  return res.ok;
}

/** Demande l'autorisation puis abonne ce téléphone. À appeler sur un appui (exigé par les navigateurs). */
export async function enablePush(): Promise<PushStatus> {
  if (!supported()) return getPushStatus();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const res = await fetch('/api/push/key');
    if (!res.ok) return 'unsupported';
    const { publicKey } = (await res.json()) as { publicKey: string };
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
  }
  return (await sendToServer(sub)) ? 'on' : 'off';
}

/** À chaque connexion : redonne l'abonnement existant au serveur (il ne le garde qu'en mémoire). */
export async function resendPushSubscription(): Promise<void> {
  if (!supported() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await sendToServer(sub);
}
