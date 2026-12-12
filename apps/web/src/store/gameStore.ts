import { create } from 'zustand';
import type { ChatMessage, GameStateView, PingSnapshot, PositionView, Profile } from '@traque/shared';
import type { LocationErrorKind, LocationFix } from '../location';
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
  /** Positions que le serveur nous autorise à voir (id du joueur → position). */
  positions: Record<string, PositionView>;
  /** Ma position GPS locale (affichée tout de suite, même avant l'aller-retour serveur). */
  myFix: LocationFix | null;
  /** Dernier ping reçu (chasseurs et spectateurs seulement). */
  lastPing: PingSnapshot | null;
  setLastPing: (p: PingSnapshot) => void;
  locationError: LocationErrorKind | null;
  /** Radio d'équipe : messages de MON canal (le serveur ne m'envoie que ceux-là). */
  chat: ChatMessage[];
  /** Nombre de messages radio non lus (panneau fermé). */
  chatUnread: number;
  chatOpen: boolean;
  setChatHistory: (list: ChatMessage[]) => void;
  addChatMessage: (m: ChatMessage, mine: boolean) => void;
  setChatOpen: (open: boolean) => void;
  setProfile: (p: Profile) => void;
  applyPositions: (full: boolean, list: PositionView[]) => void;
  setMyFix: (fix: LocationFix | null) => void;
  setLocationError: (e: LocationErrorKind | null) => void;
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
  positions: {},
  myFix: null,
  lastPing: null,
  setLastPing: (lastPing) => set({ lastPing }),
  locationError: null,
  chat: [],
  chatUnread: 0,
  chatOpen: false,
  setChatHistory: (chat) => set({ chat, chatUnread: 0 }),
  addChatMessage: (m, mine) =>
    set((s) => ({
      chat: [...s.chat.slice(-49), m],
      chatUnread: s.chatOpen || mine ? 0 : s.chatUnread + 1,
    })),
  setChatOpen: (chatOpen) => set((s) => ({ chatOpen, chatUnread: chatOpen ? 0 : s.chatUnread })),
  setProfile: (profile) => set({ profile }),
  applyPositions: (full, list) =>
    set((s) => {
      const next = full ? {} : { ...s.positions };
      for (const p of list) next[p.id] = p;
      return { positions: next };
    }),
  setMyFix: (myFix) => set({ myFix }),
  setLocationError: (locationError) => set({ locationError }),
  setConnection: (connection) => set({ connection }),
  setSessionReady: (sessionReady) => set({ sessionReady }),
  setGame: (game) =>
    set((s) =>
      game
        ? {
            game,
            clockOffset: game.serverNow - Date.now(),
            // Nouvelle partie : on oublie les positions de l'ancienne.
            positions: s.game?.code === game.code ? s.positions : {},
            lastPing: s.game?.code === game.code ? s.lastPing : null,
          }
        : { game: null, positions: {}, lastPing: null, chat: [], chatUnread: 0 },
    ),
}));

/** Heure actuelle « côté serveur », pour des comptes à rebours identiques sur tous les téléphones. */
export const serverNow = () => Date.now() + useGameStore.getState().clockOffset;
