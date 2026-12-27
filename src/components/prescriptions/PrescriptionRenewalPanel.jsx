import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { LookIcon } from '../patients/record/look';
import { AlertTriangle, Ellipsis, Loader2, Printer, RefreshCw } from 'lucide-react';
import { format, differenceInCalendarDays, addMonths } from 'date-fns';
import { toast } from 'sonner';
import CreateReminderModal from './CreateReminderModal';
import PrescriptionPDFGenerator from './PrescriptionPDFGenerator';
import RealTimeInteractionAlert from './RealTimeInteractionAlert';
import { confirmPrescriptionSafety, invalidatePrescriptionQueries, usePatientSafetyData } from './usePatientSafetyData';
import { checkPrescriptionSafety, excludeSameDrugs, formatDate, toDate } from './drugSafety';
import { NOT_SENT_MESSAGE, savePrescription } from './prescriptionService';
import { RENEWAL_MONTHS, renewalRefusal } from './renewals';

const daysUntilRenewal = (prescription) => {
  const date = toDate(prescription.next_renewal_date);
  return date ? differenceInCalendarDays(date, new Date()) : null;
};

const STATUS_LABELS = { COMPLETED: 'Terminée', DISCONTINUED: 'Arrêtée', ON_HOLD: 'Suspendue' };
const isStopped = (status) => status === 'COMPLETED' || status === 'DISCONTINUED';
const RECENT = 8;

/** Une ordonnance : ce qui est prescrit, quand, et de quoi la renouveler ou l'imprimer. */
function PrescriptionRow({ prescription, patient, due, onRenew, onStatus, onRemind, isRenewing, isBusy }) {
  const [isOpen, setIsOpen] = useState(false);
  const isCancelled = prescription.statut_recip_e === 'Annulé';
  const state = isCancelled ? 'Annulée' : STATUS_LABELS[prescription.tracking_status];
  const notes = [prescription.chronic_condition, state, !due && onRenew && prescription.next_renewal_date && `à renouveler le ${formatDate(prescription.next_renewal_date)}`].filter(Boolean);
  return (
    <li className={cn('rounded-xl bg-card p-3.5', isCancelled && 'opacity-70')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <LookIcon look="ordonnance" />
        <div className="min-w-0 flex-1 basis-40">
          <p className="tabular font-semibold leading-snug">{formatDate(prescription.date_prescription, 'd MMMM yyyy', 'Date inconnue')}</p>
          {notes.length > 0 && <p className="text-sm text-muted-foreground">{notes.map((note, i) => <React.Fragment key={note}>{i > 0 && ', '}<span>{note}</span></React.Fragment>)}</p>}
        </div>
        {due && <Badge className={due.color}>{due.label}</Badge>}
        {onRenew && (
          <Button size="sm" variant={due ? 'default' : 'outline'} onClick={onRenew} disabled={isBusy}>
            {isRenewing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Renouveler
          </Button>
        )}
        {!isCancelled && (
          <Button
            size="icon" variant="ghost" aria-expanded={isOpen} aria-label="Imprimer, télécharger ou prévenir le patient"
            onClick={() => setIsOpen(!isOpen)}
          >
            <Printer />
          </Button>
        )}
        {!isCancelled && onStatus && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Autres actions sur cette ordonnance"><Ellipsis /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onRemind}>Créer un rappel</DropdownMenuItem>
              <DropdownMenuSeparator />
              {(isStopped(prescription.tracking_status) || prescription.tracking_status === 'ON_HOLD') && <DropdownMenuItem onSelect={() => onStatus('ACTIVE')}>Remettre en cours</DropdownMenuItem>}
              {!isStopped(prescription.tracking_status) && <DropdownMenuItem onSelect={() => onStatus('COMPLETED')}>Marquer terminée</DropdownMenuItem>}
              {!isStopped(prescription.tracking_status) && <DropdownMenuItem className="text-red-700" onSelect={() => onStatus('DISCONTINUED')}>Arrêter</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <ul className="mt-2.5 divide-y rounded-lg bg-green-50/70 px-3">
        {(prescription.medicaments || []).map((med, index) => (
          <li key={index} className="flex flex-wrap items-baseline gap-x-3 py-2">
            <span className="min-w-0 flex-1 basis-40"><span translate="no" className="break-words font-semibold">{med.nom_produit || 'Médicament sans nom'}</span>{med.posologie && <span translate="no" className="block break-words text-sm">{med.posologie}</span>}</span>
            {med.duree_traitement && <span translate="no" className="text-sm text-muted-foreground">{med.duree_traitement}</span>}
          </li>
        ))}
      </ul>
      {isOpen && <div className="mt-3 border-t pt-3"><PrescriptionPDFGenerator prescription={prescription} patient={patient} /></div>}
    </li>
  );
}

/**
 * Toutes les ordonnances du patient, celles à renouveler en tête.
 *
 * @param {boolean} canRenew
 */
export default function PrescriptionRenewalPanel({ patient, canRenew }) {
  const queryClient = useQueryClient();
  const [renewingId, setRenewingId] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [reminding, setReminding] = useState(null);

  const { data: prescriptions = [], isLoading, isPending, refetch } = useQuery({
    queryKey: ['patientPrescriptions', patient.id],
    queryFn: () => base44.entities.Prescription.filter(
      { patient_id: patient.id },
      '-date_prescription'
    )
  });

  // Filtrer les prescriptions récurrentes actives
  const recurringPrescriptions = prescriptions.filter(p => 
    p.is_recurring && 
    p.tracking_status === 'ACTIVE' &&
    p.statut_recip_e !== 'Annulé' &&
    !p.archived
  );

  const { allergies, currentMeds, checkSafety, dataUnavailable, isError: isSafetyError, isLoading: isSafetyLoading } =
    usePatientSafetyData(patient);

  // Prescriptions à renouveler dans les 14 jours, ou dont l'échéance est dépassée
  const needsRenewal = recurringPrescriptions
    .filter(p => {
      const days = daysUntilRenewal(p);
      return days !== null && days <= 14;
    })
    .sort((a, b) => daysUntilRenewal(a) - daysUntilRenewal(b));

  const renewMutation = useMutation({
    mutationFn: async (prescription) => {
      const currentUser = await base44.auth.me();
      const months = RENEWAL_MONTHS[prescription.recurring_frequency] || 1;
      const rootId = prescription.parent_prescription_id || prescription.id;
      const renewalCount = (prescription.renewal_count || 0) + 1;

      // Un essai précédent a pu créer la suivante sans clôturer celle-ci : ne pas en créer une deuxième
      const existing = (await base44.entities.Prescription.filter({ parent_prescription_id: rootId }))
        .find(p => (p.renewal_count || 0) === renewalCount && p.statut_recip_e !== 'Annulé');

      // Créer une nouvelle prescription basée sur l'ancienne
      const newPrescription = existing || await savePrescription({
        patient,
        currentUser,
        medicaments: prescription.medicaments || [],
        is_recurring: true,
        recurring_frequency: prescription.recurring_frequency,
        chronic_condition: prescription.chronic_condition,
        parent_prescription_id: rootId,
        renewal_count: renewalCount,
        max_renewals: prescription.max_renewals,
        next_renewal_date: format(addMonths(new Date(), months), 'yyyy-MM-dd'),
        recurring_end_date: prescription.recurring_end_date
      });

      // Clôturer l'ancienne prescription
      await base44.entities.Prescription.update(prescription.id, { tracking_status: 'COMPLETED' });

      return newPrescription;
    },
    onSuccess: () => {
      toast.success('Ordonnance renouvelée', { description: NOT_SENT_MESSAGE });
    },
    onError: (error) => {
      toast.error("Le renouvellement n'a pas abouti", {
        description: plainError(error)
      });
    },
    onSettled: () => {
      invalidatePrescriptionQueries(queryClient);
      setRenewingId(null);
    }
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }) => base44.entities.Prescription.update(id, { tracking_status: status }),
    onSuccess: (_, { status }) => toast.success(status === 'ACTIVE' ? 'Ordonnance remise en cours' : status === 'COMPLETED' ? 'Ordonnance terminée' : 'Ordonnance arrêtée'),
    onError: (error) => toast.error("L'ordonnance n'a pas été modifiée", { description: plainError(error) }),
    onSettled: () => invalidatePrescriptionQueries(queryClient),
  });
  const handleStatus = async ({ id }, status) => {
    if (status === 'DISCONTINUED' && !await ask({
      title: 'Arrêter cette ordonnance ?', text: 'Elle ne sera plus comptée dans le traitement en cours.', confirm: "Arrêter l'ordonnance",
    })) return;
    statusMutation.mutate({ id, status });
  };

  const handleRenew = async (prescription) => {
    if (renewMutation.isPending) return;
    const refusal = renewalRefusal(prescription);
    if (refusal) {
      toast.error(refusal, { description: 'Réévaluez le traitement et créez une nouvelle ordonnance.' });
      return;
    }
    const days = daysUntilRenewal(prescription);
    if (days !== null && days > 14 && !await ask({
      title: 'Renouveler dès maintenant ?',
      text: `Le prochain renouvellement est prévu dans ${days} jours.`,
      confirm: 'Renouveler',
    })) return;
    const safety = checkSafety(prescription.medicaments || [], prescription.id);
    if (!await confirmPrescriptionSafety(safety, { dataUnavailable })) return;
    setRenewingId(prescription.id);
    renewMutation.mutate(prescription);
  };

  const getDue = (prescription) => {
    const days = daysUntilRenewal(prescription);
    if (days < 0) return { label: `En retard de ${-days} jour${days < -1 ? 's' : ''}`, color: 'bg-red-100 text-red-800' };
    if (days === 0) return { label: "Aujourd'hui", color: 'bg-orange-100 text-orange-800' };
    return { label: `Dans ${days} jour${days > 1 ? 's' : ''}`, color: days <= 7 ? 'bg-orange-100 text-orange-800' : 'bg-yellow-100 text-yellow-800' };
  };

  // Collecter tous les médicaments des prescriptions actives pour vérifier les interactions
  const allActiveMedications = recurringPrescriptions.flatMap(p => p.medicaments || []);

  // Rien à signaler : rien à l'écran. Le contrôle est refait à chaque renouvellement.
  const otherMeds = excludeSameDrugs(currentMeds, allActiveMedications);
  const found = checkPrescriptionSafety({ prescribed: allActiveMedications, current: otherMeds, allergies });
  const hasAlert = isSafetyError || found.interactions.length + found.allergyAlerts.length + found.duplicates.length > 0;

  const others = prescriptions.filter((p) => !needsRenewal.includes(p));
  const visible = showAll ? others : others.slice(0, RECENT);

  if (isLoading) return <div className="flex justify-center p-6"><Loader2 className="animate-spin" aria-label="Chargement" /></div>;

  // En erreur, ou en pause sans connexion : dans les deux cas, rien n'a été lu.
  if (isPending) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-card px-4 py-3 text-orange-900">
        <AlertTriangle className="h-5 w-5" />
        <p className="flex-1">Les ordonnances du patient n&apos;ont pas pu être chargées.</p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  const row = (prescription, due) => (
    <PrescriptionRow
      key={prescription.id}
      prescription={prescription}
      patient={patient}
      due={due}
      onRenew={canRenew && recurringPrescriptions.includes(prescription) ? () => handleRenew(prescription) : undefined}
      onStatus={canRenew ? (status) => handleStatus(prescription, status) : undefined}
      onRemind={() => setReminding(prescription)}
      isRenewing={renewingId === prescription.id}
      isBusy={renewMutation.isPending || statusMutation.isPending}
    />
  );

  return (
    <div className="space-y-4">
      {allActiveMedications.length > 0 && hasAlert && (
        <RealTimeInteractionAlert
          prescribedDrugs={allActiveMedications}
          patientCurrentMeds={otherMeds}
          patientAllergies={allergies}
          isLoading={isSafetyLoading}
          isError={isSafetyError}
        />
      )}

      {needsRenewal.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-semibold text-muted-foreground">À renouveler</h2>
          <ul className="space-y-2">{needsRenewal.map((p) => row(p, getDue(p)))}</ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="px-1 text-sm font-semibold text-muted-foreground">{needsRenewal.length > 0 ? 'Autres ordonnances' : 'Ordonnances'}</h2>
        {others.length === 0
          ? <p className="rounded-xl bg-card px-4 py-3 text-muted-foreground">{prescriptions.length === 0 ? 'Aucune ordonnance pour ce patient.' : 'Aucune autre ordonnance.'}</p>
          : <ul className="space-y-2">{visible.map((p) => row(p))}</ul>}
        {visible.length < others.length && (
          <Button variant="outline" onClick={() => setShowAll(true)}>Voir les {others.length} ordonnances</Button>
        )}
      </section>
      {reminding && <CreateReminderModal isOpen prescription={reminding} patient={patient} onClose={() => setReminding(null)} />}
    </div>
  );
}
