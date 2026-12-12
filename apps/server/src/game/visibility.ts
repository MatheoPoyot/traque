import type { PositionView } from '@traque/shared';
import type { Player } from './GameRoom';

// ===========================================================================
// RÈGLES DE VISIBILITÉ — appliquées côté SERVEUR uniquement.
// ---------------------------------------------------------------------------
// Le serveur n'envoie JAMAIS à un téléphone une position que ce joueur n'a pas
// le droit de voir. Même en fouillant dans les outils de développement du
// navigateur, un fuyard ne peut donc pas trouver la position des chasseurs.
// ===========================================================================

/**
 * `viewer` a-t-il le droit de voir la position EN DIRECT de `target` ?
 *
 *  - on se voit toujours soi-même ;
 *  - un spectateur (joueur attrapé) voit tout le monde ;
 *  - la position d'un spectateur n'intéresse personne (il ne joue plus) ;
 *  - on voit ses coéquipiers ;
 *  - un chasseur voit un fuyard en direct UNIQUEMENT s'il est « exposé »
 *    (hors zone depuis plus de 30 s) ; sinon, seulement par les pings ;
 *  - un fuyard ne voit jamais les chasseurs.
 */
export function canSeeLive(viewer: Player, target: Player): boolean {
  if (viewer.id === target.id) return true;
  if (viewer.status === 'spectator') return true;
  if (target.status === 'spectator') return false;
  if (viewer.team === target.team) return true;
  if (viewer.team === 'hunter' && target.team === 'runner') return target.exposed;
  return false;
}

/** Les pings (photos des positions des fuyards) sont réservés aux chasseurs et aux spectateurs. */
export function receivesPings(viewer: Player): boolean {
  return viewer.status === 'spectator' || viewer.team === 'hunter';
}

/** L'info « signal perdu » n'est donnée qu'aux coéquipiers (et aux spectateurs). */
export function canSeeSignal(viewer: Player, target: Player): boolean {
  return viewer.id === target.id || viewer.status === 'spectator' || viewer.team === target.team;
}

export function toPositionView(p: Player): PositionView | null {
  if (!p.lastFix) return null;
  const view: PositionView = { id: p.id, ...p.lastFix };
  if (p.team === 'runner' && p.exposed) view.exposed = true;
  return view;
}
