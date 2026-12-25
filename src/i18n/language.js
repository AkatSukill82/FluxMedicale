/**
 * Langue de l'interface sur cet appareil. Elle est fixée au chargement de la page : en
 * changer recharge l'application, rien n'est donc affiché à moitié dans deux langues.
 */
const KEY = 'fluxmed_locale';
export const LANGUAGES = [['fr', 'Français'], ['nl', 'Nederlands'], ['en', 'English']];
const isKnown = (code) => LANGUAGES.some(([known]) => known === code);

function read() {
  try {
    const saved = localStorage.getItem(KEY);
    if (isKnown(saved)) return saved;
    // Première visite : un navigateur réglé en néerlandais ouvre FluxMed en néerlandais.
    return navigator.language?.toLowerCase().startsWith('nl') ? 'nl' : 'fr';
  } catch {
    return 'fr'; // hors navigateur, ou mémoire du navigateur fermée
  }
}

export const LANG = read();
/** Pour les dates et les nombres : jour/mois/année dans les trois langues. */
export const LOCALE = { nl: 'nl-BE', en: 'en-GB' }[LANG] || 'fr-BE';

/** Retient la langue de cet appareil. Renvoie `false` si rien ne change ou si ce n'est pas possible. */
export function saveLanguage(code) {
  if (!isKnown(code) || code === LANG) return false;
  try {
    localStorage.setItem(KEY, code);
    return true;
  } catch {
    return false;
  }
}

export function setLanguage(code) {
  if (saveLanguage(code)) window.location.reload();
}

/** Deux-points entre un nom et une valeur : « Taille : 180 cm », mais « Lengte: 180 cm ». */
export const COLON = LANG === 'fr' ? ' : ' : ': ';
