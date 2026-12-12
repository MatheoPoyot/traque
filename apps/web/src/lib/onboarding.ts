// Premier lancement : l'écran « Bienvenue » (position, installation, notifications) n'est montré qu'une fois.
const KEY = 'traque.onboarded';

export const isOnboarded = () => localStorage.getItem(KEY) === '1';
export const setOnboarded = () => localStorage.setItem(KEY, '1');
