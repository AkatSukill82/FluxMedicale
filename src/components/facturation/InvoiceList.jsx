import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { recordPatientAccess } from '@/lib/auditLog';
import InvoiceDetailsModal from './InvoiceDetailsModal';
import PaidDialog from './PaidDialog';
import {
  formatCents, formatDateSafe, getBalance, getPatientDue, isInsuranceError, isOverdue, useBillingAccess,
} from './invoiceUtils';
import { useInvoiceAuthors } from './useInvoiceAuthors';

const VOID = { DRAFT: 'Brouillon', CANCELLED: 'Annulée', CREDIT_NOTE: 'Note de crédit' };

/** Où en est l'attestation, en mots de tous les jours. */
export const describeInvoice = (invoice) => {
  if (VOID[invoice.status]) return { label: VOID[invoice.status], color: 'bg-secondary text-muted-foreground' };
  if (isInsuranceError(invoice)) return { label: 'Refusée par la mutuelle', color: 'bg-red-100 text-red-800' };
  const due = getPatientDue(invoice);
  if (due > 0) {
    return isOverdue(invoice)
      ? { label: `En retard, reste ${formatCents(due)}`, color: 'bg-red-100 text-red-800' }
      : { label: `Reste ${formatCents(due)}`, color: 'bg-orange-100 text-orange-800' };
  }
  const insurance = getBalance(invoice);
  if (insurance > 0) return { label: `Mutuelle : ${formatCents(insurance)}`, color: 'bg-blue-100 text-blue-800' };
  return { label: 'Payée', color: 'bg-green-100 text-green-800' };
};

export const servicesOf = (invoice) => (invoice.invoice_lines || []).map((line) => line.description).filter(Boolean).join(', ');

/**
 * Attestations, une par ligne : pour qui, quoi, combien, et si c'est payé.
 *
 * @param {boolean} [withPatient]  affiche le nom du patient (hors de son dossier)
 * @param {(patientId: string) => object} [getPatient]
 */
export default function InvoiceList({ invoices, getPatient, withPatient = false }) {
  const { canCreate } = useBillingAccess();
  const [opened, setOpened] = useState(null);
  const [paying, setPaying] = useState(null);
  const open = (invoice) => {
    setOpened(invoice);
    // Dans le dossier, l'ouverture du patient est déjà notée.
    if (withPatient && invoice.patient_id) recordPatientAccess({ patientId: invoice.patient_id, action: 'VIEW', resourceType: 'Attestation', resourceId: invoice.id });
  };
  const hasUnpaid = invoices.some((invoice) => getPatientDue(invoice) > 0);
  // Secrétariat qui facture pour plusieurs médecins.
  const authorsOf = useInvoiceAuthors();
  const hasSeveralDoctors = new Set(invoices.map((invoice) => authorsOf(invoice).doctor)).size > 1;

  return (
    <>
      <ul className="divide-y rounded-2xl border bg-card">
        {invoices.map((invoice) => {
          const state = describeInvoice(invoice);
          const services = servicesOf(invoice);
          const { doctor, creator } = authorsOf(invoice);
          return (
            <li key={invoice.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 sm:flex">
              <button
                type="button" onClick={() => open(invoice)}
                className="min-w-0 flex-1 rounded text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="block break-words font-medium">{withPatient ? invoice.patient_name || 'Patient' : services || 'Attestation'}</span>
                <span className="tabular block text-sm text-muted-foreground">
                  {[formatDateSafe(invoice.invoice_date), withPatient && services, hasSeveralDoctors && doctor].filter(Boolean).join(', ')}
                  {creator && creator !== doctor && <>, <span>{`créée par ${creator}`}</span></>}
                </span>
              </button>
              <Badge className={cn('justify-self-start max-sm:order-3', state.color)}>{state.label}</Badge>
              <span className="tabular text-right font-semibold sm:w-20">{formatCents(invoice.total_amount)}</span>
              {/* La place du bouton est gardée : les montants restent alignés. */}
              {canCreate && hasUnpaid && (
                <span className={getPatientDue(invoice) > 0 ? 'w-16 text-right max-sm:order-4' : 'w-16 max-sm:hidden'}>
                  {getPatientDue(invoice) > 0 && (
                    <Button size="sm" variant="outline" aria-label={`Noter le paiement de ${invoice.patient_name || 'ce patient'}`} onClick={() => setPaying(invoice)}>Payé</Button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {paying && <PaidDialog invoice={paying} onClose={() => setPaying(null)} />}
      {opened && <InvoiceDetailsModal isOpen invoice={opened} patient={getPatient?.(opened.patient_id) || null} onClose={() => setOpened(null)} />}
    </>
  );
}
