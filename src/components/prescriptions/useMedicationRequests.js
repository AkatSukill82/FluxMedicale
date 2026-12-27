import { useQuery } from '@tanstack/react-query';
import { differenceInCalendarDays } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { toDate } from './drugSafety';

const LIMIT = 500;
const isRenewalPending = (r) => ['PENDING', 'AI_REVIEWED', 'PHYSICIAN_REVIEW'].includes(r.status);
// Approuvées sans ordonnance : le médecin a fermé la fenêtre ou la création a échoué
export const isMissingPrescription = (r) => r.status === 'APPROVED' && !r.final_prescription_id;

/** Jours restants avant la fin d'un accord Chapitre IV, ou null s'il n'y en a pas. */
export const getAgreementDaysLeft = (request) => {
  const end = request.status === 'APPROVED' ? toDate(request.approval_end_date) : null;
  return end ? differenceInCalendarDays(end, new Date()) : null;
};
const agreementExpiresWithin = (request, days) => {
  const daysLeft = getAgreementDaysLeft(request);
  return daysLeft !== null && daysLeft >= 0 && daysLeft <= days;
};
const isDue = ({ status, reminder_date }) => {
  const date = toDate(reminder_date);
  return status === 'active' && (!date || differenceInCalendarDays(date, new Date()) <= 0);
};

const PRIORITY_ORDER = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
/** Transmise par le secrétariat, avec les mots du patient : l'ordonnance reste entièrement à faire. */
export const isOfficeRequest = (record) => !!record.transmise_par_id;
const drugNames = (record) => (record.medications || []).map((m) => m.nom_produit).filter(Boolean).join(', ') || 'médicament non précisé';

/** Une demande, dite en une phrase. */
export function taskText({ kind, record }) {
  if (isOfficeRequest(record)) return `Demandé au secrétariat : ${drugNames(record)}`;
  if (kind === 'renewal') return `À renouveler : ${drugNames(record)}`;
  if (kind === 'missing') return `Renouvellement accepté, ordonnance à créer : ${drugNames(record)}`;
  if (kind === 'reminder') return `Rappel : ${record.medication_name}${record.notes ? `, ${record.notes}` : ''}`;
  if (kind === 'chapterIV') return `Demande Chapitre IV à terminer : ${record.medication_name}`;
  const daysLeft = getAgreementDaysLeft(record);
  return `Accord Chapitre IV : ${record.medication_name}, expire ${daysLeft === 0 ? "aujourd'hui" : `dans ${daysLeft} j`}`;
}

/**
 * Médecin à qui revient la demande. Vide quand il n'est pas noté : elle reste visible de tous, pour que personne ne croie
 * qu'un autre s'en occupe.
 */
export const taskOwner = ({ kind, record }) => (['chapterIV', 'expiring'].includes(kind) ? record.prescriber_email : record.medecin_email) || '';

/**
 * Ce qui attend une décision, dans l'ordre où le traiter.
 *
 * @param {{ patientId?: string, isEnabled?: boolean }} [options]  `patientId` : celles d'un seul patient
 * @returns {{ tasks: { kind: 'missing' | 'renewal' | 'chapterIV' | 'expiring' | 'reminder', record: object }[], isLoading: boolean, isError: boolean, refetch: () => void }}
 */
export function useMedicationTasks({ patientId, isEnabled = true } = {}) {
  const ofPatient = patientId && { patient_id: patientId };
  const read = (key, entity, query, sort) => ({ queryKey: [key, patientId || 'cabinet'], enabled: isEnabled, queryFn: () => base44.entities[entity].filter({ ...ofPatient, ...query }, sort, LIMIT) });
  const queries = [
    useQuery(read('renewal-requests', 'PrescriptionRenewalRequest', { status: { $in: ['PENDING', 'AI_REVIEWED', 'PHYSICIAN_REVIEW', 'APPROVED'] } }, '-requested_at')),
    useQuery(read('allChapter4Requests', 'ChapterIVRequest', { status: { $in: ['DRAFT', 'PENDING', 'APPROVED'] } }, '-created_date')),
    useQuery(read('allPrescriptionReminders', 'PrescriptionReminder', { status: 'active' }, 'reminder_date')),
  ];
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
      ...reminders.filter(isDue).map(as('reminder')),
      ...chapterIV.filter((r) => r.status !== 'APPROVED').map(as('chapterIV')),
      ...chapterIV.filter((r) => agreementExpiresWithin(r, 30)).map(as('expiring')),
    ],
    isLoading: queries.some((q) => q.isLoading),
    isError: queries.some((q) => q.isError),
    refetch: () => queries.forEach((q) => q.refetch()),
  };
}
