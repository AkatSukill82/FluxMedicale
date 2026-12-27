import React, { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle, Loader2, Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { recordPatientAccess } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { printHtml } from '@/lib/printHtml';
import BillingSection from '../consultation/BillingSection';
import { invoiceTotals, lineAmount } from '../consultation/consultationPayload';
import { keepRecord } from '../consultation/keepRecord';
import { receiptHtml } from '../consultation/receiptHtml';
import { useUsualBilling } from '../consultation/usualBilling';
import { BilledAs, billedFields, useBilledAs } from '../internship/billedAs';
import { LookIcon } from '../patients/record/look';
import { formatDate } from '../prescriptions/drugSafety';
import { callSecretariat, isSecretariat, lastDoctorId, rememberDoctor, useBillingDoctors } from '../secretariat/secretariat';
import { generateStructuredComm } from './PayconiqQR';
import {
  createInvoiceLines, defaultInvoiceType, formatCents, generateInvoiceNumber, getPatientName, invalidateBilling,
  toEmbeddedLines, useBillingAccess, warnUnverified,
} from './invoiceUtils';
import { recordPayment, toPaymentMethod } from './recordPayment';

const getNiss = (patient) => patient?.identifier?.find((id) => /ssin/i.test(id.system || ''))?.value || '';

/** Attestation du médecin connecté : elle part de son compte. */
async function saveOwn({ attempt, author, codes, conventioned, doctor, hasPaid, patient, payment, paymentReference, totals, type }) {
  const today = format(new Date(), 'yyyy-MM-dd');
  const lines = codes.map((code) => ({
    nomenclature_code: code.code,
    nomenclature_label: code.title_fr,
    quantity: 1,
    unit_price: lineAmount(code, conventioned),
    amount: lineAmount(code, conventioned),
  }));
  const created = await keepRecord(base44.entities.Invoice, attempt.records, 'invoice', {
    invoice_number: attempt.invoiceNumber,
    patient_id: patient.id,
    patient_name: getPatientName(patient, 'Patient'),
    provider_id: doctor.email,
    ...billedFields(author, doctor),
    type,
    payment_method: payment,
    status: type === 'EFACT' ? 'PENDING' : 'NOT_SENT',
    subtotal: totals.total,
    total_amount: totals.total,
    amount_paid: 0,
    amount_due: totals.total,
    patient_contribution: totals.patient,
    insurance_contribution: totals.insurance,
    invoice_date: today,
    // oa_code reste vide : numero_mutuelle est le numéro d'affiliation, pas le code de l'organisme.
    oa_name: patient.mutuelle || '',
    invoice_lines: toEmbeddedLines(lines),
    ...(payment === 'PAYCONIQ' && { payconiq_reference: paymentReference }),
  }, { ref: attempt.ref });

  // La facture contient déjà ses lignes : un échec ici ne doit pas inciter à facturer une seconde fois.
  try {
    await createInvoiceLines(created, lines, today);
  } catch (error) {
    console.error('Lignes détaillées non enregistrées :', error);
    toast.warning("Attestation créée, mais le détail par code n'a pas pu être enregistré.");
  }
  if (!hasPaid || totals.patient <= 0) return created;
  try {
    return await recordPayment({
      invoiceId: created.id, amountCents: totals.patient, method: toPaymentMethod(payment), ref: `${created.id}/part-patient`,
    });
  } catch (error) {
    console.error('Paiement non enregistré :', error);
    toast.warning("Attestation créée, mais le paiement n'a pas été noté. Notez-le dans Facturation.");
    return created;
  }
}

/** Attestation du secrétariat : le serveur vérifie le prix, puis l'enregistre au nom du médecin, s'il l'autorise toujours. */
const saveForDoctor = ({ attempt, codes, conventioned, doctor, hasPaid, patient, payment, paymentReference, totals, traineeId, type, visit }) => callSecretariat('bill', {
  doctor_id: doctor.id, ...(visit ? { consultation_id: visit.id } : traineeId && { trainee_id: traineeId }), patient_id: patient.id, ref: attempt.ref, type, payment_method: payment, insurance_contribution: totals.insurance, paid: hasPaid,
  lines: codes.map((code) => ({ code: code.code, label: code.title_fr, price: lineAmount(code, conventioned) })),
  situation: codes.find((code) => code.situation)?.situation || {},
  ...(payment === 'PAYCONIQ' && { payconiq_reference: paymentReference }),
});

/** Prestations, prix et paiement. `doctor` : celui dont l'attestation porte le nom ; `author` : le médecin connecté ; `traineeId` : l'assistant qui a fait la visite. */
function BillingForm({ patient, doctor, author, traineeId, visit, isForDoctor, onSaved, onDirtyChange }) {
  const queryClient = useQueryClient();
  const [codes, setCodes] = useState([]);
  const [conventioned, setConventioned] = useState(doctor.is_conventionne !== false);
  const [type, setType] = useState(() => defaultInvoiceType());
  const [payment, setPayment] = useState('CARD');
  const [hasPaid, setHasPaid] = useState(true);
  const [isPrinting, setIsPrinting] = useState(true);
  // Référence figée : le QR scanné et la facture enregistrée portent la même communication.
  const [qrReference] = useState(() => Date.now().toString().slice(-10));
  // Un nouvel essai après une coupure retrouve la facture au lieu d'en créer une seconde.
  const [attempt] = useState(() => ({ ref: crypto.randomUUID(), invoiceNumber: generateInvoiceNumber(), records: {} }));
  const [isReady, setIsReady] = useState(!doctor.prestations_habituelles?.length);

  const usual = useUsualBilling(doctor, patient);
  useEffect(() => {
    if (isReady || !usual) return;
    setCodes((current) => (current.length ? current : usual.codes));
    if (usual.payment) setPayment(usual.payment);
    setIsReady(true);
  }, [usual, isReady]);

  // Les prestations habituelles se remettent seules : seul un vrai choix serait perdu.
  const codesOf = (list = []) => list.map((c) => c.code).join();
  const isDirty = isReady && codes.length > 0 && codesOf(codes) !== codesOf(usual?.codes);
  const noteDirty = useRef(onDirtyChange);
  noteDirty.current = onDirtyChange;
  useEffect(() => { noteDirty.current?.(isDirty); }, [isDirty]);
  useEffect(() => () => noteDirty.current?.(false), []);

  const patientName = getPatientName(patient, 'Patient');
  const totals = invoiceTotals(codes, { conventioned, type });

  const save = useMutation({
    mutationFn: async () => {
      const entry = { attempt, author, traineeId, visit, codes, conventioned, doctor, hasPaid, patient, payment, totals, type, paymentReference: generateStructuredComm(qrReference) };
      return isForDoctor ? saveForDoctor(entry) : { invoice: await saveOwn(entry), unverified: [] };
    },
    onSuccess: ({ invoice, unverified }) => {
      invalidateBilling(queryClient);
      queryClient.invalidateQueries({ queryKey: ['toBill'] });
      toast.success(isForDoctor ? `Attestation enregistrée au nom de Dr ${doctor.full_name}` : 'Attestation enregistrée');
      if (unverified.length > 0) warnUnverified(unverified);
      if (isPrinting) {
        printHtml(receiptHtml({ invoice, codes, conventioned, doctor, patientName, niss: getNiss(patient) }));
        recordPatientAccess({ patientId: patient.id, action: 'PRINT', resourceType: 'Attestation', resourceId: invoice.id });
      }
      onSaved();
    },
    onError: (error) => {
      // Le serveur a répondu non, et dit pourquoi : ce n'est pas une panne.
      const isRefusal = isForDoctor && error?.status < 500;
      if (!isRefusal) console.error('Attestation non enregistrée :', error);
      toast.error("L'attestation n'a pas été enregistrée", {
        description: isRefusal ? plainError(error) : 'Réessayez : rien ne sera créé en double.',
        duration: 12000,
      });
    },
  });

  return (
    <>
      <BillingSection
        patient={patient} patientName={patientName} user={doctor} codes={codes} setCodes={setCodes}
        conventioned={conventioned} setConventioned={setConventioned} type={type} setType={setType}
        payment={payment} setPayment={setPayment} paymentReference={qrReference} isForDoctor={isForDoctor || doctor.id !== author.id}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="space-y-2 text-sm">
          <label className="flex cursor-pointer items-center gap-3">
            <Checkbox checked={hasPaid} onCheckedChange={(on) => setHasPaid(on === true)} />
            Le patient a payé {totals.patient > 0 && formatCents(totals.patient)}
          </label>
          <label className="flex cursor-pointer items-center gap-3">
            <Checkbox checked={isPrinting} onCheckedChange={(on) => setIsPrinting(on === true)} />
            Imprimer le reçu
          </label>
        </div>
        <Button size="lg" onClick={() => save.mutate()} disabled={codes.length === 0 || save.isPending || save.isSuccess}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Check />} Enregistrer
        </Button>
      </div>
    </>
  );
}

/**
 * Attestation sans consultation, dans la page du patient : la même saisie que dans la consultation, et un seul bouton.
 *
 * @param {string} [doctorEmail]  secrétariat : médecin du rendez-vous, proposé d'office
 * @param {object} [visit]  secrétariat : visite terminée à facturer (« À facturer »). Son jour et son médecin sont repris
 * @param {(isDirty: boolean) => void} [onDirtyChange]  des prestations choisies ne sont pas encore enregistrées
 */
export default function QuickBilling({ patient, doctorEmail, visit, onDirtyChange }) {
  const { user } = useBillingAccess();
  const isForDoctor = isSecretariat(user);
  const { doctors, isError } = useBillingDoctors(user);
  const [chosenId, setChosenId] = useState(null);
  const [isSaved, setIsSaved] = useState(false);
  // La visite ne se facture qu'une fois : l'attestation suivante repart sans elle.
  const [isVisitDone, setIsVisitDone] = useState(false);
  const toBill = isForDoctor && !isVisitDone ? visit : null;
  const find = (id) => doctors.find((doctor) => doctor.id === id);
  // Plusieurs médecins et aucun indice : on demande, car l'attestation porte son nom.
  const billedAs = useBilledAs(user);
  // Le rendez-vous est chez un assistant : l'attestation se fait au nom de son maître de stage.
  const supervisorOf = (email) => email && doctors.find(({ trainees }) => trainees?.some((trainee) => trainee.email === email));
  const doctor = !isForDoctor ? billedAs.doctor : toBill ? find(toBill.doctor_id) : find(chosenId) || doctors.find(({ email }) => email === doctorEmail) || supervisorOf(doctorEmail)
    || (doctors.length === 1 ? doctors[0] : !doctorEmail && find(lastDoctorId()));

  const trainees = (isForDoctor && doctor?.trainees) || [];
  const [chosenTrainee, setChosenTrainee] = useState(undefined);
  const traineeId = toBill ? toBill.trainee_id : trainees.find((trainee) => (chosenTrainee === undefined ? trainee.email === doctorEmail : trainee.id === chosenTrainee))?.id;

  return (
    <section aria-labelledby="attestation-titre" className="space-y-4 p-4 xl:p-5">
        <div className="flex items-center gap-3">
          <LookIcon look="facture" className="h-12 w-12 rounded-lg [&>svg.lucide]:h-6 [&>svg.lucide]:w-6" />
          <div>
            <h2 id="attestation-titre" className="text-xl font-semibold">Nouvelle attestation</h2>
            {toBill ? <p className="text-sm text-muted-foreground">{`Visite du ${formatDate(toBill.date_consultation)} chez Dr ${toBill.medecin_nom}`}</p> : isForDoctor && doctors.length === 1 && doctor && <p className="text-sm text-muted-foreground">{`Au nom de Dr ${doctor.full_name}`}</p>}
          </div>
        </div>

        {isError && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-800">Les médecins pour qui vous facturez n&apos;ont pas pu être lus. Rechargez la page, puis réessayez.</p>}
        {isForDoctor && !toBill && doctors.length > 1 && !isSaved && (
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="medecin-attestation" className="text-base">Au nom de</Label>
            <Select value={doctor ? doctor.id : ''} onValueChange={(id) => { setChosenId(id); rememberDoctor(id); }}>
              <SelectTrigger id="medecin-attestation" className="min-w-0 flex-1"><SelectValue placeholder="Choisissez le médecin" /></SelectTrigger>
              <SelectContent>
                {doctors.map(({ id, full_name: name }) => <SelectItem key={id} value={id}>Dr {name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        {!isForDoctor && !isSaved && <BilledAs user={user} billedAs={billedAs} />}
        {trainees.length > 0 && !toBill && !isSaved && (
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="visite-par" className="text-base">Visite faite par</Label>
            <Select value={traineeId || doctor.id} onValueChange={setChosenTrainee}>
              <SelectTrigger id="visite-par" className="min-w-0 flex-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={doctor.id}>{`Dr ${doctor.full_name}`}</SelectItem>
                {trainees.map(({ id, full_name: name }) => <SelectItem key={id} value={id}>{`Dr ${name}, assistant`}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        {/* Un autre médecin a d'autres prestations et un autre tarif : la saisie recommence. */}
        {/* Enregistrée, elle ne laisse pas une saisie prête derrière elle : un second toucher la créerait deux fois. */}
        {isSaved ? (
          <div className="space-y-4">
            <p role="status" className="flex items-center gap-3 rounded-2xl bg-green-50 p-4 text-lg font-semibold text-green-900"><CheckCircle className="h-6 w-6 shrink-0" aria-hidden="true" /> Attestation enregistrée</p>
            <Button variant="outline" onClick={() => setIsSaved(false)}><Plus /> Une autre attestation</Button>
          </div>
        ) : doctor && <BillingForm key={doctor.id} patient={patient} doctor={doctor} author={user} traineeId={traineeId} visit={toBill} isForDoctor={isForDoctor} onSaved={() => { setIsSaved(true); setIsVisitDone(true); }} onDirtyChange={onDirtyChange} />}
    </section>
  );
}
