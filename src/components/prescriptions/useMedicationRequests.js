import { useQuery } from '@tanstack/react-query';
import { differenceInCalendarDays } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { toDate } from './drugSafety';

export const renewalsQuery = {
  queryKey: ['renewal-requests'],
  queryFn: () => base44.entities.PrescriptionRenewalRequest.list('-requested_at'),
};

export const chapterIVQuery = {
  queryKey: ['allChapter4Requests'],
  // Toutes les demandes : les statistiques ne doivent pas dépendre du filtre affiché
  queryFn: () => base44.entities.ChapterIVRequest.list('-created_date', 1000),
};

export const remindersQuery = {
  queryKey: ['allPrescriptionReminders'],
  // Actifs et traités chargés à part : au-delà de la limite, un tri commun
  // par date décroissante ferait disparaître les rappels en retard.
  queryFn: async () => {
    const [active, completed] = await Promise.all([
      base44.entities.PrescriptionReminder.filter({ status: 'active' }, 'reminder_date', 200),
      base44.entities.PrescriptionReminder.filter({ status: 'completed' }, '-reminder_date', 20),
    ]);
    return [...active, ...completed];
  },
};

export const isRenewalPending = (r) => ['PENDING', 'AI_REVIEWED', 'PHYSICIAN_REVIEW'].includes(r.status);
// Approuvées sans ordonnance : le médecin a fermé la fenêtre ou la création a échoué
export const isMissingPrescription = (r) => r.status === 'APPROVED' && !r.final_prescription_id;

/** Jours restants avant la fin d'un accord Chapitre IV, ou null s'il n'y en a pas. */
export const getAgreementDaysLeft = (request) => {
  const end = request.status === 'APPROVED' ? toDate(request.approval_end_date) : null;
  return end ? differenceInCalendarDays(end, new Date()) : null;
};
export const agreementExpiresWithin = (request, days) => {
  const daysLeft = getAgreementDaysLeft(request);
  return daysLeft !== null && daysLeft >= 0 && daysLeft <= days;
};

/** Jours avant un rappel : négatif s'il est en retard, null si la date manque. */
export const daysUntilReminder = (reminder) => {
  const date = toDate(reminder.reminder_date);
  return date ? differenceInCalendarDays(date, new Date()) : null;
};

const PRIORITY_ORDER = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };

/**
 * Ce qui attend une décision du cabinet, dans l'ordre où le traiter.
 *
 * @returns {{ tasks: { kind: 'missing' | 'renewal' | 'chapterIV' | 'expiring' | 'reminder', record: object }[] }}
 */
export function useMedicationTasks() {
  const queries = [useQuery(renewalsQuery), useQuery(chapterIVQuery), useQuery(remindersQuery)];
  const [renewals, chapterIV, reminders] = queries.map((q) => q.data || []);
  const as = (kind) => (record) => ({ kind, record });

  // Les plus urgentes d'abord, puis la plus ancienne
  const pending = renewals.filter(isRenewalPending).sort((x, y) =>
    (PRIORITY_ORDER[x.priority] ?? 2) - (PRIORITY_ORDER[y.priority] ?? 2)
    || String(x.requested_at || '').localeCompare(String(y.requested_at || '')));

  return {
    tasks: [
      ...renewals.filter(isMissingPrescription).map(as('missing')),
      ...pending.map(as('renewal')),
      ...reminders.filter((r) => r.status === 'active' && (daysUntilReminder(r) ?? 0) <= 0).map(as('reminder')),
      ...chapterIV.filter((r) => r.status === 'DRAFT' || r.status === 'PENDING').map(as('chapterIV')),
      ...chapterIV.filter((r) => agreementExpiresWithin(r, 30)).map(as('expiring')),
    ],
    isLoading: queries.some((q) => q.isLoading),
    isError: queries.some((q) => q.isError),
    refetch: () => queries.forEach((q) => q.refetch()),
  };
}
