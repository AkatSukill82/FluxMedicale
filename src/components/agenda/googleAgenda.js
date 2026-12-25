import { base44 } from '@/api/base44Client';
import { usesGoogleCalendar } from '@/lib/cabinetFeatures';

let queue = Promise.resolve();

/**
 * Prévient Google qu'un rendez-vous est pris, déplacé ou annulé. L'un après l'autre : deux envois du même
 * rendez-vous en même temps créeraient deux événements. Un échec ne gêne jamais l'agenda.
 *
 * @returns {Promise<boolean>}  vrai si Google a été prévenu
 */
export function tellGoogle(appointmentId) {
  queue = queue.then(async () => {
    if (!await usesGoogleCalendar()) return false;
    await base44.functions.invoke('googleCalendarSync', { action: 'sync_appointment', data: { appointment_id: appointmentId } });
    return true;
  }).catch((error) => {
    console.warn('Google Agenda non prévenu :', error?.message);
    return false;
  });
  return queue;
}
