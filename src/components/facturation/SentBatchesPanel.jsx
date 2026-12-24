import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Send, CheckCircle, XCircle, Clock, Package, Loader2, AlertTriangle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fr, enUS, nl } from 'date-fns/locale';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { useI18n } from '../i18n/i18nContext';
import { formatDateSafe } from './invoiceUtils';
import RefusalExplanation from './insurerErrors/RefusalExplanation';

const formatAmount = (cents) => {
  if (!cents) return '0,00 €';
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
};

export default function SentBatchesPanel() {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;

const BATCH_STATUS = {
  PENDING: { icon: Clock, label: t('billing.pending'), color: 'bg-slate-100 text-slate-700' },
  SENDING: { icon: Loader2, label: t('billing.sending'), color: 'bg-blue-100 text-blue-700' },
  SENT: { icon: Send, label: t('billing.sent'), color: 'bg-blue-100 text-blue-700' },
  ACCEPTED: { icon: CheckCircle, label: t('billing.accepted'), color: 'bg-green-100 text-green-700' },
  PARTIAL: { icon: AlertTriangle, label: t('billing.partial'), color: 'bg-orange-100 text-orange-700' },
  REJECTED: { icon: XCircle, label: t('billing.rejected'), color: 'bg-red-100 text-red-700' },
  ERROR: { icon: XCircle, label: t('billing.error'), color: 'bg-red-100 text-red-700' },
};

const TRIGGER_LABELS = {
  manual: t('billing.manual'),
  auto_logout: t('billing.autoLogout'),
  scheduled: t('billing.scheduled'),
};
  const { data: batches = [], isLoading, isError } = useQuery({
    queryKey: ['invoice_batches'],
    queryFn: () => base44.entities.InvoiceBatch.list('-created_date', 100),
  });

  if (isLoading) {
    return <Card><CardContent className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-slate-400" /></CardContent></Card>;
  }

  if (isError) {
    return <p className="text-center py-12 text-red-600">Impossible de charger les lots.</p>;
  }

  if (batches.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="p-12 text-center">
          <Package className="w-16 h-16 mx-auto text-slate-300 mb-4" />
          <h3 className="text-lg font-semibold text-slate-700">{t('billing.noBatchesSent')}</h3>
          <p className="text-sm text-slate-500 mt-1">{t('billing.batchesWillAppear')}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <IntegrationStatusBanner service="myCareNet" />
      {batches.map(batch => {
        const status = BATCH_STATUS[batch.status] || BATCH_STATUS.PENDING;
        const StatusIcon = status.icon;

        return (
          <Card key={batch.id} className="hover:shadow-sm transition-shadow">
            <CardContent className="p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="w-10 h-10 shrink-0 bg-slate-100 rounded-lg flex items-center justify-center mt-0.5">
                    <Package className="w-5 h-5 text-slate-600" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-mono font-bold text-sm">{batch.batch_number}</span>
                      <Badge className={`${status.color} text-xs`}>
                        <StatusIcon className="w-3 h-3 mr-1" />
                        {status.label}
                      </Badge>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{batch.oa_name}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-slate-500">
                      <span>{t('billing.invoicesCount', { count: batch.invoice_count })}</span>
                      <span>•</span>
                      <span>Total: <strong>{formatAmount(batch.total_amount)}</strong></span>
                      <span>•</span>
                      <span>{t('billing.insurance')}: <strong className="text-green-700">{formatAmount(batch.insurance_total)}</strong></span>
                      {batch.trigger && (
                        <>
                          <span>•</span>
                          <Badge variant="outline" className="text-xs">{TRIGGER_LABELS[batch.trigger] || batch.trigger}</Badge>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex gap-3 pl-[52px] text-xs text-slate-500 sm:block sm:shrink-0 sm:pl-0 sm:text-right">
                  {batch.sent_at && (
                    <p>{formatDateSafe(batch.sent_at, "dd/MM/yyyy HH:mm", { locale: dateLocale })}</p>
                  )}
                  {batch.oa_code && (
                    <p className="font-mono sm:mt-1">OA: {batch.oa_code}</p>
                  )}
                </div>
              </div>
              {batch.error_message && (
                <div className="mt-2 rounded-2xl bg-red-50 px-4 py-3 text-sm">
                  <RefusalExplanation message={batch.error_message} isInternal />
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}