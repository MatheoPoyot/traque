import { ChevronLeft } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { DEFAULT_SETTINGS, type GameSettings, type TeamChoice } from '@traque/shared';
import { GroupPicker, type GroupChoice } from '../components/GroupPicker';
import { SettingsForm } from '../components/SettingsForm';
import { TeamPicker } from '../components/TeamPicker';
import { toastError } from '../components/toast';
import { t } from '../i18n';
import { setCurrentGame } from '../lib/device';
import { knownGroups } from '../lib/groups';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';

/** L'hôte règle sa partie puis la crée. */
export function CreateScreen() {
  const navigate = useNavigate();
  const sessionReady = useGameStore((s) => s.sessionReady);
  const setGame = useGameStore((s) => s.setGame);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [team, setTeam] = useState<TeamChoice>('hunter');
  const [busy, setBusy] = useState(false);
  // Par défaut : le dernier groupe utilisé sur ce téléphone.
  const [group, setGroup] = useState<GroupChoice>(() => {
    const last = knownGroups()[0];
    return last ? { id: last.id, name: last.name } : { name: t('group.default') };
  });
  const groupName = group.name.trim();

  const create = async () => {
    setBusy(true);
    const res = await call('game:create', { settings, team, group: { id: group.id, name: groupName } });
    setBusy(false);
    if (!res.ok) return toastError(res.error);
    setGame(res.data);
    setCurrentGame(res.data.code);
    navigate(`/partie/${res.data.code}`, { replace: true });
  };

  return (
    <main className="screen">
      <div className="screen-header">
        <button className="btn btn-icon" onClick={() => navigate('/')} aria-label={t('common.back')}>
          <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
        </button>
        <h1 className="screen-title">{t('create.title')}</h1>
      </div>

      <section className="stack">
        <h2 className="label" style={{ margin: 0 }}>{t('create.yourTeam')}</h2>
        <TeamPicker value={team} onChange={setTeam} />
      </section>

      <section className="stack">
        <h2 className="label" style={{ margin: 0 }}>{t('group.title')}</h2>
        <GroupPicker value={group} onChange={setGroup} />
      </section>

      <section className="card">
        <SettingsForm value={settings} onChange={setSettings} />
      </section>

      <div className="bottom-bar">
        <button className="btn btn-primary btn-block" disabled={busy || !sessionReady || !groupName} onClick={create}>
          {t('create.submit')}
        </button>
      </div>
    </main>
  );
}
