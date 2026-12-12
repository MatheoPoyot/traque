import type { CSSProperties } from 'react';
import type { TeamChoice } from '@traque/shared';
import { APP } from '../config';
import { t } from '../i18n';

const OPTIONS: { value: TeamChoice; color: string }[] = [
  { value: 'hunter', color: APP.colors.hunter },
  { value: 'runner', color: APP.colors.runner },
  { value: 'random', color: '#f6f5f2' },
];

/** Trois grosses cartes : Chasseur / Fuyard / Aléatoire. */
export function TeamPicker({ value, onChange }: { value: TeamChoice; onChange: (v: TeamChoice) => void }) {
  return (
    <div className="team-picker" role="radiogroup">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          className="team-option"
          aria-pressed={value === o.value}
          style={{ '--tc': o.color } as CSSProperties}
          onClick={() => onChange(o.value)}
        >
          <span className="team-dot" />
          <span className="stack" style={{ gap: 4 }}>
            <span className="team-name">{t(`team.${o.value}`)}</span>
            <span className="muted small">{t(`team.${o.value}Desc`)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
