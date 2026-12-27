import { differenceInCalendarDays, parseISO } from 'date-fns';
import { isSpecialist } from '../../data/specialites.js';
import { isMember } from '../../lib/practice.js';
import { BAROMETERS, lastCollection } from './barometers.js';

/** Le rappel s'arrête après un mois : un envoi oublié plus longtemps n'est plus accepté pour cette collecte. */
const REMINDER_DAYS = 30;

/** Baromètres de médecine générale : l'administrateur du cabinet, ou le médecin qui travaille seul. */
export const managesBarometers = (user) => !!user && !isSpecialist(user) && (user.role === 'admin' || (user.role === 'editor' && !isMember(user)));

export const reportFor = (barometer, reports, today) => reports.find((r) => r.barometer === barometer.id && r.collecte === lastCollection(barometer, today));

/** Collecte de moins d'un mois, ni envoyée ni laissée de côté. */
export function isToSend(barometer, reports, today) {
  if (!reports) return false;
  const report = reportFor(barometer, reports, today);
  return !report?.envoye_le && !report?.sans_suite && differenceInCalendarDays(parseISO(today), parseISO(lastCollection(barometer, today))) <= REMINDER_DAYS;
}
export const barometersToSend = (reports, today) => BAROMETERS.filter((barometer) => isToSend(barometer, reports, today));
