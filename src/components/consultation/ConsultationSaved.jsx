import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { jsPDF } from '@/lib/pdf';
import { addMonths, addWeeks, format, isSaturday, isSunday, nextMonday } from 'date-fns';
import { Link } from 'react-router-dom';
import { CalendarPlus, CheckCircle, FileText, Loader2, Printer, Receipt, Wallet } from 'lucide-react';
import TreatmentSheetButton from '../medications/TreatmentSheetButton';
import { usePatientSafetyData } from '../prescriptions/usePatientSafetyData';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { recordPatientAccess } from '@/lib/auditLog';
import { isSimulated } from '@/lib/integrationStatus';
import { withPictures } from '@/lib/paperPictures';
import { printHtml } from '@/lib/printHtml';
import { createPageUrl } from '@/utils';
import { isSpecialist } from '../../data/specialites';
import { codesWithReport, reportPage } from '../letters/reportLink';
import { formatDate } from '../prescriptions/drugSafety';
import { NOT_SENT_MESSAGE } from '../prescriptions/prescriptionService';
import { formatCents, isPatientPaid } from '../facturation/invoiceUtils';
import { recordPayment, toPaymentMethod } from '../facturation/recordPayment';
import { buildPrescriptionPdf } from '../prescriptions/prescriptionPdf';
import TrajectoryMentions from '../trajectories/TrajectoryMentions';
import { writeCertificate } from './certificatePdf';
import NextPatient from './NextPatient';
import { receiptHtml } from './receiptHtml';

/** Revoir le patient : une date proche, jamais un week-end. L'heure se choisit dans l'agenda. */
const LATER = [['1 semaine', (day) => addWeeks(day, 1)], ['1 mois', (day) => addMonths(day, 1)], ['3 mois', (day) => addMonths(day, 3)]];
const openDay = (day) => format(isSaturday(day) || isSunday(day) ? nextMonday(day) : day, 'yyyy-MM-dd');

/** Ordonnance puis certificat dans un seul PDF : un seul geste pour tout imprimer. */
async function buildPapers({ patient, doctor: account, prescription, certificate }) {
  const doctor = await withPictures(account);
  let doc = null;
  if (prescription) {
    const [template] = await base44.entities.PrescriptionTemplate.filter({ medecin_email: doctor.email });
    doc = await buildPrescriptionPdf({ prescription, patient, template, doctor });
  }
  if (certificate) {
    if (doc) doc.addPage();
    else doc = new jsPDF();
    writeCertificate(doc, { ...certificate, doctor });
  }
  return doc;
}

/**
 * Fin de la consultation : ce qui a été créé, et les papiers à remettre.
 *
 * @param {object} result  { consultationId, doctor, prescription, certificate, invoice, tasks, receipt }, où
 *   `receipt` rassemble ce que receiptHtml demande en plus de la facture
 */
export default function ConsultationSaved({ patient, result, onClose }) {
  const safetyData = usePatientSafetyData(patient);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isPrinted, setIsPrinted] = useState(false);
  const { doctor, certificate, tasks, receipt } = result;
  const [prescription, setPrescription] = useState(result.prescription);
  const queryClient = useQueryClient();
  const [invoice, setInvoice] = useState(result.invoice);
  const paid = isPatientPaid(invoice);
  const share = invoice?.patient_contribution || 0;

  const payment = useMutation({
    mutationFn: () => recordPayment({
      invoiceId: invoice.id,
      amountCents: share,
      method: toPaymentMethod(invoice.payment_method),
      ref: `${invoice.id}/part-patient`,
    }),
    onSuccess: (updated) => {
      setInvoice(updated);
      queryClient.invalidateQueries();
    },
    onError: (error) => {
      console.error('Paiement non enregistré :', error);
      toast.error("Le paiement n'a pas été enregistré. Réessayez, ou notez-le dans Facturation.");
    },
  });
  // La fiche d'abord : une réimpression portera la même mention.
  const mention = useMutation({
    mutationFn: (codes) => base44.entities.Prescription.update(prescription.id, { trajectory_mentions: codes }),
    onSuccess: (_, codes) => {
      setPrescription((prev) => ({ ...prev, trajectory_mentions: codes }));
      setIsPrinted(false);
      queryClient.invalidateQueries({ queryKey: ['prescriptions', patient.id] });
    },
    onError: () => toast.error("La mention n'a pas été enregistrée. Réessayez."),
  });
  const reportCodes = codesWithReport(receipt.codes);
  const nextVisit = tasks.find((task) => task.task_type === 'SCHEDULE_APPOINTMENT');
  const papers = [prescription && "l'ordonnance", certificate && 'le certificat'].filter(Boolean).join(' et ');

  const printReceipt = () => {
    printHtml(receiptHtml({ invoice, ...receipt }));
    recordPatientAccess({ patientId: patient.id, action: 'PRINT', resourceType: 'Reçu', resourceId: invoice.id });
  };

  const printPapers = async () => {
    // Ouvert pendant le clic, sinon le navigateur le bloque
    const tab = window.open('', '_blank');
    setIsPreparing(true);
    try {
      const doc = await buildPapers({ patient, doctor, prescription, certificate });
      doc.autoPrint();
      const url = URL.createObjectURL(doc.output('blob'));
      if (tab) tab.location.href = url;
      else {
        doc.save(`consultation_${formatDate(new Date(), 'yyyy-MM-dd')}.pdf`);
        toast.info('Fenêtre bloquée par le navigateur : le PDF a été téléchargé.');
      }
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
      if (prescription) {
        recordPatientAccess({ patientId: patient.id, action: 'PRINT', resourceType: 'Prescription', resourceId: prescription.id });
      }
      if (certificate) recordPatientAccess({ patientId: patient.id, action: 'PRINT', resourceType: 'Certificat' });
      setIsPrinted(true);
    } catch (error) {
      console.error('Impression des documents de consultation :', error);
      tab?.close();
      toast.error("Les documents n'ont pas pu être préparés. Ils restent disponibles dans le dossier.");
    } finally {
      setIsPreparing(false);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center gap-4 rounded-2xl bg-green-50 p-5 text-green-900">
          <CheckCircle className="h-10 w-10 shrink-0" aria-hidden="true" />
          <h2 className="text-2xl font-bold">Consultation enregistrée</h2>
        </div>

        {prescription && <TrajectoryMentions patientId={patient.id} value={prescription.trajectory_mentions || []} onChange={(codes) => mention.mutate(codes)} disabled={mention.isPending} />}
        {papers && (
          <Button size="lg" variant={isPrinted ? 'outline' : 'default'} className="h-auto min-h-14 w-full whitespace-normal py-3 text-lg" onClick={printPapers} disabled={isPreparing || mention.isPending}>
            {isPreparing ? <Loader2 className="animate-spin" /> : <Printer />} Imprimer {papers}
          </Button>
        )}
        {prescription && <TreatmentSheetButton patient={patient} safetyData={safetyData} size="lg" className="w-full" />}
        {invoice && !paid && share > 0 && (
          <Button variant="outline" size="lg" className="h-auto min-h-12 w-full whitespace-normal py-2"
            onClick={() => payment.mutate()} disabled={payment.isPending}>
            {payment.isPending ? <Loader2 className="animate-spin" /> : <Wallet />} Le patient a payé {formatCents(share)}
          </Button>
        )}
        {invoice && (
          <Button variant="outline" size="lg" className="w-full" onClick={printReceipt}>
            <Receipt /> {paid ? 'Imprimer le reçu' : 'Imprimer le montant à payer'}
          </Button>
        )}

        {(isSpecialist(doctor) || reportCodes.length > 0) && (
          <div>
            <Button asChild variant="outline" size="lg" className="w-full">
              <Link to={createPageUrl(reportPage(patient.id, result.consultationId))}><FileText /> Écrire au médecin traitant</Link>
            </Button>
            <p className="mt-1.5 text-center text-sm text-muted-foreground">
              {reportCodes.length > 0 && `Rapport obligatoire pour le code ${reportCodes.join(', ')}. `}
              Déjà rempli avec cette consultation. Le patient peut refuser cet envoi.
            </p>
          </div>
        )}
        <div role="group" aria-label="Prochain rendez-vous" className="flex flex-wrap items-center gap-2">
          <p className="mr-1 flex items-center gap-2 font-medium max-sm:w-full"><CalendarPlus className="h-5 w-5" aria-hidden="true" /> Prochain rendez-vous</p>
          {(nextVisit ? [[`le ${formatDate(nextVisit.due_date)}`, () => nextVisit.due_date]] : LATER.map(([label, from]) => [label, () => openDay(from(new Date()))])).map(([label, day]) => (
            <Button key={label} asChild variant="outline"><Link to={createPageUrl(`Agenda?patient=${patient.id}&date=${day()}`)}>{label}</Link></Button>
          ))}
        </div>

        {prescription && isSimulated('recipE') && (
          <p className="rounded-2xl bg-orange-50 p-4 text-orange-900">
            {NOT_SENT_MESSAGE}
          </p>
        )}

        <ul className="space-y-1 rounded-2xl bg-secondary p-4">
          {certificate && <li>Le certificat est classé dans les documents du patient.</li>}
          {tasks.map((task) => (
            <li key={task.title}>Tâche créée : {task.title.toLowerCase()}, le {formatDate(task.due_date)}.</li>
          ))}
          <li>
            {invoice
              ? `Facture ${invoice.invoice_number} créée${paid ? `, ${formatCents(share)} reçus du patient` : ''}.`
              : "Aucune facture : aucune prestation n'a été encodée."}
          </li>
        </ul>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" className="h-auto min-h-14 flex-1" onClick={onClose}>Fermer</Button>
          <NextPatient
            doctorEmail={doctor.email} patientId={patient.id} variant={papers && !isPrinted ? 'outline' : 'default'}
            className="h-auto min-h-14 flex-[3] basis-64 whitespace-normal py-2"
          />
        </div>
      </div>
    </div>
  );
}
