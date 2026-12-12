import { QrCode, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { APP } from '../config';
import { t } from '../i18n';
import { toast } from './toast';

/** Code de la partie en gros, bouton « Inviter » (partage natif) et QR code à scanner. */
export function InviteCard({ code }: { code: string }) {
  const url = `${window.location.origin}/j/${code}`;
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    // Le QR code est généré sur le téléphone : aucun service externe.
    QRCode.toDataURL(url, { margin: 1, width: 264, color: { dark: '#121417', light: '#FFFFFF' } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [url]);

  const share = async () => {
    const text = t('lobby.inviteShareText', { app: APP.name, code });
    // Web Share API : ouvre le menu de partage du téléphone (WhatsApp, SMS…).
    if (navigator.share) {
      try {
        await navigator.share({ title: APP.name, text, url });
        return;
      } catch {
        // L'utilisateur a annulé le partage : rien à faire.
        return;
      }
    }
    // Sinon (ordinateur), on copie le lien.
    try {
      await navigator.clipboard.writeText(url);
      toast(t('lobby.copied'));
    } catch {
      toast(url);
    }
  };

  // Le code est présenté comme un dossard de course : c'est l'élément fort de la salle d'attente.
  return (
    <section className="bib" aria-label={t('lobby.code')}>
      <div className="bib-body">
        <span className="bib-label">{t('lobby.code')}</span>
        <span className="bib-code" data-testid="game-code">
          {code}
        </span>
        <div className="bib-actions">
          <button className="btn btn-primary" onClick={share}>
            <Share2 aria-hidden size={20} /> {t('lobby.invite')}
          </button>
          {qr && (
            <button className="btn btn-secondary" onClick={() => setShowQr((v) => !v)} aria-expanded={showQr}>
              <QrCode aria-hidden size={20} /> {showQr ? t('lobby.hideQr') : t('lobby.showQr')}
            </button>
          )}
        </div>
        {qr && showQr && (
          <div className="qr">
            <img src={qr} alt={url} />
            <span className="muted small">{url}</span>
          </div>
        )}
      </div>
    </section>
  );
}
