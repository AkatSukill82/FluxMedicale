import french from './keys.fr.js';
import { LANG } from './language.js';
import { setDictionary, tr } from './translate.js';

/** `keys` : textes à clé des plus anciens écrans. `dictionary` : toutes les autres phrases. */
const LOADED = {
  nl: () => Promise.all([import('./keys.nl.js'), import('./nl.json'), import('sonner')]),
  en: () => Promise.all([import('./keys.en.js'), import('./en.json'), import('sonner')]),
};

let keys = french;
export const keyText = (key) => keys[key] ?? french[key];

/** Un message bref est dessiné par sa propre bibliothèque : ses textes se traduisent à l'envoi. */
function translateToasts(toast) {
  const words = ({ description, action, cancel, ...options } = {}) => ({
    ...options,
    ...(description !== undefined && { description: tr(description) }),
    ...(action && { action: action.label ? { ...action, label: tr(action.label) } : action }),
    ...(cancel && { cancel: cancel.label ? { ...cancel, label: tr(cancel.label) } : cancel }),
  });
  for (const kind of ['success', 'error', 'info', 'warning', 'message', 'loading']) {
    const show = toast[kind];
    toast[kind] = (message, options) => show(tr(message), words(options));
  }
}

/** À attendre avant d'afficher quoi que ce soit. Un dictionnaire qui ne se charge pas laisse le français. */
export async function startLanguage() {
  document.documentElement.lang = LANG;
  if (!LOADED[LANG]) return;
  try {
    const [words, dictionary, { toast }] = await LOADED[LANG]();
    keys = words.default;
    setDictionary(dictionary.default);
    translateToasts(toast);
  } catch (error) {
    console.error('Traduction non chargée :', error);
    document.documentElement.lang = 'fr';
  }
}
