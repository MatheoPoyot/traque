import fr from './fr.json';

// Mini-système de traduction. Pour ajouter l'anglais plus tard :
// créer en.json avec les mêmes clés, puis choisir le dictionnaire selon la langue du téléphone.
const dictionary: Record<string, unknown> = fr;

/**
 * Renvoie le texte correspondant à une clé (ex. `t('home.create')`).
 * Les `{variables}` sont remplacées : `t('home.hello', { name: 'Max' })`.
 * Si la clé n'existe pas, on affiche la clé elle-même (pratique pour repérer un oubli).
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  let value: unknown = dictionary;
  for (const part of key.split('.')) {
    value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
  }
  if (typeof value !== 'string') return key;
  return vars ? value.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`)) : value;
}
