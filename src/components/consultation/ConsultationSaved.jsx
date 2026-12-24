import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { jsPDF } from '@/lib/pdf';
import { Link } from 'react-router-dom';
import { CalendarPlus, CheckCircle, FileText, Loader2, Printer, Receipt, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { recordPatientAccess } from '@/lib/auditLog';
import { isSimulated } from '@/lib/integrationStatus';
import { printHtml } from '@/lib/printHtml';
import { createPageUrl } from '@/utils';
import { isSpecialist } from '../../data/specialites';
import { codesWithReport, reportPage } from '../letters/reportLink';
import { formatDate } from '../prescriptions/drugSafety';
import { NOT_SENT_MESSAGE } from '../prescriptions/prescriptionService';
import { formatCents, isPatientPaid } from '../facturation/invoiceUtils';
import { recordPayment, toPaymentMethod } from '../facturation/recordPayment';
import { buildPrescriptionPdf } from '../prescriptions/prescriptionPdf';
import { writeCertificate } from './certificatePdf';
import { receiptHtml } from './receiptHtml';

/** Ordonnance puis certificat dans un seul PDF : un seul geste pour tout imprimer. */
async function buildPapers({ patient, doctor, prescription, certificate }) {
  let doc = null;
  if (prescription) {
    const [template] = await base44.entities.PrescriptionTemplate.filter({ medecin_email: doctor.email });
    doc = await buildPrescriptionPdf({
      prescription,
      patient,
      template,
      doctor: { name: doctor.full_name ? `Dr ${doctor.full_name}` : '', inami: doctor.numero_inami },
    });
  }
  if (certificate) {
    if (doc) doc.addPage();
    else doc = new jsPDF();
    writeCertificate(doc, certificate);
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
  const [isPreparing, setIsPreparing] = useState(false);
  const { doctor, prescription, certificate, tasks, receipt } = result;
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
  const reportCodes = codesWithReport(receipt.codes);
  const nextVisit = tasks.find((task) => task.task_type === 'SCHEDULE_APPOINTMENT');
  const papers = [prescription && "l'ordonnance", certificate && 'le certificat'].filter(Boolean).join(' et ');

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

        {papers && (
          <Button size="lg" className="h-auto min-h-14 w-full whitespace-normal py-3 text-lg" onClick={printPapers} disabled={isPreparing}>
            {isPreparing ? <Loader2 className="animate-spin" /> : <Printer />} Imprimer {papers}
          </Button>
        )}
        {invoice && !paid && share > 0 && (
          <Button variant="outline" size="lg" className="h-auto min-h-12 w-full whitespace-normal py-2"
            onClick={() => payment.mutate()} disabled={payment.isPending}>
            {payment.isPending ? <Loader2 className="animate-spin" /> : <Wallet />} Le patient a payé {formatCents(share)}
          </Button>
        )}
        {invoice && (
          <Button variant="outline" size="lg" className="w-full" onClick={() => printHtml(receiptHtml({ invoice, ...receipt }))}>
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
        {nextVisit && (
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to={createPageUrl(`Agenda?patient=${patient.id}&date=${nextVisit.due_date}`)}>
              <CalendarPlus /> Prendre le prochain rendez-vous
            </Link>
          </Button>
        )}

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

        <Button variant={papers ? 'outline' : 'default'} size="lg" className="w-full" onClick={onClose}>Fermer</Button>
      </div>
    </div>
  );
}
