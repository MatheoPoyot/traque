import { useState, type CSSProperties, type ReactNode } from 'react';
import { LIMITS, type GameSettings } from '@traque/shared';
import { t } from '../i18n';
import { formatDistance, formatMinutes } from '../lib/format';

// ---------------------------------------------------------------------------
// Petites briques de formulaire
// ---------------------------------------------------------------------------

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const pct = ((props.value - props.min) / (props.max - props.min)) * 100;
  return (
    <label className="slider-field">
      <span className="slider-head">
        <span className="label">{props.label}</span>
        <span className="slider-value">{props.format(props.value)}</span>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        style={{ '--pct': `${pct}%` } as CSSProperties}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch-row">
      <span style={{ fontWeight: 600 }}>{label}</span>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3 className="label" style={{ margin: 0 }}>
        {title}
      </h3>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Formulaire complet des réglages de l'hôte
// ---------------------------------------------------------------------------

export function SettingsForm({ value, onChange }: { value: GameSettings; onChange: (s: GameSettings) => void }) {
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState(false);
  const set = (patch: Partial<GameSettings>) => onChange({ ...value, ...patch });
  const setZone = (patch: Partial<GameSettings['zone']>) => set({ zone: { ...value.zone, ...patch } });
  const setShrink = (patch: Partial<GameSettings['shrink']>) => set({ shrink: { ...value.shrink, ...patch } });

  // Provisoire : à l'étape 2, l'hôte placera la zone directement sur la carte.
  const useMyPosition = () => {
    setLocating(true);
    setLocateError(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setZone({ center: { lat: pos.coords.latitude, lng: pos.coords.longitude } });
      },
      () => {
        setLocating(false);
        setLocateError(true);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const shrinkFinalMax = Math.min(LIMITS.shrinkFinalDiameterM.max, value.zone.diameterM - 50);

  return (
    <div className="stack" style={{ gap: 0 }}>
      <Section title={t('settings.duration')}>
        <Slider
          label={t('settings.duration')}
          value={value.durationMin}
          min={LIMITS.durationMin.min}
          max={LIMITS.durationMin.max}
          step={5}
          format={formatMinutes}
          onChange={(durationMin) => set({ durationMin })}
        />
        <Slider
          label={t('settings.headStart')}
          value={value.headStartMin}
          min={LIMITS.headStartMin.min}
          max={LIMITS.headStartMin.max}
          format={formatMinutes}
          onChange={(headStartMin) => set({ headStartMin })}
        />
      </Section>

      <Section title={t('settings.pingInterval')}>
        <Switch
          label={t('settings.pingsEnabled')}
          checked={value.pingIntervalMin !== null}
          onChange={(on) => set({ pingIntervalMin: on ? LIMITS.pingIntervalMin.default : null })}
        />
        {value.pingIntervalMin !== null && (
          <Slider
            label={t('settings.pingInterval')}
            value={value.pingIntervalMin}
            min={LIMITS.pingIntervalMin.min}
            max={LIMITS.pingIntervalMin.max}
            format={formatMinutes}
            onChange={(pingIntervalMin) => set({ pingIntervalMin })}
          />
        )}
      </Section>

      <Section title={t('settings.zone')}>
        <Switch label={t('settings.zoneEnabled')} checked={value.zone.enabled} onChange={(enabled) => setZone({ enabled })} />
        {value.zone.enabled && (
          <>
            <Slider
              label={t('settings.zoneDiameter')}
              value={value.zone.diameterM}
              min={LIMITS.zoneDiameterM.min}
              max={LIMITS.zoneDiameterM.max}
              step={20}
              format={formatDistance}
              onChange={(diameterM) =>
                onChange({
                  ...value,
                  zone: { ...value.zone, diameterM },
                  // La taille finale doit rester plus petite que la zone.
                  shrink: {
                    ...value.shrink,
                    finalDiameterM: Math.max(
                      LIMITS.shrinkFinalDiameterM.min,
                      Math.min(value.shrink.finalDiameterM, diameterM - 50),
                    ),
                  },
                })
              }
            />
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <span className="stack" style={{ gap: 2 }}>
                <span className="label">{t('settings.zoneCenter')}</span>
                <span className="small" style={{ color: value.zone.center ? 'var(--ok)' : 'var(--warn)' }}>
                  {value.zone.center
                    ? t('settings.zoneCenterSet', {
                        lat: value.zone.center.lat.toFixed(4),
                        lng: value.zone.center.lng.toFixed(4),
                      })
                    : t('settings.zoneCenterMissing')}
                </span>
              </span>
              <button type="button" className="btn btn-secondary" style={{ minHeight: 48, fontSize: '1rem' }} onClick={useMyPosition} disabled={locating}>
                📍 {locating ? t('settings.zoneLocating') : t('settings.zoneUseMyPosition')}
              </button>
            </div>
            {locateError && <p className="small" style={{ color: 'var(--warn)', margin: 0 }}>{t('settings.zoneLocateError')}</p>}

            <Switch label={t('settings.shrinkEnabled')} checked={value.shrink.enabled} onChange={(enabled) => setShrink({ enabled })} />
            {value.shrink.enabled && (
              <>
                <Slider
                  label={t('settings.shrinkFinal')}
                  value={Math.min(value.shrink.finalDiameterM, shrinkFinalMax)}
                  min={LIMITS.shrinkFinalDiameterM.min}
                  max={shrinkFinalMax}
                  step={10}
                  format={formatDistance}
                  onChange={(finalDiameterM) => setShrink({ finalDiameterM })}
                />
                <Slider
                  label={t('settings.shrinkInterval')}
                  value={value.shrink.intervalMin}
                  min={LIMITS.shrinkIntervalMin.min}
                  max={LIMITS.shrinkIntervalMin.max}
                  format={formatMinutes}
                  onChange={(intervalMin) => setShrink({ intervalMin })}
                />
              </>
            )}
          </>
        )}
      </Section>

      <Section title={t('settings.caughtMode')}>
        <div className="segmented">
          <button type="button" aria-pressed={value.caughtMode === 'spectator'} onClick={() => set({ caughtMode: 'spectator' })}>
            {t('settings.caughtSpectator')}
          </button>
          <button type="button" aria-pressed={value.caughtMode === 'hunter'} onClick={() => set({ caughtMode: 'hunter' })}>
            {t('settings.caughtHunter')}
          </button>
        </div>
      </Section>
    </div>
  );
}

/** Résumé d'une ligne des réglages (affiché aux joueurs qui ne sont pas l'hôte). */
export function settingsSummary(s: GameSettings): string {
  return t('settings.summary', {
    duration: formatMinutes(s.durationMin),
    ping: s.pingIntervalMin === null ? t('common.off').toLowerCase() : formatMinutes(s.pingIntervalMin),
    headStart: formatMinutes(s.headStartMin),
    zone: s.zone.enabled ? formatDistance(s.zone.diameterM) : t('common.off').toLowerCase(),
  });
}
