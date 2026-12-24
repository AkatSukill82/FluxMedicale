import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter 
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { AlertTriangle, Ban, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { format } from 'date-fns';
import { formatCents, generateInvoiceNumber, invalidateBilling, invoiceStatusLabel } from './invoiceUtils';

/**
 * EAttestCancelButton
 * Allows cancelling an eAttest invoice sent the same day.
 * Belgian eAttest rules allow same-day cancellation.
 * 
 * Props:
 *  - invoice: Invoice object (must have type EATTEST, status SENT/ACCEPTED, and invoice_date === today)
 *  - onCancelled: callback after successful cancellation
 */
export default function EAttestCancelButton({ invoice, onCancelled }) {
  const [showDialog, setShowDialog] = useState(false);
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();

  // Check if cancellation is allowed
  const today = format(new Date(), 'yyyy-MM-dd');
  const invoiceDate = invoice?.invoice_date?.split('T')[0];
  const isEAttest = invoice?.type === 'EATTEST';
  const isCancellableStatus = ['SENT', 'ACCEPTED', 'PENDING'].includes(invoice?.status);
  const isSameDay = invoiceDate === today;
  const canCancel = isEAttest && isCancellableStatus && isSameDay;

  const cancelMutation = useMutation({
    mutationFn: async () => {
      // 1. Create a credit note linked to the original invoice.
      // Reprise après un échec partiel : ne jamais créer une seconde note de crédit.
      const [existing] = await base44.entities.Invoice.filter({ credit_note_for: invoice.id });
      const creditNote = existing || await base44.entities.Invoice.create({
        invoice_number: generateInvoiceNumber('NC'),
        patient_id: invoice.patient_id,
        patient_name: invoice.patient_name,
        provider_id: invoice.provider_id,
        type: 'EATTEST',
        payment_method: invoice.payment_method,
        status: 'CREDIT_NOTE',
        oa_code: invoice.oa_code,
        oa_name: invoice.oa_name,
        total_amount: -(invoice.total_amount || 0),
        patient_contribution: -(invoice.patient_contribution || 0),
        insurance_contribution: -(invoice.insurance_contribution || 0),
        subtotal: -(invoice.total_amount || 0),
        amount_paid: 0,
        amount_due: 0,
        invoice_date: today,
        credit_note_for: invoice.id,
        notes: `Annulation eAttest du ${invoiceDate}. Motif: ${reason || 'Erreur de facturation'}`,
      });

      // 2. Update original invoice status to CANCELLED
      await base44.entities.Invoice.update(invoice.id, {
        status: 'CANCELLED',
        amount_due: 0,
        notes: `${invoice.notes || ''}\n[ANNULÉ ${format(new Date(), 'dd/MM/yyyy HH:mm')}] ${reason || 'Erreur de facturation'}`.trim(),
      });

      // 3. Trace locale de l'annulation : rien n'est transmis à MyCareNet, le
      // statut reste donc PENDING. L'annulation est déjà acquise à ce stade.
      try {
        const user = await base44.auth.me();
        await base44.entities.MyCareNetTransaction.create({
          patient_id: invoice.patient_id,
          transaction_type: 'EATTEST',
          status: 'PENDING',
          consultation_id: invoice.invoice_lines?.[0]?.consultation_id || '',
          mutuelle_code: invoice.oa_code || '',
          created_by: user.email,
          prestations: [{
            code_nomenclature: 'ANNULATION',
            libelle: `Annulation eAttest ${invoice.invoice_number || invoice.id.slice(0, 8)}`,
            quantite: 1,
            montant: -(invoice.total_amount || 0),
            date_prestation: invoiceDate,
          }],
        });
      } catch (error) {
        console.error('Trace d\'annulation non enregistrée:', error);
      }

      return creditNote;
    },
    onSuccess: () => {
      invalidateBilling(queryClient);
      toast.success('eAttest annulée localement, note de crédit créée', {
        description: 'Simulation : l\'annulation n\'est pas transmise à MyCareNet.',
      });
      setShowDialog(false);
      setReason('');
      onCancelled?.();
    },
    onError: (err) => {
      toast.error("L'attestation n'a pas été annulée", { description: plainError(err) });
      console.error(err);
    },
  });

  if (!canCancel) return null;

  return (
    <>
      <Button
        variant="destructive"
        size="sm"
        onClick={() => setShowDialog(true)}
        className="gap-2"
      >
        <Ban className="w-4 h-4" />
        Annuler eAttest
      </Button>

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-5 h-5" />
              Annuler l'eAttest
            </DialogTitle>
            <DialogDescription>
              Cette action annule l'attestation dans l'application et crée une note de crédit.
              L'annulation est possible car l'eAttest date d'aujourd'hui. Elle n'est pas transmise à
              MyCareNet (envoi simulé).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm space-y-1">
              <p><strong>Patient:</strong> {invoice.patient_name}</p>
              <p><strong>Montant:</strong> {formatCents(invoice.total_amount)}</p>
              <p><strong>Mutuelle:</strong> {invoice.oa_name || 'N/A'}</p>
              <p><strong>Date:</strong> {invoiceDate}</p>
              <Badge variant="outline" className="mt-1 bg-red-100 text-red-800 border-red-300">
                {invoiceStatusLabel(invoice.status)}
              </Badge>
            </div>

            <div>
              <Label className="text-sm mb-2 block">Motif d'annulation</Label>
              <Textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Erreur de code, mauvais patient, doublon..."
                className="h-20 resize-none"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>
              Garder l'attestation
            </Button>
            <Button
              variant="destructive"
              onClick={() => cancelMutation.mutate()}
              disabled={cancelMutation.isPending}
              className="gap-2"
            >
              {cancelMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Ban className="w-4 h-4" />
              )}
              Confirmer l'annulation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}