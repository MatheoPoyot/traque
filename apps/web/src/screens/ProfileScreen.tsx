import { ChevronLeft } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { PLAYER_AVATARS, PLAYER_COLORS } from '@traque/shared';
import { Avatar } from '../components/Avatar';
import { t } from '../i18n';
import { randomProfileDefaults, saveProfile } from '../lib/device';
import { useGameStore } from '../store/gameStore';

/** Création / modification du profil (pseudo, couleur, avatar), stocké sur le téléphone. */
export function ProfileScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const current = useGameStore((s) => s.profile);
  const setProfile = useGameStore((s) => s.setProfile);
  const [defaults] = useState(randomProfileDefaults);
  const [name, setName] = useState(current?.name ?? '');
  const [color, setColor] = useState(current?.color ?? defaults.color);
  const [avatar, setAvatar] = useState(current?.avatar ?? defaults.avatar);

  const trimmed = name.trim();
  const submit = () => {
    if (!trimmed) return;
    const profile = { name: trimmed.slice(0, 20), color, avatar };
    saveProfile(profile);
    setProfile(profile);
    // `next` : page où retourner après (ex. le lien d'invitation /j/ABC123).
    const next = params.get('next');
    navigate(next && next.startsWith('/') ? next : '/', { replace: true });
  };

  return (
    <form
      className="screen"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="screen-header">
        {current && (
          <button type="button" className="btn btn-icon" onClick={() => navigate(-1)} aria-label={t('common.back')}>
            <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
          </button>
        )}
        <h1 className="screen-title">{t('profile.title')}</h1>
      </div>
      <p className="muted" style={{ margin: 0 }}>{t('profile.subtitle')}</p>

      <div className="row" style={{ gap: 16 }}>
        <Avatar avatar={avatar} color={color} large />
        <label className="stack" style={{ flex: 1, gap: 6 }}>
          <span className="label">{t('profile.name')}</span>
          <input
            className="input"
            value={name}
            maxLength={20}
            autoComplete="nickname"
            placeholder={t('profile.namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      </div>

      <div className="stack">
        <span className="label">{t('profile.color')}</span>
        <div className="swatches">
          {PLAYER_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="swatch"
              style={{ background: c }}
              aria-pressed={c === color}
              aria-label={c}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
      </div>

      <div className="stack">
        <span className="label">{t('profile.avatar')}</span>
        <div className="swatches">
          {PLAYER_AVATARS.map((a) => (
            <button key={a} type="button" className="emoji-pick" aria-pressed={a === avatar} onClick={() => setAvatar(a)}>
              {a}
            </button>
          ))}
        </div>
      </div>

      <div className="bottom-bar">
        <button type="submit" className="btn btn-primary btn-block" disabled={!trimmed}>
          {current ? t('common.save') : t('common.continue')}
        </button>
      </div>
    </form>
  );
}
