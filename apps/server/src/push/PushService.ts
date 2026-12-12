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
/** Sauvegarde des abonnements en base (pour les retrouver après un redémarrage). */
export interface PushPersistence {
  save(deviceId: string, sub: PushSubscription): Promise<void>;
  remove(deviceId: string): Promise<void>;
}

export class PushService {
  private readonly subscriptions = new Map<string, PushSubscription>();
  private persistence: PushPersistence | null = null;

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

  /** Branche la base de données et recharge les abonnements enregistrés. */
  attachPersistence(persistence: PushPersistence, saved: { deviceId: string; subscription: PushSubscription }[]): void {
    this.persistence = persistence;
    for (const s of saved) this.subscriptions.set(s.deviceId, s.subscription);
  }

  subscribe(deviceId: string, sub: PushSubscription): void {
    const previous = this.subscriptions.get(deviceId);
    this.subscriptions.set(deviceId, sub);
    // Le téléphone renvoie son abonnement à chaque connexion : on n'écrit en base que s'il a changé.
    if (this.persistence && previous?.endpoint !== sub.endpoint) {
      this.persistence.save(deviceId, sub).catch((err) => console.error('[push] sauvegarde impossible', err));
    }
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
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          this.subscriptions.delete(id);
          this.persistence?.remove(id).catch(() => undefined);
        }
      });
    }
  }
}
