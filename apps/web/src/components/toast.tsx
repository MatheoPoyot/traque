import { create } from 'zustand';
import { t } from '../i18n';

interface ToastState {
  message: string | null;
  kind: 'info' | 'error';
  show: (message: string, kind?: 'info' | 'error') => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const useToast = create<ToastState>((set) => ({
  message: null,
  kind: 'info',
  show: (message, kind = 'info') => {
    clearTimeout(timer);
    set({ message, kind });
    timer = setTimeout(() => set({ message: null }), 3200);
  },
}));

export const toast = (message: string) => useToast.getState().show(message);
/** Affiche le message français correspondant à un code d'erreur du serveur. */
export const toastError = (code: string) => useToast.getState().show(t(`errors.${code}`), 'error');

export function Toast() {
  const { message, kind } = useToast();
  if (!message) return null;
  return (
    <div className={`toast ${kind === 'error' ? 'toast-error' : ''}`} role="status" aria-live="polite">
      {message}
    </div>
  );
}
