import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, startOfDay, subDays } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { openPanel } from '@/lib/panels';
import { isMember } from '@/lib/practice';
import { plainError } from '@/lib/plainError';
import { createPageUrl } from '@/utils';
import { PERMISSIONS, usePermissions } from '../auth/RBACGuard';
import { isInsuranceError } from '../facturation/invoiceUtils';
import { taskOwner, taskText, useMedicationTasks } from '../prescriptions/useMedicationRequests';
import { awaitsConfirmation, awaitsReading } from '../nursing/acts';
import { useSyncManager } from '../offline/useSyncManager';
import { callSecretariat, isSecretariat } from '../secretariat/secretariat';
import { useServiceStatus } from './useServiceStatus';

/** Un rappel raté il y a longtemps ne sert plus au patient. */
const REMINDER_DAYS = 14;
const MAX_DRAFTS = 5;
const MAX_REQUESTS = 5;

const count = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const patientName = (patient) => [patient?.name?.[0]?.given?.[0], patient?.name?.[0]?.family].filter(Boolean).join(' ') || 'un patient';

const countRefused = async (user) => (isSecretariat(user) ? (await callSecretariat('refused_count')).count
  : (await base44.entities.Invoice.filter({ status: { $in: ['ERROR', 'REJECTED', 'PARTIAL'] } }, '-invoice_date', 200)).filter(isInsuranceError).length);
const loadReminders = () => base44.entities.PatientReminder.filter(
  { statut: 'echec', date_rappel: { $gte: subDays(new Date(), REMINDER_DAYS).toISOString() } }, '-date_rappel', 100,
);
async function loadDrafts(email) {
  const all = await base44.entities.Consultation.filter({ statut: 'Brouillon', medecin_email: email }, '-date_consultation', 100);
  // Celles du jour sont peut-être encore en cours, sauf si le secrétariat vient de les préparer.
  const today = startOfDay(new Date());
  // Préparée pour un rendez-vous, elle attend le patient : elle ne reste en plan qu'une fois le jour passé.
  const drafts = all.filter((draft) => (draft.encode_par && !draft.rendez_vous_id) || new Date(draft.date_consultation) < today);
  const ids = [...new Set(drafts.slice(0, MAX_DRAFTS).map((draft) => draft.patient_id))];
  const patients = ids.length ? await base44.entities.Patient.filter({ id: { $in: ids } }) : [];
  return drafts.map((draft) => ({ ...draft, patient: patients.find(({ id }) => id === draft.patient_id) }));
}

/** Ce que l'infirmière attend de ce médecin : confirmer un soin demandé de vive voix, lire un soin qu'elle lui signale. */
async function loadNursing(user) {
  const [orders, cares] = await Promise.all([
    base44.entities.NursingOrder.filter({ medecin_id: user.id, forme: 'orale', statut: { $ne: 'arretee' } }, '-created_date', 200),
    base44.entities.NursingCare.filter({ medecin_id: user.id, a_voir: true }, '-fait_le', 200),
  ]);
  const byId = new Map();
  const note = (kind) => ({ patient_id: id }) => { const known = byId.get(id) || { patientId: id, confirm: 0, read: 0 }; known[kind] += 1; byId.set(id, known); };
  orders.filter((order) => awaitsConfirmation(order, user.id)).forEach(note('confirm'));
  cares.filter((care) => awaitsReading(care, user.id)).forEach(note('read'));
  const waiting = [...byId.values()].slice(0, MAX_REQUESTS);
  const patients = waiting.length ? await base44.entities.Patient.filter({ id: { $in: waiting.map(({ patientId }) => patientId) } }) : [];
  return waiting.map((each) => ({ ...each, patient: patients.find(({ id }) => id === each.patientId) }));
}

/** Une ligne par patient : ses demandes de médicaments se règlent ensemble, dans son dossier. */
function byPatient(tasks) {
  const groups = new Map();
  tasks.forEach((task) => groups.set(task.record.patient_id, [...(groups.get(task.record.patient_id) || []), task]));
  return [...groups].map(([patientId, list]) => ({ patientId, list }));
}

/**
 * Ce qui a échoué ou n'est pas terminé, et l'unique geste qui le règle. Chacun ne voit que ce
 * que ses droits lui montrent.
 *
 * @returns {{ items: { id: string, title: string, detail: string, action: string, to?: string, onAction?: () => void, disabled?: boolean }[], isPartial: boolean }}
 *   `isPartial` : une partie n'a pas pu être lue
 */
export function useToFix() {
  const { user } = useAuth();
  const { hasPermission } = usePermissions(user);
  const queryClient = useQueryClient();
  const { blockedCount } = useSyncManager();
  const { data: status } = useServiceStatus();
  const { features, config } = useCabinetFeatures();
  const isOutside = user?.role === 'admin' && !isMember(user);
  const sees = {
    invoices: hasPermission(PERMISSIONS.VIEW_INVOICES),
    calendar: hasPermission(PERMISSIONS.VIEW_CALENDAR),
    consultations: hasPermission(PERMISSIONS.CREATE_CONSULTATIONS),
  };

  const sent = useMedicationTasks({ isEnabled: hasPermission(PERMISSIONS.CREATE_PRESCRIPTIONS) });
  const requests = byPatient(sent.tasks.filter((task) => [user?.email, ''].includes(taskOwner(task))));
  const requestIds = requests.slice(0, MAX_REQUESTS).map(({ patientId }) => patientId);
  const { data: requesters = [] } = useQuery({
    queryKey: ['toFix', 'patients', requestIds.join()], enabled: requestIds.length > 0,
    queryFn: () => base44.entities.Patient.filter({ id: { $in: requestIds } }),
  });

  const { data } = useQuery({
    queryKey: ['toFix', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const results = await Promise.allSettled([
        sees.invoices ? countRefused(user) : 0,
        sees.calendar ? loadReminders() : [],
        sees.consultations ? loadDrafts(user.email) : [],
        // Un médecin seul sur l'app n'a pas de cabinet à choisir.
        isOutside ? base44.entities.User.list('email', 2) : [],
        sees.consultations && isMember(user) ? loadNursing(user) : [],
      ]);
      const [refusedCount = 0, reminders = [], drafts = [], accounts = [], nursing = []] = results.map(({ value }) => value);
      return { refusedCount, reminders, drafts, accounts, nursing, isPartial: results.some((result) => result.status === 'rejected') };
    },
  });

  const restart = useMutation({
    mutationFn: () => base44.functions.invoke('notificationScheduler', {}),
    onSuccess: () => toast.success('Les rappels sont repassés', { description: 'S\'ils s\'arrêtent encore, vérifiez l\'automatisation dans Base44.' }),
    onError: (error) => toast.error('Les rappels ne sont pas repassés', { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['serviceStatus'] }),
  });

  const { refusedCount = 0, reminders = [], drafts = [], accounts = [], nursing = [], isPartial = false } = data || {};
  const items = [
    isOutside && accounts.length > 1 && {
      id: 'practice',
      title: 'Vous n\'êtes dans aucun cabinet',
      detail: 'Vous voyez seulement les dossiers que vous avez créés. Ceux d\'un cabinet ne s\'ouvrent qu\'aux personnes qui y travaillent.',
      action: 'Choisir', to: createPageUrl('Utilisateurs?onglet=cabinets'),
    },
    user?.role === 'admin' && status?.reminders?.isLate && {
      id: 'automation',
      title: 'Les rappels automatiques sont arrêtés',
      detail: features.appointment_reminder_enabled
        ? 'Ordonnances à renouveler, labos non lus et vaccins ne sont plus signalés. Les patients ne reçoivent plus leur rappel.'
        : 'Ordonnances à renouveler, labos non lus et vaccins ne sont plus signalés.',
      action: 'Relancer', onAction: () => restart.mutate(), disabled: restart.isPending,
    },
    user?.role === 'admin' && features.appointment_reminder_enabled && config?.appointment_reminder_blocked_at && {
      id: 'patient-emails',
      title: 'Les rappels de rendez-vous ne partent pas',
      detail: 'Base44 n\'accepte pas les e-mails aux patients. Il faut une formule payante, un nom de domaine relié et des crédits restants.',
      action: 'Voir', to: createPageUrl('Utilisateurs?onglet=services'),
    },
    blockedCount > 0 && {
      id: 'offline',
      title: count(blockedCount, 'saisie faite sans connexion n\'est pas partie', 'saisies faites sans connexion ne sont pas parties'),
      detail: 'Gardé sur cet appareil. Il faut choisir quoi en faire.',
      action: 'Régler', onAction: () => openPanel('domicile'),
    },
    ...requests.slice(0, MAX_REQUESTS).map(({ patientId, list }) => ({
      id: `requests-${patientId}`,
      title: `Médicaments de ${patientName(requesters.find(({ id }) => id === patientId))}`,
      detail: list.length > 1 ? `${taskText(list[0])}. Et ${list.length - 1} de plus.` : taskText(list[0]),
      action: 'Ouvrir', to: createPageUrl(`Patients?patient=${patientId}&tab=ordonnances`),
    })),
    requests.length > MAX_REQUESTS && {
      id: 'more-requests',
      title: count(requests.length - MAX_REQUESTS, 'autre patient attend une décision pour ses médicaments', 'autres patients attendent une décision pour leurs médicaments'),
      detail: 'Ils apparaîtront ici après les premiers.',
    },
    ...nursing.map(({ patientId, patient, confirm, read }) => ({
      id: `nursing-${patientId}`,
      title: `Soins infirmiers de ${patientName(patient)}`,
      detail: confirm > 0 ? 'Un soin demandé de vive voix est à confirmer.' : count(read, 'soin est à lire', 'soins sont à lire'),
      action: 'Ouvrir', to: createPageUrl(`Patients?patient=${patientId}&tab=soins`),
    })),
    refusedCount > 0 && {
      id: 'refused',
      title: count(refusedCount, 'attestation refusée par la mutuelle', 'attestations refusées par la mutuelle'),
      detail: 'La raison et la correction sont expliquées.',
      action: 'Voir', to: createPageUrl('Facturation?vue=refused'),
    },
    reminders.length > 0 && {
      id: 'reminders',
      title: count(reminders.length, 'rappel n\'est pas arrivé au patient', 'rappels ne sont pas arrivés aux patients'),
      detail: 'Vous pouvez le renvoyer ou téléphoner.',
      action: 'Voir', to: createPageUrl('Agenda?vue=rappels'),
    },
    ...drafts.slice(0, MAX_DRAFTS).map((draft) => ({
      id: draft.id,
      title: draft.encode_par ? `Consultation de ${patientName(draft.patient)} à terminer` : `Consultation de ${patientName(draft.patient)} pas terminée`,
      detail: draft.encode_par
        ? `Préparée par ${draft.encode_par}. À relire et à enregistrer.`
        : `Commencée le ${format(new Date(draft.date_consultation), 'd MMMM', { locale: dateLocale })}. Votre texte est gardé.`,
      action: draft.encode_par ? 'Relire' : 'Reprendre', to: createPageUrl(`Patients?patient=${draft.patient_id}&action=consultation&reprise=${draft.id}`),
    })),
    drafts.length > MAX_DRAFTS && {
      id: 'more-drafts',
      title: count(drafts.length - MAX_DRAFTS, 'autre consultation pas terminée', 'autres consultations pas terminées'),
      detail: 'Elles apparaîtront ici après les premières.',
    },
  ].filter(Boolean);
  return { items, isPartial: isPartial || sent.isError };
}
