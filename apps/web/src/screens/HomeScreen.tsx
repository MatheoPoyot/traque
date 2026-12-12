import { useNavigate } from 'react-router';
import { Avatar } from '../components/Avatar';
import { APP } from '../config';
import { t } from '../i18n';
import { useGameStore } from '../store/gameStore';

export function HomeScreen() {
  const navigate = useNavigate();
  const profile = useGameStore((s) => s.profile)!;

  return (
    <main className="home">
      {/* En-tête rouge plein cadre : le nom du jeu, très gros. */}
      <header className="home-hero">
        <button className="profile-chip" onClick={() => navigate('/profil')} aria-label={t('home.editProfile')}>
          <Avatar avatar={profile.avatar} color={profile.color} />
          <span>{t('home.hello', { name: profile.name })}</span>
        </button>
        <h1 className="wordmark">{APP.name}</h1>
        <p className="home-tagline">{APP.tagline}</p>
      </header>

      <div className="home-actions">
        <button className="btn btn-primary btn-block btn-xl" onClick={() => navigate('/creer')}>
          {t('home.create')}
        </button>
        <button className="btn btn-dark btn-block btn-xl" onClick={() => navigate('/rejoindre')}>
          {t('home.join')}
        </button>

        <nav className="home-links">
          <button className="link-row" onClick={() => navigate('/demo')}>
            {t('home.demo')}
          </button>
          <button className="link-row" onClick={() => navigate('/tutoriel')}>
            {t('home.tutorial')}
          </button>
          <button className="link-row" onClick={() => navigate('/classement')}>
            {t('home.leaderboard')}
          </button>
          <button className="link-row" onClick={() => navigate('/bienvenue')}>
            {t('home.setup')}
          </button>
        </nav>
      </div>
    </main>
  );
}
