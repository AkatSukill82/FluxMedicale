import { differenceInCalendarDays, format } from 'date-fns';
import { dateLocale } from '../../i18n/dateLocale.js';
import { parseLocalDate } from './agendaUtils.js';

const HOUR = 60;

/** « il y a 3 min », « il y a 2 h », « le 24 décembre ». */
function ago(date, now) {
  const minutes = Math.floor((now - date) / 60_000);
  if (minutes < 1) return 'à l\'instant';
  if (minutes < HOUR) return `il y a ${minutes} min`;
  if (minutes < 24 * HOUR) return `il y a ${Math.floor(minutes / HOUR)} h`;
  return `le ${format(date, 'd MMMM', { locale: dateLocale })}`;
}

function since(date, now) {
  const days = differenceInCalendarDays(now, date);
  if (days === 0) return `depuis ${format(date, 'HH:mm')}`;
  return days === 1 ? 'depuis hier' : `depuis le ${format(date, 'd MMMM', { locale: dateLocale })}`;
}

/**
 * Où en est la lecture d'un agenda externe, en une phrase.
 *
 * @returns {{ text: string, isBroken: boolean }}
 */
export function describeReading(link, now = new Date()) {
  if (link.echec) {
    const from = since(new Date(link.echec_depuis), now);
    const text = {
      vide: `Cet agenda est vide ${from}. Ses rendez-vous déjà lus restent ici. Si c'est voulu, retirez-le.`,
      trop_grand: `Cet agenda est trop grand pour être lu ${from}. Ses rendez-vous déjà lus restent ici.`,
    }[link.echec] || `Le lien ne répond plus ${from}. Collez-le à nouveau.`;
    return { text, isBroken: true };
  }
  if (!link.lu_le) return { text: 'Lecture en cours', isBroken: false };
  const until = link.lu_jusqu_au ? ` jusqu'au ${format(parseLocalDate(link.lu_jusqu_au), 'd MMMM', { locale: dateLocale })}` : '';
  return { text: `${link.nombre} rendez-vous${until}, lu ${ago(new Date(link.lu_le), now)}`, isBroken: false };
}
