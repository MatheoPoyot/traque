import { create } from 'zustand';
import type { GameStateView, Profile } from '@traque/shared';
import { loadProfile } from '../lib/device';

export type ConnectionStatus = 'connecting' | 'online' | 'offline';

interface GameStore {
  profile: Profile | null;
  connection: ConnectionStatus;
  /** Vrai une fois que le serveur a accepté notre `session:hello`. */
  sessionReady: boolean;
  /** Dernier état de partie reçu du serveur (le client ne fait qu'afficher). */
  game: GameStateView | null;
  /** Décalage entre l'horloge du serveur et celle du téléphone (ms). */
  clockOffset: number;
  setProfile: (p: Profile) => void;
  setConnection: (c: ConnectionStatus) => void;
  setSessionReady: (ready: boolean) => void;
  setGame: (g: GameStateView | null) => void;
}

export const useGameStore = create<GameStore>((set) => ({
  profile: loadProfile(),
  connection: 'connecting',
  sessionReady: false,
  game: null,
  clockOffset: 0,
  setProfile: (profile) => set({ profile }),
  setConnection: (connection) => set({ connection }),
  setSessionReady: (sessionReady) => set({ sessionReady }),
  setGame: (game) =>
    set(game ? { game, clockOffset: game.serverNow - Date.now() } : { game: null }),
}));

/** Heure actuelle « côté serveur », pour des comptes à rebours identiques sur tous les téléphones. */
export const serverNow = () => Date.now() + useGameStore.getState().clockOffset;
