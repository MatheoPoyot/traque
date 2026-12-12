import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { APP } from '../config';
import { t } from '../i18n';
import { toast } from './toast';

/** Code de la partie en gros, bouton « Inviter » (partage natif) et QR code à scanner. */
export function InviteCard({ code }: { code: string }) {
  const url = `${window.location.origin}/j/${code}`;
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    // Le QR code est généré sur le téléphone : aucun service externe.
    QRCode.toDataURL(url, { margin: 1, width: 264, color: { dark: '#0E0E10', light: '#FFFFFF' } })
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

  return (
    <div className="stack">
      <div className="code-badge">
        <span className="stack" style={{ gap: 2 }}>
          <span className="label" style={{ color: 'rgba(255,255,255,.8)' }}>{t('lobby.code')}</span>
          <span className="code" data-testid="game-code">{code}</span>
        </span>
        <button className="btn" onClick={share}>
          {t('lobby.invite')}
        </button>
      </div>
      {qr && (
        <div className="qr">
          <img src={qr} alt={url} />
          <span className="muted small" style={{ wordBreak: 'break-all' }}>{url}</span>
        </div>
      )}
    </div>
  );
}
