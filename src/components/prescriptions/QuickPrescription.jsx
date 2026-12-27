import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Ellipsis, Loader2, Pill, Settings } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { plainError } from '@/lib/plainError';
import ChapterIVRequestForm from '../chapterIV/ChapterIVRequestForm';
import { prescriptionMedications } from '../consultation/consultationPayload';
import { newAttempt } from '../consultation/keepRecord';
import { addDrugs } from '../medications/medicationList';
import MedicationEditor from '../medications/MedicationEditor';
import AllergyPill from '../patients/AllergyPill';
import { LookIcon } from '../patients/record/look';
import TrajectoryMentions from '../trajectories/TrajectoryMentions';
import { describeAllergies } from './drugSafety';
import PrescriptionPDFGenerator from './PrescriptionPDFGenerator';
import { followRenewals, getPatientFullName, NOT_SENT_MESSAGE, savePrescription } from './prescriptionService';
import PrescriptionTemplateSettings from './PrescriptionTemplateSettings';
import RecurringPrescriptionForm from './RecurringPrescriptionForm';
import { confirmPrescriptionSafety, invalidatePrescriptionQueries, usePrescriptionSafety } from './usePatientSafetyData';

const RECURRING_FIELDS = ['is_recurring', 'recurring_frequency', 'max_renewals', 'chronic_condition', 'next_renewal_date', 'recurring_end_date'];

/** Ordonnance faite : il reste à l'imprimer. */
function Created({ prescription, patient, onClose, closeLabel }) {
  return (
    <>
      <p className="flex items-center gap-3 rounded-2xl bg-green-50 p-4 text-lg font-semibold text-green-900">
        <CheckCircle className="h-6 w-6 shrink-0" aria-hidden="true" /> Ordonnance enregistrée
      </p>
      <PrescriptionPDFGenerator prescription={prescription} patient={patient} />
      <p className="rounded-2xl bg-orange-50 p-4 text-sm text-orange-900">
        {prescription.recip_e_rid ? `RID Recip-e : ${prescription.recip_e_rid}` : NOT_SENT_MESSAGE}
      </p>
      <Button variant="outline" size="lg" onClick={onClose}>{closeLabel}</Button>
    </>
  );
}

/**
 * Ordonnance sans consultation : la même saisie que dans la consultation, allergies en vue.
 *
 * @param {boolean} [isInPage]  dans l'onglet Médicaments du patient ; sinon dans une fenêtre
 * @param {(isDirty: boolean) => void} [onDirtyChange]  des médicaments sont choisis et pas encore enregistrés
 * @param {object[]} [initialMedications]  déjà dans l'ordonnance à l'ouverture, à relire (renouvellement)
 * @param {(prescription: object) => void} [onCreated]
 */
export default function QuickPrescription({ patient, onClose, initialMedications = [], onCreated, isInPage = false, onDirtyChange }) {
  const queryClient = useQueryClient();
  const [medications, setMedications] = useState(() => addDrugs([], initialMedications));
  const [created, setCreated] = useState(null);
  const [attempt] = useState(newAttempt);
  const [showSettings, setShowSettings] = useState(false);
  const [recurring, setRecurring] = useState({});
  const [mentions, setMentions] = useState([]);
  const [chapterIV, setChapterIV] = useState(null); // médicament dont on fait la demande

  const isDirty = medications.length > 0 && !created;
  const noteDirty = useRef(onDirtyChange);
  noteDirty.current = onDirtyChange;
  useEffect(() => { noteDirty.current?.(isDirty); }, [isDirty]);
  useEffect(() => () => noteDirty.current?.(false), []);

  const safetyData = usePrescriptionSafety(patient, medications);
  // Une ordonnance récurrente renouvelée garde son propre calendrier.
  const canRecur = medications.length > 0 && !medications.some((m) => m.renews);
  const incomplete = medications.find((m) => !m.frequency?.trim() || !m.duration?.trim());

  const prescribe = useMutation({
    mutationFn: async () => {
      const saved = await savePrescription({
        patient,
        currentUser: await base44.auth.me(),
        medicaments: prescriptionMedications(medications),
        attempt,
        ...(mentions.length > 0 && { trajectory_mentions: mentions }),
        ...(canRecur && recurring.is_recurring && {
          ...Object.fromEntries(RECURRING_FIELDS.map((field) => [field, recurring[field]])), renewal_count: 0,
        }),
      });
      await followRenewals(medications);
      return saved;
    },
    onSuccess: (prescription) => {
      invalidatePrescriptionQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: ['patientDocuments', patient.id] });
      setCreated(prescription);
      onCreated?.(prescription);
    },
    onError: (error) => toast.error("L'ordonnance n'a pas été enregistrée", { description: plainError(error) }),
  });

  const handlePrescribe = async () => {
    if (prescribe.isPending || medications.length === 0) return;
    if (incomplete) {
      toast.error(`Indiquez la posologie et la durée de ${incomplete.product_name}`);
      return;
    }
    if (await confirmPrescriptionSafety(safetyData.safety, safetyData)) prescribe.mutate();
  };

  if (showSettings) {
    return (
      <Dialog open onOpenChange={(open) => { if (!open) setShowSettings(false); }}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader className="sr-only"><DialogTitle>Modèle PDF des ordonnances</DialogTitle></DialogHeader>
          <PrescriptionTemplateSettings onClose={() => setShowSettings(false)} />
        </DialogContent>
      </Dialog>
    );
  }

  const saveOnKey = (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && event.currentTarget.contains(event.target) && !created) handlePrescribe();
  };
  const tools = !created && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="ml-auto" aria-label="Autres outils"><Ellipsis /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setShowSettings(true)}><Settings /> Présentation de mes ordonnances</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const body = created ? <Created prescription={created} patient={patient} onClose={onClose} closeLabel={isInPage ? 'Nouvelle ordonnance' : 'Fermer'} /> : (
    <>
      <MedicationEditor
        patient={patient} medications={medications} setMedications={setMedications} safetyData={safetyData} onChapterIV={setChapterIV}
      />
      {medications.length > 0 && <TrajectoryMentions patientId={patient.id} value={mentions} onChange={setMentions} />}
      {canRecur && <RecurringPrescriptionForm value={recurring} onChange={setRecurring} />}
    </>
  );
  const footer = !created && medications.length > 0 && (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t px-4 py-3 sm:px-6">
      {incomplete && <p className="min-w-0 flex-1 basis-52 text-sm text-orange-900">Il manque la posologie ou la durée de {incomplete.product_name}.</p>}
      <Button size="lg" onClick={handlePrescribe} disabled={prescribe.isPending}>
        {prescribe.isPending ? <Loader2 className="animate-spin" /> : <Pill />} Enregistrer l&apos;ordonnance
      </Button>
    </div>
  );
  const chapterForm = chapterIV && (
    <ChapterIVRequestForm
      isOpen
      onClose={() => setChapterIV(null)}
      patient={patient}
      medication={chapterIV}
      onSuccess={(request) => setMedications((prev) => prev.map((m) => (m.id === chapterIV.id ? { ...m, chapter_iv_request_id: request.id } : m)))}
    />
  );

  if (isInPage) {
    return (
      <section aria-labelledby="ordonnance-titre" className="flex flex-col lg:min-h-full" onKeyDown={saveOnKey}>
        <div className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-4 xl:px-5 xl:pt-5"><LookIcon look="ordonnance" className="h-12 w-12 rounded-lg [&>svg.lucide]:h-6 [&>svg.lucide]:w-6" /><h2 id="ordonnance-titre" className="text-xl font-semibold">Nouvelle ordonnance</h2>{tools}</div>
        <div className="grid flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pb-5 pt-1 xl:px-5">{body}</div>
        {footer && <div className="sticky bottom-0 bg-card">{footer}</div>}
        {chapterForm}
      </section>
    );
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="flex max-h-[94dvh] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:p-0"
        onInteractOutside={(event) => { if (isDirty) event.preventDefault(); }}
        onKeyDown={saveOnKey}
      >
        <DialogHeader className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 space-y-0 px-4 pb-3 pr-14 pt-3.5 text-left sm:flex sm:flex-row sm:px-6 sm:pr-16">
          <div className="min-w-0">
            <DialogTitle>Ordonnance</DialogTitle>
            <p className="text-sm text-muted-foreground" translate="no">{getPatientFullName(patient)}</p>
          </div>
          <AllergyPill className="max-sm:order-last max-sm:col-span-2 max-sm:justify-self-start" info={describeAllergies({ ...safetyData, freeText: patient.allergies })} />
          {tools}
        </DialogHeader>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto px-4 pb-5 pt-1 sm:px-6">{body}</div>
        {footer}
        {chapterForm}
      </DialogContent>
    </Dialog>
  );
}
