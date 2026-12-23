import { useQuery } from '@tanstack/react-query';
import { differenceInCalendarDays } from 'date-fns';
import { Bell, RefreshCw, ShieldCheck } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toDate } from './drugSafety';

/** Les trois sortes de demandes, toujours dans le même ordre et la même couleur. */
export const REQUEST_KINDS = [
  { key: 'renouvellements', label: 'Renouvellements', icon: RefreshCw, tile: 'bg-orange-200 text-orange-950', active: 'hover:bg-orange-200 data-[state=active]:bg-orange-200 data-[state=active]:text-orange-950' },
  { key: 'chapitre4', label: 'Chapitre IV', icon: ShieldCheck, tile: 'bg-blue-200 text-blue-950', active: 'hover:bg-blue-200 data-[state=active]:bg-blue-200 data-[state=active]:text-blue-950' },
  { key: 'rappels', label: 'Rappels', icon: Bell, tile: 'bg-amber-200 text-amber-950', active: 'hover:bg-amber-200 data-[state=active]:bg-amber-200 data-[state=active]:text-amber-950' },
];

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

const plural = (n, singular, pluralForm) => `${n} ${n > 1 ? pluralForm : singular}`;

/** Nombre de demandes qui attendent une action du cabinet, par sorte. */
export function useMedicationRequests() {
  const queries = [useQuery(renewalsQuery), useQuery(chapterIVQuery), useQuery(remindersQuery)];
  const [renewals, chapterIV, reminders] = queries.map((q) => q.data || []);

  const pending = renewals.filter(isRenewalPending);
  const urgent = pending.filter((r) => r.priority === 'URGENT').length;
  const unfinished = renewals.filter(isMissingPrescription).length;
  const toPrepare = chapterIV.filter((r) => r.status === 'DRAFT' || r.status === 'PENDING').length;
  const expiring = chapterIV.filter((r) => agreementExpiresWithin(r, 30)).length;
  const active = reminders.filter((r) => r.status === 'active');
  const due = active.filter((r) => (daysUntilReminder(r) ?? 0) <= 0).length;

  const counts = { renouvellements: pending.length + unfinished, chapitre4: toPrepare + expiring, rappels: due };
  const list = (...parts) => parts.filter(Boolean).join(', ');

  return {
    counts,
    total: counts.renouvellements + counts.chapitre4 + counts.rappels,
    details: {
      renouvellements: list(
        pending.length > 0 && `${pending.length} à décider`,
        urgent > 0 && plural(urgent, 'urgent', 'urgents'),
        unfinished > 0 && `${plural(unfinished, 'ordonnance', 'ordonnances')} à créer`
      ) || 'Aucune demande en attente',
      chapitre4: list(
        toPrepare > 0 && `${toPrepare} à préparer`,
        expiring > 0 && `${expiring} à renouveler`
      ) || 'Rien à préparer',
      rappels: list(
        due > 0 && `${due} à faire`,
        active.length > due && `${active.length - due} à venir`
      ) || 'Aucun rappel',
    },
    isLoading: queries.some((q) => q.isLoading),
    isError: queries.some((q) => q.isError),
    refetch: () => queries.forEach((q) => q.refetch()),
  };
}
