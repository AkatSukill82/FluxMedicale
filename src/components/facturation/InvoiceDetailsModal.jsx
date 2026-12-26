import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import InvoiceDetails from './InvoiceDetails';
import { getInvoiceLabel, invoiceStatusLabel } from './invoiceUtils';

/** Une attestation ouverte hors du dossier du patient. */
export default function InvoiceDetailsModal({ invoice, patient, isOpen, onClose }) {
  if (!invoice) return null;
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader className="pr-10 text-left">
          <DialogTitle className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><span>Facture {getInvoiceLabel(invoice)}</span> <Badge variant="outline">{invoiceStatusLabel(invoice.status)}</Badge></DialogTitle>
        </DialogHeader>
        {/* L'attestation reçue date d'avant la modification : la fenêtre se ferme avec elle. */}
        <InvoiceDetails invoice={invoice} patient={patient} onChanged={onClose} />
      </DialogContent>
    </Dialog>
  );
}
