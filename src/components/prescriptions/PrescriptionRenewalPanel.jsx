import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { AlertTriangle, Ellipsis, Loader2, RefreshCw } from 'lucide-react';
import { format, differenceInCalendarDays, addMonths } from 'date-fns';
import { toast } from 'sonner';
import PrescriptionPDFGenerator from './PrescriptionPDFGenerator';
import RealTimeInteractionAlert from './RealTimeInteractionAlert';
import { confirmPrescriptionSafety, invalidatePrescriptionQueries, usePatientSafetyData } from './usePatientSafetyData';
import { checkPrescriptionSafety, excludeSameDrugs, formatDate, toDate } from './drugSafety';
import { NOT_SENT_MESSAGE, savePrescription } from './prescriptionService';

const FREQUENCIES = {
  monthly: { label: 'Mensuel', months: 1 },
  bimonthly: { label: 'Bimestriel', months: 2 },
  quarterly: { label: 'Trimestriel', months: 3 },
  biannual: { label: 'Semestriel', months: 6 },
  annual: { label: 'Annuel', months: 12 }
};

const daysUntilRenewal = (prescription) => {
  const date = toDate(prescription.next_renewal_date);
  return date ? differenceInCalendarDays(date, new Date()) : null;
};

const STATUS_LABELS = { COMPLETED: 'Terminée', DISCONTINUED: 'Arrêtée', ON_HOLD: 'Suspendue' };
const RECENT = 8;

/** Une ordonnance : ce qui est prescrit, quand, et de quoi la renouveler ou l'imprimer. */
function PrescriptionRow({ prescription, patient, due, onRenew, isRenewing, isBusy }) {
  const [isOpen, setIsOpen] = useState(false);
  const isCancelled = prescription.statut_recip_e === 'Annulé';
  const state = isCancelled ? 'Annulée' : STATUS_LABELS[prescription.tracking_status];
  return (
    <li className="rounded-2xl border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <div className="min-w-0 flex-1 basis-60">
          {(prescription.medicaments || []).map((med, index) => (
            <p key={index} className="break-words">
              <span className="font-semibold">{med.nom_produit || 'Médicament sans nom'}</span>
              {med.posologie && <span className="text-muted-foreground">, {med.posologie}</span>}
            </p>
          ))}
          <p className="text-sm text-muted-foreground">
            {[`Du ${formatDate(prescription.date_prescription, 'dd/MM/yyyy', 'date inconnue')}`, prescription.chronic_condition,
              state && state.toLowerCase(), !due && onRenew && prescription.next_renewal_date && `à renouveler le ${formatDate(prescription.next_renewal_date)}`,
            ].filter(Boolean).join(', ')}
          </p>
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
            <Ellipsis />
          </Button>
        )}
      </div>
      {isOpen && <div className="border-t px-4 py-3"><PrescriptionPDFGenerator prescription={prescription} patient={patient} /></div>}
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
      const months = FREQUENCIES[prescription.recurring_frequency]?.months || 1;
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

  const handleRenew = async (prescription) => {
    if (renewMutation.isPending) return;
    // Vérifier si max renewals atteint
    if (prescription.max_renewals && (prescription.renewal_count || 0) >= prescription.max_renewals) {
      toast.error('Nombre maximum de renouvellements atteint');
      return;
    }
    const endDate = toDate(prescription.recurring_end_date);
    if (endDate && differenceInCalendarDays(endDate, new Date()) < 0) {
      toast.error('La période de renouvellement est terminée', {
        description: 'Réévaluez le traitement et créez une nouvelle ordonnance.'
      });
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

  if (isLoading) return <div className="flex justify-center p-6"><Loader2 className="animate-spin" /></div>;

  // En erreur, ou en pause sans connexion : dans les deux cas, rien n'a été lu.
  if (isPending) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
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
      isRenewing={renewingId === prescription.id}
      isBusy={renewMutation.isPending}
    />
  );

  return (
    <div className="space-y-5">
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
        <section className="space-y-2.5">
          <h2 className="text-lg font-semibold">À renouveler</h2>
          <ul className="space-y-2.5">{needsRenewal.map((p) => row(p, getDue(p)))}</ul>
        </section>
      )}

      <section className="space-y-2.5">
        <h2 className="text-lg font-semibold">{needsRenewal.length > 0 ? 'Autres ordonnances' : 'Ordonnances'}</h2>
        {others.length === 0
          ? <p className="text-muted-foreground">{prescriptions.length === 0 ? 'Aucune ordonnance pour ce patient.' : 'Aucune autre ordonnance.'}</p>
          : <ul className="space-y-2.5">{visible.map((p) => row(p))}</ul>}
        {visible.length < others.length && (
          <Button variant="outline" onClick={() => setShowAll(true)}>Voir les {others.length} ordonnances</Button>
        )}
      </section>
    </div>
  );
}
