import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Team } from '@traque/shared';
import { t } from '../i18n';
import { loadAlertPrefs, saveAlertPrefs, unlockAudio, type AlertPrefs } from '../lib/alerts';
import { enablePush, getPushStatus, type PushStatus } from '../lib/push';

/** Réglages des alertes (salle d'attente) : vibrations, son pour les chasseurs, notifications. */
export function AlertSettings({ team }: { team: Team }) {
  const [prefs, setPrefs] = useState<AlertPrefs>(loadAlertPrefs);
  const [push, setPush] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getPushStatus().then(setPush);
  }, []);

  const update = (next: AlertPrefs) => {
    setPrefs(next);
    saveAlertPrefs(next);
  };

  return (
    <section className="card stack" data-testid="alert-settings">
      <h2 className="label" style={{ margin: 0 }}>{t('alerts.title')}</h2>

      <label className="switch-row">
        <span>
          {t('alerts.vibrate')}
          <br />
          <span className="muted small">{t('alerts.vibrateHint')}</span>
        </span>
        <input
          type="checkbox"
          className="switch"
          checked={prefs.vibrate}
          onChange={(e) => {
            update({ ...prefs, vibrate: e.target.checked });
            if (e.target.checked && 'vibrate' in navigator) navigator.vibrate(100);
          }}
        />
      </label>

      {team === 'hunter' && (
        <label className="switch-row">
          <span>
            {t('alerts.sound')}
            <br />
            <span className="muted small">{t('alerts.soundHint')}</span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={prefs.hunterSound}
            onChange={(e) => {
              if (e.target.checked) unlockAudio();
              update({ ...prefs, hunterSound: e.target.checked });
            }}
          />
        </label>
      )}

      <div className="stack" style={{ gap: 6 }}>
        <span>
          {t('alerts.push')}
          <br />
          <span className="muted small">{t('alerts.pushHint')}</span>
        </span>
        {push === 'on' && <p className="small" style={{ margin: 0, color: 'var(--ok, #4ade80)' }}>{t('alerts.pushOn')}</p>}
        {push === 'off' && (
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setPush(await enablePush().catch(() => 'unsupported' as const));
              setBusy(false);
            }}
          >
            <Bell aria-hidden size={22} strokeWidth={2.25} /> {t('alerts.pushEnable')}
          </button>
        )}
        {push === 'denied' && <p className="muted small" style={{ margin: 0 }}>{t('alerts.pushDenied')}</p>}
        {push === 'needs_install' && <p className="muted small" style={{ margin: 0 }}>{t('alerts.pushNeedsInstall')}</p>}
        {push === 'unsupported' && <p className="muted small" style={{ margin: 0 }}>{t('alerts.pushUnsupported')}</p>}
      </div>
    </section>
  );
}
