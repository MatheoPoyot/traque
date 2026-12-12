import { useNavigate } from 'react-router';
import { Avatar } from '../components/Avatar';
import { APP } from '../config';
import { t } from '../i18n';
import { useGameStore } from '../store/gameStore';

export function HomeScreen() {
  const navigate = useNavigate();
  const profile = useGameStore((s) => s.profile)!;

  return (
    <main className="screen home">
      <div className="row">
        <button className="profile-chip" onClick={() => navigate('/profil')} aria-label={t('home.editProfile')}>
          <Avatar avatar={profile.avatar} color={profile.color} />
          <span style={{ fontWeight: 700 }}>{t('home.hello', { name: profile.name })}</span>
        </button>
      </div>

      <div className="logo">
        <h1 className="logo-word">{APP.name}</h1>
        <span className="logo-slash" />
        <span className="logo-tagline">{APP.tagline}</span>
      </div>

      <div className="stack" style={{ gap: 16 }}>
        <button className="btn btn-primary btn-block" onClick={() => navigate('/creer')}>
          {t('home.create')}
        </button>
        <button className="btn btn-secondary btn-block" onClick={() => navigate('/rejoindre')}>
          {t('home.join')}
        </button>
        <button className="btn btn-ghost btn-block" onClick={() => navigate('/bienvenue')}>
          {t('home.setup')}
        </button>
        <p className="muted small" style={{ textAlign: 'center', margin: '4px 0 0' }}>
          {t('home.soon')}
        </p>
      </div>
    </main>
  );
}
