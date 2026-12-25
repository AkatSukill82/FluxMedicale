import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { recordPatientAccess } from '@/lib/auditLog';
import { printHtml } from '@/lib/printHtml';
import BillingSection from '../consultation/BillingSection';
import { invoiceTotals, lineAmount } from '../consultation/consultationPayload';
import { keepRecord } from '../consultation/keepRecord';
import { receiptHtml } from '../consultation/receiptHtml';
import { useUsualBilling } from '../consultation/usualBilling';
import { generateStructuredComm } from './PayconiqQR';
import {
  createInvoiceLines, defaultInvoiceType, formatCents, generateInvoiceNumber, getPatientName, invalidateBilling,
  toEmbeddedLines, useBillingAccess,
} from './invoiceUtils';
import { recordPayment, toPaymentMethod } from './recordPayment';

const getNiss = (patient) => patient?.identifier?.find((id) => /ssin/i.test(id.system || ''))?.value || '';

/** Attestation sans consultation : la même saisie que dans la consultation, et un seul bouton. */
export default function QuickBilling({ patient, isOpen, onClose }) {
  const queryClient = useQueryClient();
  const { user } = useBillingAccess();
  const [codes, setCodes] = useState([]);
  const [conventioned, setConventioned] = useState(true);
  const [type, setType] = useState(() => defaultInvoiceType());
  const [payment, setPayment] = useState('CARD');
  const [hasPaid, setHasPaid] = useState(true);
  const [isPrinting, setIsPrinting] = useState(true);
  // Référence figée : le QR scanné et la facture enregistrée portent la même communication.
  const [paymentReference] = useState(() => Date.now().toString().slice(-10));
  // Un nouvel essai après une coupure retrouve la facture au lieu d'en créer une seconde.
  const [attempt] = useState(() => ({ ref: crypto.randomUUID(), invoiceNumber: generateInvoiceNumber(), records: {} }));
  const [isReady, setIsReady] = useState(false);

  const usual = useUsualBilling(user, patient);
  useEffect(() => {
    if (!user || isReady) return;
    if (!user.prestations_habituelles?.length) setIsReady(true);
    else if (usual) {
      setCodes((current) => (current.length ? current : usual.codes));
      if (usual.payment) setPayment(usual.payment);
      setIsReady(true);
    }
    if (user.is_conventionne === false) setConventioned(false);
  }, [user, usual, isReady]);

  const patientName = getPatientName(patient, 'Patient');
  const totals = invoiceTotals(codes, { conventioned, type });

  const save = useMutation({
    mutationFn: async () => {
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
        patient_name: patientName,
        provider_id: user.email,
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
        ...(payment === 'PAYCONIQ' && { payconiq_reference: generateStructuredComm(paymentReference) }),
      }, { ref: attempt.ref });

      // La facture contient déjà ses lignes : un échec ici ne doit pas inciter à facturer une seconde fois.
      try {
        await createInvoiceLines(created.id, lines, today);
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
    },
    onSuccess: (invoice) => {
      invalidateBilling(queryClient);
      toast.success('Attestation enregistrée');
      if (isPrinting) {
        printHtml(receiptHtml({ invoice, codes, conventioned, doctor: user, patientName, niss: getNiss(patient) }));
        recordPatientAccess({ patientId: patient.id, action: 'PRINT', resourceType: 'Attestation', resourceId: invoice.id });
      }
      onClose();
    },
    onError: (error) => {
      console.error('Attestation non enregistrée :', error);
      toast.error("L'attestation n'a pas été enregistrée", { description: 'Réessayez : rien ne sera créé en double.' });
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Attestation</DialogTitle>
          <DialogDescription>{patientName}</DialogDescription>
        </DialogHeader>

        <BillingSection
          patient={patient} patientName={patientName} user={user} codes={codes} setCodes={setCodes}
          conventioned={conventioned} setConventioned={setConventioned} type={type} setType={setType}
          payment={payment} setPayment={setPayment} paymentReference={paymentReference}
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
          <Button size="lg" onClick={() => save.mutate()} disabled={codes.length === 0 || !user || save.isPending || save.isSuccess}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <Check />} Enregistrer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
