/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

// Service worker :
//  - met l'appli en cache → elle s'ouvre même sans réseau (la partie, elle, a besoin du réseau) ;
//  - garde les morceaux de carte déjà vus (utile quand le réseau est faible dehors) ;
//  - affiche les notifications Web Push envoyées par le serveur.

declare let self: ServiceWorkerGlobalScope;

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Toutes les pages (/, /j/ABC123, /partie/…) sont servies par index.html, sauf l'API.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//, /^\/socket\.io\//] }));

// Tuiles OpenStreetMap déjà affichées : gardées 7 jours (500 au maximum, ~10 Mo).
// On ne télécharge JAMAIS de tuiles à l'avance (interdit par les règles d'OpenStreetMap).
registerRoute(
  ({ url }) => url.hostname === 'tile.openstreetmap.org',
  new CacheFirst({
    cacheName: 'tuiles-carte',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 500, maxAgeSeconds: 7 * 24 * 3600, purgeOnQuotaError: true }),
    ],
  }),
);

interface PushPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
  renotify?: boolean;
}

self.addEventListener('push', (event) => {
  let data: PushPayload;
  try {
    data = event.data?.json() as PushPayload;
  } catch {
    return;
  }
  event.waitUntil(
    (async () => {
      // Si l'appli est déjà affichée à l'écran, inutile de notifier (l'alerte est dans l'appli).
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.some((w) => w.visibilityState === 'visible' && w.focused)) return;
      await self.registration.showNotification(data.title, {
        body: data.body,
        tag: data.tag,
        icon: '/favicon.svg',
        badge: '/favicon.svg',
        data: { url: data.url },
        // `renotify` et `vibrate` ne sont pas encore dans les types TypeScript standard.
        ...({ renotify: data.renotify ?? false, vibrate: [200, 100, 200] } as object),
      });
    })(),
  );
});

// Toucher la notification : ouvre (ou remet au premier plan) l'appli sur la partie.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | null)?.url ?? '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows[0];
      if (existing) {
        await existing.focus();
        await existing.navigate(url).catch(() => undefined);
      } else {
        await self.clients.openWindow(url);
      }
    })(),
  );
});
