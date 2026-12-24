import { addDays, format } from 'date-fns';
import { atTime, dateLocale } from '../../i18n/dateLocale.js';
import { isReminded, reminderRefusal, slotOf } from '../../lib/patientEmailText.js';

const LAST_HOUR = 19;

/**
 * Où en est le rappel de ce rendez-vous, en une ou deux phrases ; vide s'il n'y a rien à dire.
 * Mêmes règles que le serveur, qui décide : base44/shared/appointmentReminders.ts.
 *
 * @param {object} rdv
 * @param {object} [patient]  sa fiche, si elle est lisible
 * @param {{ isEnabled: boolean, isBlocked?: boolean, now?: Date }} service
 *   `isBlocked` : Base44 a refusé le dernier envoi
 * @returns {string[]}
 */
export function reminderStatus(rdv, patient, { isEnabled, isBlocked = false, now = new Date() }) {
  if (isReminded(rdv)) return [rdv.rappel_envoye_le ? `Rappel envoyé le ${format(new Date(rdv.rappel_envoye_le), atTime('d MMMM'), { locale: dateLocale })}.` : 'Rappel envoyé.'];
  const isComing = rdv.date > format(now, 'yyyy-MM-dd') && ['Planifié', 'Confirmé'].includes(rdv.statut);
  if (!isComing || !rdv.patient_id) return [];
  if (rdv.rappel_pour && rdv.rappel_pour === slotOf(rdv)) return ['Rappel pas confirmé.', 'Le patient ne l\'a peut-être pas reçu.'];
  // Le cabinet n'emploie pas ce service : le redire à chaque rendez-vous n'aide personne.
  if (!isEnabled) return [];
  if (!patient) return [];
  const refusal = reminderRefusal(patient);
  if (refusal) return ['Pas de rappel par e-mail.', refusal];
  const isTomorrow = rdv.date === format(addDays(now, 1), 'yyyy-MM-dd');
  if (isTomorrow && now.getHours() >= LAST_HOUR) return ['Pas de rappel par e-mail.', 'Il part la veille, avant 19 h.'];
  if (isBlocked) return ['Pas de rappel pour l\'instant.', 'Base44 refuse les e-mails, l\'administrateur est prévenu.'];
  return [isTomorrow ? 'Rappel par e-mail prévu aujourd\'hui.' : 'Rappel par e-mail prévu la veille.'];
}
