import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Banknote, CreditCard, Landmark, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import ActionTile from '../ActionTile';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCents, getPatientDue, invalidateBilling } from './invoiceUtils';
import { recordPayment } from './recordPayment';

const METHODS = [
  { value: 'CARD', label: 'Bancontact', icon: CreditCard },
  { value: 'CASH', label: 'Espèces', icon: Banknote },
  { value: 'BANK_TRANSFER', label: 'Virement', icon: Landmark },
];

/** « Le patient a payé » : on touche le moyen de paiement, et c'est noté. */
export default function PaidDialog({ invoice, onClose }) {
  const queryClient = useQueryClient();
  const amount = getPatientDue(invoice);
  // La même référence à chaque essai : une coupure ne fait pas compter le paiement deux fois.
  const [ref] = useState(() => crypto.randomUUID());

  const payment = useMutation({
    mutationFn: (method) => recordPayment({ invoiceId: invoice.id, amountCents: amount, method, ref }),
    onSuccess: () => {
      invalidateBilling(queryClient);
      toast.success(`${formatCents(amount)} notés comme reçus`);
      onClose();
    },
    onError: (error) => toast.error("Le paiement n'a pas été noté", { description: plainError(error) }),
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !payment.isPending) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{formatCents(amount)} reçus</DialogTitle>
          <DialogDescription>{invoice.patient_name || 'Patient'}. Comment a-t-on été payé ?</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map(({ value, label, icon }) => (
            <ActionTile
              key={value} compact label={label} disabled={payment.isPending}
              icon={payment.isPending && payment.variables === value ? Loader2 : icon}
              onClick={() => payment.mutate(value)}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
