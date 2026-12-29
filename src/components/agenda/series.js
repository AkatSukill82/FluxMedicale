import { addDays, format, startOfWeek } from 'date-fns';
import { parseLocalDate, trouverConflits } from './agendaUtils.js';

/** Au-delà, on prépare une seconde série : personne ne relit cent dates. */
export const MAX_SERIE = 60;
/** On ne cherche pas plus loin que deux ans. */
const MAX_SEMAINES = 104;

const cle = (jour) => format(jour, 'yyyy-MM-dd');

/** Dimanche de Pâques (calcul de Meeus). */
function paques(annee) {
  const a = annee % 19;
  const [b, c] = [Math.floor(annee / 100), annee % 100];
  const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3);
  const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const reste = h + l - 7 * m + 114;
  return new Date(annee, Math.floor(reste / 31) - 1, (reste % 31) + 1);
}

/** Les dix jours fériés légaux en Belgique. Un remplacement choisi par le cabinet n'est pas connu. */
export function estFerie(date) {
  const annee = Number(date.slice(0, 4));
  if (['01-01', '05-01', '07-21', '08-15', '11-01', '11-11', '12-25'].includes(date.slice(5))) return true;
  const dimanche = paques(annee);
  return [1, 39, 50].some((ecart) => cle(addDays(dimanche, ecart)) === date);
}

/** Ce qui empêche ce rendez-vous à cette date, en un mot ; vide si la plage est libre. */
export function empechement(rdv, date, rendezVous, slots) {
  if (estFerie(date)) return 'férié';
  const conflits = trouverConflits({ ...rdv, date }, rendezVous, slots);
  if (conflits.rendezVous.length > 0) return 'déjà pris';
  if (conflits.lieux.length > 0) return 'salle prise';
  return conflits.blocages.length > 0 ? 'absence' : '';
}

/**
 * Dates d'une série. Un jour férié ou déjà pris est sauté et la série se prolonge d'autant ; la personne peut
 * remettre une date sautée, ou en retirer une.
 *
 * @param {string} debut  premier jour (yyyy-MM-dd)
 * @param {number[]} jours  jours de la semaine, 1 = lundi … 7 = dimanche
 * @param {number} toutes  une semaine sur combien
 * @param {(date: string) => string} raison  ce qui empêche cette date, ou une chaîne vide
 * @param {Record<string, boolean>} choix  dates remises (true) ou retirées (false) par la personne
 * @returns {{ date: string, raison: string, gardee: boolean }[]}
 */
export function datesDeSerie({ debut, jours, toutes = 1, nombre, raison = () => '', choix = {} }) {
  const premier = parseLocalDate(debut);
  if (!premier || !jours.length || !(nombre > 0)) return [];
  const lundi = startOfWeek(premier, { weekStartsOn: 1 });
  const ordre = [...jours].sort((a, b) => a - b);
  const dates = [];
  let gardees = 0;
  for (let semaine = 0; semaine < MAX_SEMAINES; semaine += toutes) {
    for (const jour of ordre) {
      if (gardees >= Math.min(nombre, MAX_SERIE)) return dates;
      const date = addDays(lundi, semaine * 7 + jour - 1);
      if (date < premier) continue;
      const empeche = raison(cle(date));
      const gardee = choix[cle(date)] ?? !empeche;
      dates.push({ date: cle(date), raison: empeche, gardee });
      if (gardee) gardees += 1;
    }
  }
  return dates;
}

/** Une fiche par date. Le rang et le total se lisent ensuite sur chaque rendez-vous. */
export const rendezVousDeSerie = (rdv, dates, serie_id) => dates.map((date, index) => ({
  ...rdv, date, serie_id, serie_rang: index + 1, serie_total: dates.length,
}));

/** Ceux de la même série qui restent à venir, à partir de celui-ci. */
export const suivantsDeSerie = (rdv, serie) => serie
  .filter(({ date, statut }) => date >= rdv.date && ['Planifié', 'Confirmé'].includes(statut || 'Planifié'))
  .sort((a, b) => a.date.localeCompare(b.date));
