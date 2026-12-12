import type { GroupRef } from '@traque/shared';

// Groupes d'amis connus de CE téléphone (ceux où on a déjà joué), pour le classement.
// L'identifiant d'un groupe sert de « clé » : seuls ceux qui ont joué dedans le connaissent.

const KEY = 'traque.groups';

export interface KnownGroup extends GroupRef {
  lastPlayedAt: number;
}

export function knownGroups(): KnownGroup[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as KnownGroup[];
    return Array.isArray(list) ? list.sort((a, b) => b.lastPlayedAt - a.lastPlayedAt) : [];
  } catch {
    return [];
  }
}

export function rememberGroup(group: GroupRef): void {
  const list = knownGroups().filter((g) => g.id !== group.id);
  list.unshift({ ...group, lastPlayedAt: Date.now() });
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20)));
}
