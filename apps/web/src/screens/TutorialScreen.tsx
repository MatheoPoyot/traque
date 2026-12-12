import { ChevronLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../i18n';

/** Met en gras les passages entre **étoiles** (texte des diapositives). */
function rich(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

const COUNT = 4;

/** Tutoriel en 4 écrans : équipes, pings, zone, prises et points. */
export function TutorialScreen() {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const last = index === COUNT - 1;
  const key = `tutorial.slides.${index}`;

  return (
    <main className="screen onboarding" data-testid="tutorial">
      <div className="screen-header">
        <button className="btn btn-icon" onClick={() => navigate('/')} aria-label={t('common.back')}>
          <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
        </button>
        <h1 className="screen-title">{t('tutorial.title')}</h1>
      </div>

      <section className="onboarding-body stack" key={index}>
        <h2 className="screen-title">{t(`${key}.title`)}</h2>
        <p>{rich(t(`${key}.text`))}</p>
      </section>

      <div className="onboarding-dots" aria-hidden>
        {Array.from({ length: COUNT }, (_, i) => (
          <span key={i} className={i === index ? 'on' : ''} />
        ))}
      </div>
      <div className="row" style={{ gap: 10 }}>
        {index > 0 && (
          <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setIndex(index - 1)}>
            {t('tutorial.prev')}
          </button>
        )}
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={() => (last ? navigate('/') : setIndex(index + 1))}>
          {last ? t('tutorial.done') : t('tutorial.next')}
        </button>
      </div>
      {last && (
        <button className="btn btn-ghost btn-block" onClick={() => navigate('/demo')}>
          {t('tutorial.tryDemo')}
        </button>
      )}
    </main>
  );
}
