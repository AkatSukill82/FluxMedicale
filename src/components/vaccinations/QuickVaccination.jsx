import React, { useRef, useState } from 'react';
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
import { generateInvoiceNumber } from '@/components/facturation/invoiceUtils';
import { getPatientFullName } from '@/components/prescriptions/prescriptionService';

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

export default function QuickVaccination({ patient, isOpen, onClose }) {
  const [selectedVaccine, setSelectedVaccine] = useState(null);
  const [lotNumber, setLotNumber] = useState('');
  // Le code et le montant ne sont que des valeurs de départ : la facture se demande.
  const [createInvoice, setCreateInvoice] = useState(false);
  // Ce qui est déjà enregistré : une nouvelle tentative ne crée que le reste
  const saved = useRef({});
  const queryClient = useQueryClient();

  const vaccinationMutation = useMutation({
    mutationFn: async (vaccine) => {
      const currentUser = await base44.auth.me();
      const today = format(new Date(), 'yyyy-MM-dd');
      if (saved.current.code !== vaccine.code) saved.current = { code: vaccine.code };
      const done = saved.current;

      if (!done.vaccination) {
        done.vaccination = await base44.entities.Vaccination.create({
          patient_id: patient.id,
          vaccine_name: vaccine.name,
          vaccine_type: vaccine.type,
          vaccination_date: today,
          administered_by: currentUser.full_name || currentUser.email,
          ...(lotNumber.trim() ? { lot_number: lotNumber.trim() } : {})
        });
      }

      // Attestation à relire et à signer : rien n'a encore été signé
      if (!done.document) {
        done.document = await base44.entities.Document.create({
          patient_id: patient.id,
          type: 'CERTIFICATE',
          subtype: vaccine.name,
          title: `Attestation de vaccination - ${vaccine.name}`,
          status: 'DRAFT',
          content_html: `
          <h2>Attestation de vaccination</h2>
          <p><strong>Patient :</strong> ${escapeHtml(getPatientFullName(patient))}</p>
          <p><strong>Vaccin :</strong> ${escapeHtml(vaccine.name)}</p>
          <p><strong>Lot :</strong> ${escapeHtml(lotNumber.trim() || 'non renseigné')}</p>
          <p><strong>Date :</strong> ${format(new Date(), 'dd/MM/yyyy')}</p>
          <p><strong>Médecin :</strong> Dr ${escapeHtml(currentUser.full_name || currentUser.email)}</p>
          <p><strong>INAMI :</strong> ${escapeHtml(currentUser.numero_inami || 'N/A')}</p>
        `,
          created_by: currentUser.email
        });
      }

      if (!createInvoice) return;

      // Brouillon : ni payé ni transmis tant que le médecin ne l'a pas vérifié
      if (!done.invoice) {
        done.invoice = await base44.entities.Invoice.create({
          invoice_number: generateInvoiceNumber('VAC'),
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
          invoice_date: today
        });
      }
      if (!done.line) {
        done.line = await base44.entities.InvoiceLine.create({
          invoice_id: done.invoice.id,
          nomenclature_code: vaccine.code,
          nomenclature_label: vaccine.name,
          quantity: 1,
          unit_price: PRICE_CENTS,
          amount: PRICE_CENTS,
          date_prestation: today
        });
      }
    },
    onSuccess: () => {
      toast.success('Vaccination enregistrée', {
        description: `Attestation à signer dans les documents${createInvoice ? ', facture en brouillon à vérifier' : ''}. Non déclarée à Vaccinnet+ / e-vax.`
      });
      onClose();
    },
    onError: (error) => {
      console.error('Erreur vaccination:', error);
      toast.error(saved.current.vaccination
        ? "La vaccination est enregistrée, mais pas l'attestation ou la facture. Cliquez à nouveau sur le même vaccin pour compléter, sans doublon."
        : "La vaccination n'a pas été enregistrée", { description: plainError(error), duration: 10000 });
    },
    onSettled: () => {
      ['vaccinations', 'vaccinations_overview', 'documents', 'invoices'].forEach(key =>
        queryClient.invalidateQueries({ queryKey: [key] }));
    }
  });

  const handleVaccinate = async (vaccine) => {
    if (vaccinationMutation.isPending) return;
    const isRetry = saved.current.vaccination && saved.current.code === vaccine.code;
    if (!isRetry && !await ask({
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