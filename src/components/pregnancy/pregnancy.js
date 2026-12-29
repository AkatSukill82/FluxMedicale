import { addDays, differenceInCalendarDays, format } from 'date-fns';
import { parseLocalDate } from '../agenda/agendaUtils.js';

/**
 * Grossesse d'un dossier : des dates, rien d'autre. Le terme prévu est écrit ou confirmé par le médecin ; FluxMed compte
 * les semaines jusqu'à lui et ne dit jamais si une valeur est normale, ni quel examen faire.
 */

/** De la date des dernières règles au terme prévu, en Belgique : 40 semaines. */
export const TERM_DAYS = 280;
/** Une grossesse ne dure pas plus longtemps : au-delà, la fiche a été oubliée. */
const MAX_DAYS = 44 * 7;
export const STATUSES = { EN_COURS: 'En cours', TERMINEE: 'Terminée' };
export const OUTCOMES = { NAISSANCE: 'Naissance', ARRET: 'Grossesse arrêtée' };
export const SOURCES = { regles: "d'après les dernières règles", medecin: 'fixé par le médecin' };
/** Semaines montrées d'avance dans le dossier. */
const SHOWN_WEEKS = [12, 16, 20, 24, 28, 32, 36, 41];

const day = (date) => format(date, 'yyyy-MM-dd');
/** Terme prévu à partir du premier jour des dernières règles ; vide si la date est illisible. */
export const termFrom = (lastPeriod) => { const start = parseLocalDate(lastPeriod); return start ? day(addDays(start, TERM_DAYS)) : ''; };

/** Où en est la grossesse ce jour-là : { days, weeks, rest }, ou null avant son début et bien après le terme. */
export function ageOn(pregnancy, date) {
  const [term, at] = [parseLocalDate(pregnancy?.terme), parseLocalDate(date)];
  if (!term || !at) return null;
  const days = TERM_DAYS - differenceInCalendarDays(term, at);
  return days < 0 || days > MAX_DAYS ? null : { days, weeks: Math.floor(days / 7), rest: days % 7 };
}

/** « 24 semaines + 3 jours ». */
export function ageText({ weeks, rest }) {
  if (weeks < 2) return rest > 1 ? `${weeks} semaine + ${rest} jours` : rest ? `${weeks} semaine + 1 jour` : `${weeks} semaine`;
  return rest > 1 ? `${weeks} semaines + ${rest} jours` : rest ? `${weeks} semaines + 1 jour` : `${weeks} semaines`;
}

/** Date où chaque semaine commence. */
export const weekDates = (pregnancy, weeks = SHOWN_WEEKS) => {
  const term = parseLocalDate(pregnancy?.terme);
  return term ? weeks.map((week) => ({ week, date: day(addDays(term, week * 7 - TERM_DAYS)) })) : [];
};

/** Celle qui couvrait ce jour. Une grossesse terminée ne compte que jusqu'à sa fin. */
export const pregnancyOn = (pregnancies, date) => pregnancies.find((one) => ageOn(one, date) && (one.statut !== 'TERMINEE' || (one.fin && date <= one.fin)));

const outOfRange = (value, from, to) => value < day(from) || value > day(to);

/**
 * Ce qui empêche d'enregistrer, ou une chaîne vide.
 *
 * @param {object} values  ce qui est écrit dans le formulaire
 * @param {object[]} others  les autres grossesses du dossier
 */
export function problemOf(values, others, today) {
  const now = parseLocalDate(today);
  if (values.dernieres_regles && (!parseLocalDate(values.dernieres_regles) || values.dernieres_regles > today)) return 'Les dernières règles ne peuvent pas être dans le futur.';
  if (!parseLocalDate(values.terme)) return 'Écrivez la date des dernières règles, ou le terme prévu.';
  if (values.statut === 'EN_COURS') {
    if (others.some((one) => one.statut === 'EN_COURS')) return 'Une grossesse est déjà en cours dans ce dossier.';
    if (outOfRange(values.terme, addDays(now, TERM_DAYS - MAX_DAYS), addDays(now, TERM_DAYS))) return "Ce terme ne va pas avec une grossesse en cours aujourd'hui. Vérifiez les dates.";
  } else {
    const end = parseLocalDate(values.fin);
    if (!end || values.fin > today) return 'Écrivez la date de fin, au plus tard aujourd\'hui.';
    if (!ageOn(values, values.fin)) return 'La date de fin ne va pas avec le terme prévu.';
    if (!OUTCOMES[values.issue]) return 'Choisissez comment la grossesse s\'est terminée.';
  }
  for (const field of ['gestite', 'parite']) if (values[field] !== '' && !/^\d{1,2}$/.test(String(values[field] ?? ''))) return 'Écrivez un nombre entier.';
  if (values.gestite !== '' && Number(values.gestite) < 1) return 'La grossesse en cours compte dans le nombre de grossesses.';
  return '';
}
