import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { 
  TrendingUp, 
  AlertTriangle,
  Clock,
  CheckCircle
} from 'lucide-react';
import { differenceInDays } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import { useI18n } from '../i18n/i18nContext';
import {
  formatDateSafe,
  getBalance,
  getCollected,
  getDueDate,
  getInvoiceLabel,
  isBillable,
  isOverdue,
  isUnpaid,
} from './invoiceUtils';
import { formatCents, formatEuros } from '@/lib/money';

export default function PaymentTracker() {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  const { data: paymentData, isLoading, isError } = useQuery({
    queryKey: ['paymentTracking'],
    queryFn: async () => {
      const allInvoices = await base44.entities.Invoice.list('-invoice_date', 1000);
      // Brouillons, annulations et notes de crédit ne sont pas du chiffre à encaisser.
      const invoices = allInvoices.filter(isBillable);

      const now = new Date();
      const paid = invoices.filter(inv => getBalance(inv) === 0);
      const overdue = invoices.filter(inv => isOverdue(inv, now));
      const pending = invoices.filter(inv => isUnpaid(inv) && !isOverdue(inv, now));

      const sumOf = (list, amount) => list.reduce((sum, inv) => sum + amount(inv), 0) / 100;
      const totalPaid = sumOf(invoices, getCollected); // acomptes compris
      const totalPending = sumOf(pending, getBalance);
      const totalOverdue = sumOf(overdue, getBalance);
      const totalRevenue = sumOf(invoices, inv => inv.total_amount || 0);

      const paymentRate = totalRevenue > 0 ? (totalPaid / totalRevenue * 100).toFixed(1) : 0;
      // Délai calculé sur les seules factures dont la date de paiement est connue
      const dated = paid.filter(inv => inv.paid_at && inv.invoice_date);
      const averagePaymentDelay = dated.length > 0
        ? dated.reduce((sum, inv) =>
            sum + Math.max(0, differenceInDays(new Date(inv.paid_at), new Date(inv.invoice_date))), 0) / dated.length
        : 0;

      return {
        totalPaid,
        totalPending,
        totalOverdue,
        totalRevenue,
        paymentRate,
        averagePaymentDelay: Math.round(averagePaymentDelay),
        paidCount: paid.length,
        pendingCount: pending.length,
        overdueCount: overdue.length,
        recentPayments: [...paid]
          .sort((a, b) => (b.paid_at || b.invoice_date || '').localeCompare(a.paid_at || a.invoice_date || ''))
          .slice(0, 5),
        urgentOverdue: overdue.filter(inv => differenceInDays(now, getDueDate(inv)) > 60)
      };
    }
  });

  if (isError) {
    return <p className="text-center py-12 text-red-600">Impossible de charger le suivi des paiements.</p>;
  }

  if (isLoading || !paymentData) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">{t('billing.loadingPayments')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600 mb-1">{t('billing.paid')}</p>
                <p className="text-2xl font-bold text-green-600">
                  {formatEuros(paymentData.totalPaid)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {paymentData.paidCount} {t('billing.invoicesWord')}
                </p>
              </div>
              <CheckCircle className="w-10 h-10 text-green-600 opacity-20" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600 mb-1">{t('billing.pending')}</p>
                <p className="text-2xl font-bold text-orange-600">
                  {formatEuros(paymentData.totalPending)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {paymentData.pendingCount} {t('billing.invoicesWord')}
                </p>
              </div>
              <Clock className="w-10 h-10 text-orange-600 opacity-20" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600 mb-1">{t('billing.overdueLabel')}</p>
                <p className="text-2xl font-bold text-red-600">
                  {formatEuros(paymentData.totalOverdue)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {paymentData.overdueCount} {t('billing.invoicesWord')}
                </p>
              </div>
              <AlertTriangle className="w-10 h-10 text-red-600 opacity-20" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600 mb-1">{t('billing.paymentRate')}</p>
                <p className="text-2xl font-bold text-blue-600">
                  {paymentData.paymentRate}%
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {t('billing.avgDelay')}: {paymentData.averagePaymentDelay}{t('chapter4.days')}
                </p>
              </div>
              <TrendingUp className="w-10 h-10 text-blue-600 opacity-20" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Progress Bar */}
      <Card>
        <CardContent className="p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-slate-600">{t('billing.paymentProgress')}</span>
              <span className="font-semibold">{paymentData.paymentRate}%</span>
            </div>
            <Progress value={parseFloat(paymentData.paymentRate)} className="h-3" />
            <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
              <span>{t('billing.collectedAmount', { amount: paymentData.totalPaid.toFixed(2) })}</span>
              <span>{t('billing.totalAmount', { amount: paymentData.totalRevenue.toFixed(2) })}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Urgent Overdue */}
      {paymentData.urgentOverdue.length > 0 && (
        <Card className="border-red-300 bg-red-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-5 h-5" />
              {t('billing.urgentOverdue', { count: paymentData.urgentOverdue.length })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {paymentData.urgentOverdue.map(inv => {
                const daysOverdue = differenceInDays(new Date(), getDueDate(inv));
                return (
                  <div key={inv.id} className="flex items-center justify-between gap-3 p-3 bg-white rounded-lg">
                    <div>
                      <p className="font-semibold">{t('billing.invoice')} {getInvoiceLabel(inv)}</p>
                      <p className="text-sm text-slate-600">
                        {inv.patient_name && `${inv.patient_name} • `}
                        {formatDateSafe(inv.invoice_date, 'dd MMM yyyy', { locale: dateLocale })}
                      </p>
                    </div>
                    <div className="text-right">
                      <Badge variant="destructive">{daysOverdue} {t('billing.daysLabel')}</Badge>
                      <p className="text-sm font-semibold mt-1">
                        {formatCents(getBalance(inv))}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Recent Payments */}
      <Card>
        <CardHeader>
          <CardTitle>{t('billing.recentPayments')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {paymentData.recentPayments.length === 0 && (
              <p className="text-center text-muted-foreground py-4">{t('billing.noPayments')}</p>
            )}
            {paymentData.recentPayments.map(inv => (
              <div key={inv.id} className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-lg">
                <div className="flex items-center gap-3">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                  <div>
                    <p className="font-semibold">{t('billing.invoice')} {getInvoiceLabel(inv)}</p>
                    <p className="text-sm text-slate-600">
                      {inv.paid_at && formatDateSafe(inv.paid_at, 'dd MMM yyyy', { locale: dateLocale })}
                    </p>
                  </div>
                </div>
                <p className="font-semibold text-green-600">
                  {formatCents(inv.total_amount)}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}