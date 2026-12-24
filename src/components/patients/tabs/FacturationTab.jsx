import React, { useState } from 'react';
import { fileOf, openPatientFile } from '../../documents/fileAddress';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  CreditCard,
  Download,
  Send,
  FileText,
  Filter,
  Loader2
} from 'lucide-react';
import { format } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import PaymentHistory from '../../facturation/PaymentHistory';
import { useI18n } from '../../i18n/i18nContext';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCents } from '@/lib/money';

// Les montants des factures sont stockés en centimes
const formatEuros = (cents) => `${formatCents(cents)}`;

const STATUS_CONFIG = {
  DRAFT: { key: 'billing.draft', color: 'bg-slate-100 text-slate-800' },
  PENDING: { key: 'billing.pending', color: 'bg-yellow-100 text-yellow-800' },
  NOT_SENT: { key: 'billing.notSent', color: 'bg-yellow-100 text-yellow-800' },
  SENT: { key: 'billing.sent', color: 'bg-blue-100 text-blue-800' },
  ACCEPTED: { key: 'billing.accepted', color: 'bg-green-100 text-green-800' },
  REJECTED: { key: 'billing.rejected', color: 'bg-red-100 text-red-800' },
  PARTIAL: { label: 'Paiement partiel', color: 'bg-orange-100 text-orange-800' },
  PAID: { key: 'billing.paid', color: 'bg-purple-100 text-purple-800' },
  ERROR: { label: 'Erreur', color: 'bg-red-100 text-red-800' },
  ERROR_CORRECTED: { label: 'Erreur corrigée', color: 'bg-blue-100 text-blue-800' },
  CANCELLED: { label: 'Annulée', color: 'bg-slate-100 text-slate-500' },
  CREDIT_NOTE: { key: 'billing.creditNote', color: 'bg-orange-100 text-orange-800' }
};

const TYPE_CONFIG = {
  EFACT: { label: 'eFact', color: 'bg-blue-100 text-blue-800' },
  EATTEST: { label: 'eAttest', color: 'bg-green-100 text-green-800' },
  PAPER: { key: 'billing.paper', color: 'bg-slate-100 text-slate-800' },
  STANDARD: { label: 'Standard', color: 'bg-slate-100 text-slate-800' }
};

// Factures sans valeur comptable : exclues des totaux
const VOID_STATUSES = ['CANCELLED', 'CREDIT_NOTE'];

// Cellule CSV : guillemets doublés, et formules de tableur neutralisées
const csvCell = (value) => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) && isNaN(Number(text.replace(',', '.'))) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export default function FacturationTab({ patient, onNewBilling }) {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  const [filterType, setFilterType] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const { data: invoices = [], isLoading, isError } = useQuery({
    queryKey: ['invoices', patient?.id],
    queryFn: () => base44.entities.Invoice.filter({ patient_id: patient.id }, '-invoice_date'),
    enabled: !!patient?.id
  });

  const filteredInvoices = invoices.filter(inv => {
    const typeMatch = filterType === 'ALL' || inv.type === filterType;
    const statusMatch = filterStatus === 'ALL' || inv.status === filterStatus;
    return typeMatch && statusMatch;
  });

  const countedInvoices = filteredInvoices.filter(inv => !VOID_STATUSES.includes(inv.status));
  const totalFacture = countedInvoices.reduce((sum, inv) => sum + (inv.total_amount || 0), 0);
  const totalPaye = countedInvoices.reduce((sum, inv) => sum + (
    inv.status === 'ACCEPTED' || inv.status === 'PAID' ? (inv.total_amount || 0) : (inv.amount_paid || 0)
  ), 0);
  const resteDu = totalFacture - totalPaye;

  const getLabel = (config, fallback) => (config?.key ? t(config.key) : config?.label || fallback || '—');

  const getStatusBadge = (status) => (
    <Badge className={(STATUS_CONFIG[status] || STATUS_CONFIG.DRAFT).color}>{getLabel(STATUS_CONFIG[status], status)}</Badge>
  );

  const getTypeBadge = (type) => (
    <Badge className={(TYPE_CONFIG[type] || TYPE_CONFIG.STANDARD).color}>{getLabel(TYPE_CONFIG[type], type)}</Badge>
  );

  const getPaymentLabel = (method) => {
    const labels = {
      CARD: t('billing.card'),
      CASH: t('billing.cash'),
      BANK: t('billing.transfer'),
      PAPER: t('billing.paper'),
      DOMICILIATION: 'Domiciliation',
      PAYCONIQ: 'Code QR'
    };
    return labels[method] || method || '—';
  };

  const handleExportCsv = () => {
    const toDecimal = (cents) => ((cents || 0) / 100).toFixed(2).replace('.', ',');
    const rows = [
      ['Date', 'Type', 'Statut', 'Paiement', 'OA', 'Référence', 'Montant (EUR)', 'Payé (EUR)'],
      ...filteredInvoices.map(inv => {
        const date = inv.invoice_date ? new Date(inv.invoice_date) : null;
        return [
          date && !isNaN(date.getTime()) ? format(date, 'dd/MM/yyyy') : '',
          getLabel(TYPE_CONFIG[inv.type], inv.type),
          getLabel(STATUS_CONFIG[inv.status], inv.status),
          getPaymentLabel(inv.payment_method),
          inv.oa_code,
          inv.transaction_id,
          toDecimal(inv.total_amount),
          toDecimal(inv.status === 'PAID' ? inv.total_amount : inv.amount_paid)
        ];
      })
    ];
    // BOM + point-virgule : ouverture directe dans Excel en français
    const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `factures_patient_${format(new Date(), 'yyyy-MM-dd')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {onNewBilling && (
        <div className="flex justify-end">
          <Button onClick={onNewBilling} className="gap-2">
            <CreditCard className="w-4 h-4" />
            {t('billing.newInvoice')}
          </Button>
        </div>
      )}
      {/* Historique des paiements */}
      <PaymentHistory patient={patient} />
      {/* En-tête avec totaux */}
      <Card className="bg-blue-50 border-blue-200">
        <CardContent className="p-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <div className="text-sm text-slate-600 mb-1">{t('billing.totalBilled')}</div>
              <div className="text-2xl font-bold text-slate-900">{formatEuros(totalFacture)}</div>
            </div>
            <div>
              <div className="text-sm text-slate-600 mb-1">{t('billing.totalPaid')}</div>
              <div className="text-2xl font-bold text-green-600">{formatEuros(totalPaye)}</div>
            </div>
            <div>
              <div className="text-sm text-slate-600 mb-1">{t('billing.amountDue')}</div>
              <div className="text-2xl font-bold text-orange-600">{formatEuros(resteDu)}</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Filtres */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-500" />
              <span className="text-sm font-semibold">{t('billing.filters')}:</span>
            </div>
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-32">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('billing.all')}</SelectItem>
                {Object.entries(TYPE_CONFIG).map(([value, config]) => (
                  <SelectItem key={value} value={value}>{getLabel(config)}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-32">
                <SelectValue placeholder="Statut" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('billing.all')}</SelectItem>
                {Object.entries(STATUS_CONFIG).map(([value, config]) => (
                  <SelectItem key={value} value={value}>{getLabel(config)}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              onClick={handleExportCsv}
              disabled={filteredInvoices.length === 0}
            >
              <Download className="w-4 h-4 mr-2" />
              {t('billing.exportCsv')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Tableau des factures */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5" />
            {t('billing.patientInvoices')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : isError ? (
            <p className="text-sm text-red-600 text-center py-8">Impossible de charger les factures.</p>
          ) : filteredInvoices.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>{t('billing.noInvoices')}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredInvoices.map((invoice) => {
                const invoiceDate = invoice.invoice_date ? new Date(invoice.invoice_date) : null;
                const isValidDate = invoiceDate && !isNaN(invoiceDate.getTime());
                
                return (
                  <div 
                    key={invoice.id}
                    className="flex items-center justify-between gap-3 p-4 border rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 shrink-0 bg-blue-100 rounded-lg flex items-center justify-center">
                        <CreditCard className="w-6 h-6 text-blue-600" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          {getTypeBadge(invoice.type)}
                          {getStatusBadge(invoice.status)}
                        </div>
                        <div className="text-sm text-slate-600">
                          {isValidDate 
                            ? format(invoiceDate, 'dd MMMM yyyy', { locale: dateLocale })
                            : t('consultation.dateUnavailable')
                          } •
                          {' '}{getPaymentLabel(invoice.payment_method)} •
                          OA: {invoice.oa_code || 'N/A'}
                        </div>
                        {invoice.transaction_id && (
                          <div className="text-xs text-slate-500 mt-1 font-mono">
                            {t('billing.ref')}: {invoice.transaction_id}
                          </div>
                        )}
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-lg font-bold text-slate-900">
                          {formatEuros(invoice.total_amount)}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {invoice.receipt_pdf_url && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openPatientFile(fileOf(invoice.receipt_pdf_url), { patientId: patient.id, resourceType: 'Invoice', resourceId: invoice.id })}
                            title="Ouvrir le reçu"
                            aria-label="Ouvrir le reçu"
                          >
                            <Download className="w-4 h-4" />
                          </Button>
                        )}
                        {invoice.status === 'REJECTED' && (
                          <Button variant="outline" size="sm" disabled title="Bientôt disponible">
                            <Send className="w-4 h-4 mr-2" />
                            {t('billing.resend')}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}