import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TaskList } from '../TaskList';
import { useI18n } from '../i18n/i18nContext';
import InvoiceDetailsModal from './InvoiceDetailsModal';
import RefusalExplanation, { RefusalSource, useInsurerErrors } from './insurerErrors/RefusalExplanation';
import { formatCents, formatDateSafe, invalidateBilling, isInsuranceError, useBillingAccess } from './invoiceUtils';
import { LoadingRows } from '@/components/Loading';

/** Attestations refusées : la raison et la correction, sans rien devoir ouvrir. */
export default function ErrorInvoicesPanel({ invoices, patients, isLoading }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { canEdit, canSend } = useBillingAccess();
  const { lib } = useInsurerErrors();
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  const errorInvoices = useMemo(() => invoices
    .filter(isInsuranceError)
    .sort((a, b) => (b.invoice_date || '').localeCompare(a.invoice_date || '')), [invoices]);

  const requeueMutation = useMutation({
    mutationFn: async (invoiceId) => {
      await base44.entities.Invoice.update(invoiceId, {
        status: 'PENDING',
        oa_error_code: null,
        oa_response: null,
        batch_id: null,
        sent_at: null
      });
    },
    onSuccess: () => {
      invalidateBilling(queryClient);
      toast.success(t('billing.requeuedSuccess'));
    },
    onError: (error) => toast.error('La facture n\'a pas pu être remise en attente', { description: plainError(error) })
  });

  if (isLoading) return <LoadingRows rows={4} label="Chargement" />;
  if (errorInvoices.length === 0) return <TaskList empty={`${t('billing.noErrorInvoices')}.`} />;

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {errorInvoices.map((invoice) => (
          <li key={invoice.id} className="space-y-3 rounded-2xl border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{invoice.patient_name || 'Patient'}</p>
                <p className="tabular break-words text-sm text-muted-foreground">
                  {[formatDateSafe(invoice.invoice_date), invoice.oa_name, invoice.invoice_number].filter(Boolean).join(', ')}
                </p>
              </div>
              {invoice.status === 'PARTIAL' && <Badge className="bg-orange-100 text-orange-800">Acceptée en partie</Badge>}
              <span className="tabular font-semibold">{formatCents(invoice.total_amount)}</span>
            </div>

            <RefusalExplanation code={invoice.oa_error_code} message={invoice.oa_response} patientId={invoice.patient_id} />

            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setSelectedInvoice(invoice)}>{canEdit ? t('billing.modify') : 'Ouvrir'}</Button>
              {canSend && (
                <Button size="sm" variant="outline" onClick={() => requeueMutation.mutate(invoice.id)} disabled={requeueMutation.isPending}>
                  {requeueMutation.isPending && requeueMutation.variables === invoice.id && <Loader2 className="animate-spin" />}
                  {t('billing.requeueInvoice')}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {lib && <RefusalSource source={lib.SOURCE} />}

      {selectedInvoice && (
        <InvoiceDetailsModal
          isOpen invoice={selectedInvoice} patient={patients?.find((p) => p.id === selectedInvoice.patient_id) || null}
          onClose={() => setSelectedInvoice(null)}
        />
      )}
    </div>
  );
}
