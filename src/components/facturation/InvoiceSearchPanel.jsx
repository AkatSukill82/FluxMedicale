import React, { useState, useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { AdaptiveTable } from '@/components/ui/adaptive-table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, AlertTriangle, XCircle, Clock, CheckCircle, Send, FileX2, Loader2 } from 'lucide-react';
import { format, subDays } from 'date-fns';
import { useI18n } from '../i18n/i18nContext';
import InvoiceDetailsModal from './InvoiceDetailsModal';
import { formatDateSafe, invoiceTypeLabel, isInsuranceError, isOverdue, isUnpaid } from './invoiceUtils';

const MAX_ROWS = 100;

export default function InvoiceSearchPanel({ invoices, patients = [], isLoading }) {
  const { t } = useI18n();

const STATUS_CONFIG = {
  DRAFT: { label: t('billing.draft'), color: 'bg-slate-100 text-slate-700', icon: FileX2 },
  PENDING: { label: t('billing.pending'), color: 'bg-blue-100 text-blue-700', icon: Clock },
  NOT_SENT: { label: t('billing.notSent'), color: 'bg-slate-100 text-slate-700', icon: FileX2 },
  SENT: { label: t('billing.sent'), color: 'bg-blue-100 text-blue-700', icon: Send },
  ERROR: { label: t('billing.error'), color: 'bg-red-100 text-red-700', icon: XCircle },
  ERROR_CORRECTED: { label: t('billing.corrected'), color: 'bg-orange-100 text-orange-700', icon: AlertTriangle },
  ACCEPTED: { label: t('billing.accepted'), color: 'bg-green-100 text-green-700', icon: CheckCircle },
  REJECTED: { label: t('billing.rejected'), color: 'bg-red-100 text-red-700', icon: XCircle },
  PAID: { label: t('billing.paid'), color: 'bg-green-100 text-green-800', icon: CheckCircle },
  PARTIAL: { label: t('billing.partial'), color: 'bg-yellow-100 text-yellow-700', icon: Clock },
  CANCELLED: { label: t('billing.cancelled'), color: 'bg-slate-100 text-slate-500', icon: FileX2 },
  CREDIT_NOTE: { label: t('billing.creditNote'), color: 'bg-orange-100 text-orange-700', icon: FileX2 },
};

const QUICK_FILTERS = [
  { id: 'unpaid', label: `${t('billing.unpaid')}`, filter: isUnpaid },
  { id: 'errors', label: `${t('billing.errors')}`, filter: isInsuranceError },
  { id: 'pending', label: `${t('billing.pendingTab')}`, filter: inv => inv.status === 'PENDING' },
  { id: 'paid', label: `${t('billing.paid')}`, filter: inv => inv.status === 'PAID' },
  { id: 'overdue', label: `${t('billing.overdue')}`, filter: inv => isOverdue(inv) },
];

const formatAmount = (cents) => {
  if (!cents) return '0,00 €';
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
};

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [periodFilter, setPeriodFilter] = useState('30');
  const [activeQuickFilter, setActiveQuickFilter] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  // La période s'applique aussi aux compteurs des filtres rapides : le nombre
  // affiché sur un bouton est celui des lignes qu'il fait apparaître.
  const periodInvoices = useMemo(() => {
    if (periodFilter === 'all') return invoices;
    const today = format(new Date(), 'yyyy-MM-dd');
    if (periodFilter === 'today') return invoices.filter(inv => inv.invoice_date?.slice(0, 10) === today);
    const start = format(subDays(new Date(), parseInt(periodFilter)), 'yyyy-MM-dd');
    return invoices.filter(inv => inv.invoice_date >= start);
  }, [invoices, periodFilter]);

  const filtered = useMemo(() => {
    let result = [...periodInvoices];

    // Status
    if (statusFilter !== 'ALL') {
      result = result.filter(inv => inv.status === statusFilter);
    }

    // Quick filter
    if (activeQuickFilter) {
      const qf = QUICK_FILTERS.find(f => f.id === activeQuickFilter);
      if (qf) result = result.filter(qf.filter);
    }

    // Search
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      result = result.filter(inv =>
        (inv.patient_name || '').toLowerCase().includes(term) ||
        (inv.id || '').toLowerCase().includes(term) ||
        (inv.oa_name || '').toLowerCase().includes(term) ||
        (inv.invoice_number || '').toLowerCase().includes(term)
      );
    }

    return result.sort((a, b) => (b.invoice_date || '').localeCompare(a.invoice_date || ''));
  // QUICK_FILTERS ne dépend que de la langue : ses prédicats sont constants.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodInvoices, searchTerm, statusFilter, activeQuickFilter]);

  const totalFiltered = filtered.reduce((s, i) => s + (i.total_amount || 0), 0);

  if (isLoading) {
    return <Card><CardContent className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-slate-400" /></CardContent></Card>;
  }

  return (
    <div className="space-y-4">
      {/* Quick filters */}
      <div className="flex flex-wrap gap-2">
        {QUICK_FILTERS.map(qf => (
          <Button
            key={qf.id}
            variant={activeQuickFilter === qf.id ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveQuickFilter(activeQuickFilter === qf.id ? null : qf.id)}
          >
            {qf.label}
            <Badge variant="secondary" className="ml-1.5 text-xs">
              {periodInvoices.filter(qf.filter).length}
            </Badge>
          </Button>
        ))}
      </div>

      {/* Search & filters */}
      <Card>
        <CardContent className="p-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                placeholder={t('billing.searchPlaceholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('billing.allStatuses')}</SelectItem>
                {Object.entries(STATUS_CONFIG).map(([value, config]) => (
                  <SelectItem key={value} value={value}>{config.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={periodFilter} onValueChange={setPeriodFilter}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="today">{t('billing.today')}</SelectItem>
                <SelectItem value="7">{t('billing.7days')}</SelectItem>
                <SelectItem value="30">{t('billing.30days')}</SelectItem>
                <SelectItem value="90">{t('billing.3months')}</SelectItem>
                <SelectItem value="all">{t('billing.everything')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Results summary */}
      <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
        <span>
          {t('billing.resultsCount', { count: filtered.length })}
          {filtered.length > MAX_ROWS && ` (les ${MAX_ROWS} premiers sont affichés)`}
        </span>
        <span>Total: <strong>{formatAmount(totalFiltered)}</strong></span>
      </div>

      {/* Results table */}
      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-12 text-center">
            <Search className="w-12 h-12 mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500">{t('billing.noResults')}</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <AdaptiveTable className="w-full">
              <thead>
                <tr className="border-b bg-slate-50">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-600">{t('billing.date')}</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-600">{t('billing.patient')}</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-600">{t('billing.mutuelle')}</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-600">{t('billing.type')}</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-600">{t('common.status')}</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-slate-600">{t('billing.amount')}</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-slate-600">{t('billing.batch')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, MAX_ROWS).map(inv => {
                  const sc = STATUS_CONFIG[inv.status] || STATUS_CONFIG.DRAFT;
                  return (
                    <tr
                      key={inv.id}
                      onClick={() => setSelectedInvoice(inv)}
                      className="cursor-pointer border-b border-slate-100 hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-2.5 px-4 text-sm">{formatDateSafe(inv.invoice_date, 'dd/MM/yy')}</td>
                      <td className="py-2.5 px-4 text-sm font-medium">
                        <button type="button" className="text-left hover:underline" title="Voir la facture">
                          {inv.patient_name || 'N/A'}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-sm text-slate-600">{inv.oa_name || '-'}</td>
                      <td className="py-2.5 px-4"><Badge variant="outline" className="text-xs">{invoiceTypeLabel(inv.type)}</Badge></td>
                      <td className="py-2.5 px-4"><Badge className={`${sc.color} text-xs`}>{sc.label}</Badge></td>
                      <td className="py-2.5 px-4 text-sm font-semibold text-right">{formatAmount(inv.total_amount)}</td>
                      <td className="py-2.5 px-4 text-xs font-mono text-right text-slate-500">{inv.batch_id ? inv.batch_id.slice(0, 8) : '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </AdaptiveTable>
          </CardContent>
        </Card>
      )}

      {selectedInvoice && (
        <InvoiceDetailsModal
          invoice={selectedInvoice}
          patient={patients.find(p => p.id === selectedInvoice.patient_id) || null}
          isOpen={!!selectedInvoice}
          onClose={() => setSelectedInvoice(null)}
        />
      )}
    </div>
  );
}