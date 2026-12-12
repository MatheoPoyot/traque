import { GROUP_NAME_MAX } from '@traque/shared';
import { t } from '../i18n';
import { knownGroups } from '../lib/groups';

export interface GroupChoice {
  /** Absent = nouveau groupe. */
  id?: string;
  name: string;
}

/**
 * Choix du groupe d'amis pour le classement : un groupe déjà connu de ce téléphone,
 * ou un nouveau groupe (on lui donne un nom).
 */
export function GroupPicker({ value, onChange }: { value: GroupChoice; onChange: (g: GroupChoice) => void }) {
  const groups = knownGroups();
  return (
    <div className="stack" style={{ gap: 8 }}>
      {groups.length > 0 && (
        <select
          className="input"
          aria-label={t('group.choose')}
          value={value.id ?? ''}
          onChange={(e) => {
            const g = groups.find((x) => x.id === e.target.value);
            onChange(g ? { id: g.id, name: g.name } : { name: '' });
          }}
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
          <option value="">{t('group.new')}</option>
        </select>
      )}
      {!value.id && (
        <input
          className="input"
          value={value.name}
          maxLength={GROUP_NAME_MAX}
          placeholder={t('group.placeholder')}
          aria-label={t('group.name')}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      )}
      <p className="muted small" style={{ margin: 0 }}>{t('group.hint')}</p>
    </div>
  );
}
