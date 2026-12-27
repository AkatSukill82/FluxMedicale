import React, { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Syringe } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ask } from '@/components/ask';
import { escapeHtml } from '@/lib/sanitizeHtml';
import { plainError } from '@/lib/plainError';
import { keepRecord, newAttempt } from '@/components/consultation/keepRecord';
import { generateInvoiceNumber } from '@/components/facturation/invoiceUtils';
import { getPatientFullName } from '@/components/prescriptions/prescriptionService';
import { translateFragment } from '@/i18n/translate';

const PRICE_CENTS = 2500; // les montants de facturation sont stockés en centimes

const COMMON_VACCINES = [
  {
    name: 'Grippe (Influenza)',
    code: '102735',
    type: 'GRIPPE'
  },
  {
    name: 'COVID-19',
    code: '102736',
    type: 'COVID'
  },
  {
    name: 'Tétanos',
    code: '102010',
    type: 'TETANOS'
  },
  {
    name: 'Hépatite B',
    code: '102015',
    type: 'HEPATITE_B'
  },
  {
    name: 'Pneumocoque',
    code: '102020',
    type: 'PNEUMOCOQUE'
  },
  {
    name: 'Zona',
    code: '102025',
    type: 'AUTRE'
  }
];

/**
 * Tentatives sans réponse, par patient, vaccin et jour. Gardées même si la fenêtre est fermée :
 * rouvrir puis toucher le même vaccin complète la première, sans doublon.
 */
const pendingAttempts = new Map();

export default function QuickVaccination({ patient, isOpen, onClose }) {
  const [selectedVaccine, setSelectedVaccine] = useState(null);
  const [lotNumber, setLotNumber] = useState('');
  // Le code et le montant ne sont que des valeurs de départ : la facture se demande.
  const [createInvoice, setCreateInvoice] = useState(false);
  const keyOf = (vaccine) => `${patient.id}/${vaccine.code}/${format(new Date(), 'yyyy-MM-dd')}`;
  const queryClient = useQueryClient();

  const vaccinationMutation = useMutation({
    mutationFn: async (vaccine) => {
      const currentUser = await base44.auth.me();
      const author = currentUser.full_name || currentUser.email;
      const now = new Date();
      const key = keyOf(vaccine);
      if (!pendingAttempts.has(key)) pendingAttempts.set(key, { ...newAttempt(), today: format(now, 'yyyy-MM-dd'), printedDay: format(now, 'dd/MM/yyyy'), invoiceNumber: generateInvoiceNumber('VAC') });
      const attempt = pendingAttempts.get(key);
      const keep = (entity, name, values) => keepRecord(base44.entities[entity], attempt.records, name, values, { ref: `${attempt.ref}/${name}` });
      const lot = lotNumber.trim();

      await keep('Vaccination', 'vaccination', {
        patient_id: patient.id,
        vaccine_name: vaccine.name,
        vaccine_type: vaccine.type,
        vaccination_date: attempt.today,
        administered_by: author,
        ...(lot ? { lot_number: lot } : {})
      });

      // Attestation à relire et à signer : rien n'a encore été signé
      await keep('Document', 'document', {
        patient_id: patient.id,
        type: 'CERTIFICATE',
        subtype: vaccine.name,
        title: `Attestation de vaccination - ${vaccine.name}`,
        status: 'DRAFT',
        content_html: translateFragment(`
          <h2>Attestation de vaccination</h2>
          <p><strong>Patient :</strong> ${escapeHtml(getPatientFullName(patient))}</p>
          <p><strong>Vaccin :</strong> ${escapeHtml(vaccine.name)}</p>
          <p><strong>Lot :</strong> ${escapeHtml(lot || 'non renseigné')}</p>
          <p><strong>Date :</strong> ${attempt.printedDay}</p>
          <p><strong>Médecin :</strong> Dr ${escapeHtml(author)}</p>
          <p><strong>INAMI :</strong> ${escapeHtml(currentUser.numero_inami || 'N/A')}</p>
        `),
        created_by: currentUser.email
      });

      if (!createInvoice) return;

      // Brouillon : ni payé ni transmis tant que le médecin ne l'a pas vérifié
      const invoice = await keep('Invoice', 'invoice', {
        invoice_number: attempt.invoiceNumber,
        patient_id: patient.id,
        patient_name: getPatientFullName(patient),
        provider_id: currentUser.email,
        type: 'EATTEST',
        payment_method: 'CARD',
        status: 'DRAFT',
        invoice_lines: [{
          description: vaccine.name,
          nomenclature_code: vaccine.code,
          quantity: 1,
          unit_price: PRICE_CENTS,
          amount: PRICE_CENTS
        }],
        subtotal: PRICE_CENTS,
        total_amount: PRICE_CENTS,
        amount_due: PRICE_CENTS,
        patient_contribution: PRICE_CENTS,
        insurance_contribution: 0,
        invoice_date: attempt.today
      });
      await keep('InvoiceLine', 'line', {
        invoice_id: invoice.id,
        nomenclature_code: vaccine.code,
        nomenclature_label: vaccine.name,
        quantity: 1,
        unit_price: PRICE_CENTS,
        amount: PRICE_CENTS,
        date_prestation: attempt.today
      });
    },
    onSuccess: (_, vaccine) => {
      pendingAttempts.delete(keyOf(vaccine));
      toast.success('Vaccination enregistrée', {
        description: `Attestation à signer dans les documents${createInvoice ? ', facture en brouillon à vérifier' : ''}. Non déclarée à Vaccinnet+ / e-vax.`
      });
      onClose();
    },
    onError: (error, vaccine) => {
      const vaccination = pendingAttempts.get(keyOf(vaccine))?.records.vaccination;
      toast.error(vaccination?.id
        ? "La vaccination est enregistrée, mais pas l'attestation ou la facture. Touchez à nouveau le même vaccin pour compléter, sans doublon."
        : vaccination
          ? "La réponse n'est pas arrivée. Touchez à nouveau le même vaccin : il ne sera pas enregistré deux fois."
          : "La vaccination n'a pas été enregistrée", { description: plainError(error), duration: 10000 });
    },
    onSettled: () => {
      ['vaccinations', 'vaccinations_overview', 'recalls', 'documents', 'invoices'].forEach(key =>
        queryClient.invalidateQueries({ queryKey: [key] }));
    }
  });

  const handleVaccinate = async (vaccine) => {
    if (vaccinationMutation.isPending) return;
    if (!pendingAttempts.get(keyOf(vaccine))?.records.vaccination && !await ask({
      title: `Enregistrer le vaccin « ${vaccine.name} » ?`,
      text: `Administré aujourd'hui à ${getPatientFullName(patient)}.${lotNumber.trim() ? '' : '\nAucun numéro de lot n\'est indiqué.'}`,
      confirm: 'Enregistrer',
    })) return;
    setSelectedVaccine(vaccine);
    vaccinationMutation.mutate(vaccine);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !vaccinationMutation.isPending) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Syringe className="h-5 w-5" />
            Vaccination rapide
          </DialogTitle>
          <DialogDescription>
            Notez le numéro de lot, puis touchez le vaccin administré aujourd&apos;hui.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="vaccin-lot">Numéro de lot</Label>
            <Input id="vaccin-lot" value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} className="max-w-xs" />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {COMMON_VACCINES.map((vaccine) => (
              <button
                key={vaccine.code}
                onClick={() => handleVaccinate(vaccine)}
                disabled={vaccinationMutation.isPending}
                className="flex min-h-[5.5rem] flex-col items-center justify-center gap-2 rounded-2xl bg-secondary px-2 py-3 text-center text-sm font-medium leading-tight transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {vaccinationMutation.isPending && selectedVaccine?.code === vaccine.code
                  ? <Loader2 className="h-5 w-5 animate-spin" />
                  : <Syringe className="h-5 w-5" />}
                {vaccine.name}
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-2xl bg-muted p-4">
            <div className="flex items-center gap-2">
              <Checkbox
                id="vaccin-facture"
                checked={createInvoice}
                onCheckedChange={(checked) => setCreateInvoice(checked === true)}
              />
              <Label htmlFor="vaccin-facture">Préparer une facture en brouillon (25 €)</Label>
            </div>
            <p className="text-sm text-muted-foreground">
              Le code de prestation et le montant de la facture sont à vérifier avant de l&apos;envoyer. L&apos;attestation est créée en brouillon, à signer.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}