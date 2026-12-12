import { t } from '../i18n';
import { useGameStore } from '../store/gameStore';

/** Bandeau jaune en haut de l'écran quand la connexion au serveur est perdue. */
export function ConnectionBanner() {
  const connection = useGameStore((s) => s.connection);
  if (connection === 'online') return null;
  return (
    <div className="conn-banner" role="status">
      {connection === 'offline' ? t('connection.offline') : t('connection.connecting')}
    </div>
  );
}
