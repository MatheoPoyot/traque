import { Bell, Download, MapPin } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { APP } from '../config';
import { t } from '../i18n';
import { detectPlatform, promptInstall, useInstallStore } from '../lib/install';
import { setOnboarded } from '../lib/onboarding';
import { enablePush, getPushStatus, type PushStatus } from '../lib/push';
import { getLocationProvider } from '../location';

type LocationState = 'idle' | 'asking' | 'ok' | 'denied' | 'unavailable';

/** Liste numérotée d'étapes (instructions d'installation). */
function Steps({ prefix, count }: { prefix: string; count: number }) {
  return (
    <ol className="onboarding-steps">
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>{t(`${prefix}.${i}`, { app: APP.name })}</li>
      ))}
    </ol>
  );
}

function LocationStep() {
  const [state, setState] = useState<LocationState>('idle');
  const ask = async () => {
    setState('asking');
    try {
      await getLocationProvider().getCurrent();
      setState('ok');
    } catch (err) {
      setState(err === 'denied' ? 'denied' : 'unavailable');
    }
  };
  return (
    <>
      <p>{t('onboarding.locationText')}</p>
      {state === 'ok' ? (
        <p className="onboarding-ok">{t('onboarding.locationOk')}</p>
      ) : (
        <button className="btn btn-primary btn-block" onClick={ask} disabled={state === 'asking'}>
          <MapPin aria-hidden size={22} /> {t('onboarding.locationButton')}
        </button>
      )}
      {state === 'denied' && <p className="alert alert-warn">{t('onboarding.locationDenied')}</p>}
      {state === 'unavailable' && <p className="alert alert-warn">{t('onboarding.locationUnavailable')}</p>}
    </>
  );
}

function InstallStep() {
  const { deferred, installed } = useInstallStore();
  const platform = detectPlatform();
  if (installed) return <p className="onboarding-ok">{t('onboarding.installDone')}</p>;
  return (
    <>
      <p>{t('onboarding.installText')}</p>
      {deferred && (
        <button className="btn btn-primary btn-block" onClick={() => void promptInstall()}>
          <Download aria-hidden size={22} /> {t('onboarding.installButton')}
        </button>
      )}
      {platform === 'ios' && <Steps prefix="onboarding.iosSteps" count={3} />}
      {platform === 'android' && !deferred && <Steps prefix="onboarding.androidSteps" count={3} />}
      {platform === 'other' && !deferred && <p className="muted">{t('onboarding.desktopText')}</p>}
    </>
  );
}

function NotificationStep() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void getPushStatus().then(setStatus);
  }, []);
  return (
    <>
      <p>{t('onboarding.notifText')}</p>
      {status === 'off' && (
        <button
          className="btn btn-primary btn-block"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setStatus(await enablePush().catch(() => 'unsupported' as const));
            setBusy(false);
          }}
        >
          <Bell aria-hidden size={22} /> {t('alerts.pushEnable')}
        </button>
      )}
      {status === 'on' && <p className="onboarding-ok">{t('alerts.pushOn')}</p>}
      {status === 'denied' && <p className="muted">{t('alerts.pushDenied')}</p>}
      {status === 'needs_install' && <p className="muted">{t('alerts.pushNeedsInstall')}</p>}
      {status === 'unsupported' && <p className="muted">{t('alerts.pushUnsupported')}</p>}
    </>
  );
}

function TipsStep() {
  return (
    <ul className="onboarding-tips">
      {[0, 1, 2].map((i) => (
        <li key={i}>{t(`onboarding.tips.${i}`)}</li>
      ))}
    </ul>
  );
}

const STEPS: { title: string; body: () => ReactNode }[] = [
  { title: 'onboarding.locationTitle', body: () => <LocationStep /> },
  { title: 'onboarding.installTitle', body: () => <InstallStep /> },
  { title: 'onboarding.notifTitle', body: () => <NotificationStep /> },
  { title: 'onboarding.tipsTitle', body: () => <TipsStep /> },
];

/** Premier lancement : position, installation, notifications, conseils. */
export function OnboardingScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [index, setIndex] = useState(-1); // -1 = écran de bienvenue
  const step = index >= 0 ? STEPS[index] : undefined;
  const last = index === STEPS.length - 1;

  const finish = () => {
    setOnboarded();
    const next = params.get('next');
    navigate(next && next.startsWith('/') ? next : '/', { replace: true });
  };

  return (
    <main className="screen onboarding" data-testid="onboarding">
      <div className="row">
        <span className="spacer" />
        {!last && (
          <button className="btn btn-ghost" style={{ minHeight: 40 }} onClick={finish}>
            {t('onboarding.skip')}
          </button>
        )}
      </div>

      {step ? (
        <section className="onboarding-body stack" key={index}>
          <h1 className="screen-title">{t(step.title)}</h1>
          {step.body()}
        </section>
      ) : (
        <section className="onboarding-body stack">
          <p className="wordmark wordmark-ink">{APP.name}</p>
          <h2 className="screen-title">{t('onboarding.welcomeTitle')}</h2>
          <p>{t('onboarding.welcomeText', { app: APP.name })}</p>
        </section>
      )}

      <div className="onboarding-dots" aria-hidden>
        {[-1, ...STEPS.keys()].map((i) => (
          <span key={i} className={i === index ? 'on' : ''} />
        ))}
      </div>
      <button className="btn btn-primary btn-block" onClick={last ? finish : () => setIndex(index + 1)}>
        {last ? t('onboarding.start') : t('onboarding.next')}
      </button>
    </main>
  );
}
