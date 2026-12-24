import { enUS, fr, nl } from 'date-fns/locale';
import { LANG } from './language.js';

/** Noms des jours et des mois, pour date-fns et le calendrier. */
export const dateLocale = { nl, en: enUS }[LANG] || fr;

/** Jour abrégé : « jeu. », « do ». date-fns donne « don » en néerlandais, que personne n'écrit. */
export const SHORT_DAY = LANG === 'nl' ? 'EEEEEE' : 'EEE';

/** « 24/12/2026 à 14:30 » : `atTime('dd/MM/yyyy')` donne le format complet. */
export const atTime = (day) => `${day} '${LANG === 'nl' ? 'om' : 'à'}' HH:mm`;
