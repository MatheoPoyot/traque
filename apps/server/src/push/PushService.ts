import { generateVAPIDKeys, sendNotification, type PushSubscription } from 'web-push';
import type { PushPayload } from './messages';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** Contact de l'administrateur (exigé par les services de push), ex. mailto:moi@exemple.fr */
  subject: string;
}

/** Fonction d'envoi (remplaçable dans les tests). Lève une erreur (avec statusCode) en cas d'échec. */
export type PushSender = (sub: PushSubscription, body: string, vapid: VapidConfig) => Promise<void>;

const defaultSender: PushSender = async (sub, body, vapid) => {
  await sendNotification(sub, body, {
    vapidDetails: vapid,
    TTL: 120, // une alerte de jeu n'a plus d'intérêt après 2 min
    urgency: 'high',
  });
};

/**
 * Notifications Web Push (Android ; iPhone avec iOS 16.4+ si l'appli est installée
 * sur l'écran d'accueil). On garde un abonnement par téléphone (identifiant d'appareil).
 */
export class PushService {
  private readonly subscriptions = new Map<string, PushSubscription>();

  constructor(
    readonly vapid: VapidConfig,
    private readonly sender: PushSender = defaultSender,
  ) {}

  /** Clés VAPID depuis l'environnement, ou clés temporaires (développement). */
  static fromEnv(env: NodeJS.ProcessEnv, warn: (msg: string) => void): PushService {
    let { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = env;
    if (!publicKey || !privateKey) {
      ({ publicKey, privateKey } = generateVAPIDKeys());
      warn('Clés VAPID absentes : clés temporaires générées (les abonnements seront perdus au redémarrage).');
    }
    return new PushService({ publicKey, privateKey, subject: env.VAPID_SUBJECT ?? 'mailto:admin@example.com' });
  }

  subscribe(deviceId: string, sub: PushSubscription): void {
    this.subscriptions.set(deviceId, sub);
  }

  has(deviceId: string): boolean {
    return this.subscriptions.has(deviceId);
  }

  /** Envoie à ces appareils (en arrière-plan : n'attend pas, n'échoue jamais). */
  send(deviceIds: string[], payload: PushPayload): void {
    const body = JSON.stringify(payload);
    for (const id of deviceIds) {
      const sub = this.subscriptions.get(id);
      if (!sub) continue;
      this.sender(sub, body, this.vapid).catch((err: { statusCode?: number }) => {
        // 404 / 410 : l'abonnement n'existe plus (appli désinstallée…) → on l'oublie.
        if (err?.statusCode === 404 || err?.statusCode === 410) this.subscriptions.delete(id);
      });
    }
  }
}
