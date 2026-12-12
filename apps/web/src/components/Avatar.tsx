import type { CSSProperties } from 'react';

export function Avatar({ avatar, color, large }: { avatar: string; color: string; large?: boolean }) {
  return (
    <span className={`avatar ${large ? 'avatar-lg' : ''}`} style={{ '--c': color } as CSSProperties} aria-hidden>
      {avatar}
    </span>
  );
}
