import type { Team } from '@traque/shared';
import type { PushNotice } from '../game/GameRoom';

// Textes des notifications Web Push (affichées quand l'appli est fermée).
// ⚠️ Jamais de position dans une notification : elle pourrait s'afficher sur
// l'écran verrouillé et être vue par quelqu'un d'autre.

export interface PushPayload {
  title: string;
  body: string;
  /** Une notification du même « tag » remplace la précédente (pas d'empilement). */
  tag: string;
  /** Page à ouvrir quand on touche la notification. */
  url: string;
  /** Faire vibrer / sonner même si une notification du même tag est déjà affichée. */
  renotify?: boolean;
}

export function pushText(notice: PushNotice, team: Team, gameCode: string, appName: string): PushPayload {
  const url = `/partie/${gameCode}`;
  const v = notice.vars ?? {};
  switch (notice.kind) {
    case 'hunt_start':
      return {
        title: appName,
        body: team === 'hunter' ? 'La chasse commence : à vous de jouer !' : 'Les chasseurs sont lâchés ! Reste bien caché.',
        tag: 'phase',
        url,
      };
    case 'ping':
      return {
        title: '📡 Ping !',
        body: team === 'hunter' ? 'Nouvelles positions des fuyards.' : 'Les chasseurs viennent de voir ta position.',
        tag: 'ping',
        url,
        renotify: true,
      };
    case 'shrink_soon':
      return { title: '⭕ Zone', body: 'La zone rétrécit dans 30 secondes !', tag: 'zone', url, renotify: true };
    case 'out_of_zone':
      return { title: '⚠️ Hors zone !', body: 'Reviens dans la zone avant d\'être repéré.', tag: 'zone-out', url, renotify: true };
    case 'exposed':
      return { title: '👁 Tu es visible !', body: 'Les chasseurs te voient en direct. Reviens dans la zone !', tag: 'zone-out', url, renotify: true };
    case 'caught':
      return { title: '✋ Prise', body: `${v.runner ?? 'Un fuyard'} a été attrapé !`, tag: 'caught', url };
    case 'catch_claim':
      return {
        title: '✋ Attrapé ?',
        body: `${v.hunter ?? 'Un chasseur'} dit t'avoir attrapé. Ouvre l'appli pour confirmer ou contester.`,
        tag: 'catch',
        url,
        renotify: true,
      };
    case 'ended':
      return { title: '🏁 Fin de la manche', body: 'Viens voir les résultats !', tag: 'phase', url };
  }
}
