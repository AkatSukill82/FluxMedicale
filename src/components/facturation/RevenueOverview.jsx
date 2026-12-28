import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Euro,
  Clock,
  AlertTriangle,
  CheckCircle,
  ArrowUpRight,
  ArrowDownRight,
  Loader2,
  PieChart,
  BarChart3
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart as RechartsPie,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend
} from 'recharts';
import { format, subMonths, eachMonthOfInterval } from 'date-fns';
import { useI18n } from '../i18n/i18nContext';
import { getBalance, getCollected, isBillable, isOverdue, isUnpaid } from './invoiceUtils';
import { formatEuros } from '@/lib/money';
import { dateLocale } from '@/i18n/dateLocale';

export default function RevenueOverview() {
  const { t, locale } = useI18n();
  const [period, setPeriod] = useState('6');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['revenueOverview', period, locale],
    queryFn: async () => {
      const [allInvoices, payments] = await Promise.all([
        base44.entities.Invoice.list('-invoice_date', 2000),
        base44.entities.Payment.list('-payment_date', 2000)
      ]);

      const now = new Date();
      const startDate = subMonths(now, parseInt(period));
      const startDay = format(startDate, 'yyyy-MM-dd');
      
      // Brouillons, annulations et notes de crédit exclus : une facture annulée
      // et sa note de crédit se neutralisent.
      const invoices = allInvoices.filter(inv => isBillable(inv) && inv.invoice_date);

      // Filtrer par période (dates « yyyy-MM-dd », comparables en texte)
      const periodInvoices = invoices.filter(inv => inv.invoice_date >= startDay);
      const periodPayments = payments.filter(p => p.payment_date >= startDay);

      // Calculs de base
      const totalBilled = periodInvoices.reduce((sum, inv) => sum + (inv.total_amount || 0), 0);
      const totalCollected = periodInvoices.reduce((sum, inv) => sum + getCollected(inv), 0);

      // « En attente » (non échu) et « en retard » sont disjoints : leur somme
      // est le total des créances.
      const overdueInvoices = periodInvoices.filter(inv => isOverdue(inv, now));
      const pendingInvoices = periodInvoices.filter(inv => isUnpaid(inv) && !isOverdue(inv, now));
      const totalPending = pendingInvoices.reduce((sum, inv) => sum + getBalance(inv), 0);
      const totalOverdue = overdueInvoices.reduce((sum, inv) => sum + getBalance(inv), 0);

      // Données mensuelles pour le graphique
      const months = eachMonthOfInterval({ start: startDate, end: now });
      const monthlyData = months.map(month => {
        const monthKey = format(month, 'yyyy-MM');
        const monthInvoices = periodInvoices.filter(inv => inv.invoice_date.startsWith(monthKey));
        const monthPayments = periodPayments.filter(p => p.payment_date.startsWith(monthKey));

        return {
          month: format(month, 'MMM yy', { locale: dateLocale }),
          fullMonth: format(month, 'MMMM yyyy', { locale: dateLocale }),
          billed: monthInvoices.reduce((sum, inv) => sum + (inv.total_amount || 0), 0) / 100,
          collected: monthPayments.reduce((sum, p) =>
            sum + (p.payment_type === 'REFUND' ? -Math.abs(p.amount || 0) : (p.amount || 0)), 0) / 100,
          invoiceCount: monthInvoices.length
        };
      });

      // Répartition par statut de paiement : chaque facture n'est comptée qu'une fois
      const statusData = [
        { name: t('billing.paidLabel'), value: periodInvoices.filter(inv => !isUnpaid(inv)).length, color: 'var(--graphe-vert)' },
        { name: t('billing.partialLabel'), value: pendingInvoices.filter(inv => getCollected(inv) > 0).length, color: 'var(--graphe-or)' },
        { name: t('billing.pending'), value: pendingInvoices.filter(inv => getCollected(inv) === 0).length, color: 'var(--graphe-violet)' },
        { name: t('billing.overdueLabel'), value: overdueInvoices.length, color: 'var(--graphe-rouge)' },
      ].filter(s => s.value > 0);

      // Répartition par type
      const typeData = [
        { name: 'eFact', value: periodInvoices.filter(inv => inv.type === 'EFACT').reduce((s, i) => s + (i.total_amount || 0), 0) / 100 },
        { name: 'eAttest', value: periodInvoices.filter(inv => inv.type === 'EATTEST').reduce((s, i) => s + (i.total_amount || 0), 0) / 100 },
        { name: 'Standard', value: periodInvoices.filter(inv => inv.type === 'STANDARD').reduce((s, i) => s + (i.total_amount || 0), 0) / 100 },
        { name: t('billing.paperType'), value: periodInvoices.filter(inv => inv.type === 'PAPER').reduce((s, i) => s + (i.total_amount || 0), 0) / 100 },
      ].filter(t => t.value > 0);

      // Comparaison avec période précédente
      const prevStartDay = format(subMonths(startDate, parseInt(period)), 'yyyy-MM-dd');
      const prevInvoices = invoices.filter(inv => inv.invoice_date >= prevStartDay && inv.invoice_date < startDay);
      const prevTotal = prevInvoices.reduce((sum, inv) => sum + (inv.total_amount || 0), 0);
      // null : pas de période précédente à laquelle se comparer
      const growth = prevTotal > 0 ? ((totalBilled - prevTotal) / prevTotal) * 100 : null;

      return {
        totalBilled: totalBilled / 100,
        totalCollected: totalCollected / 100,
        totalPending: totalPending / 100,
        totalOverdue: totalOverdue / 100,
        overdueCount: overdueInvoices.length,
        pendingCount: pendingInvoices.length,
        invoiceCount: periodInvoices.length,
        collectionRate: totalBilled > 0 ? (totalCollected / totalBilled) * 100 : 0,
        growth,
        monthlyData,
        statusData,
        typeData,
        avgInvoiceAmount: periodInvoices.length > 0 ? (totalBilled / 100) / periodInvoices.length : 0
      };
    }
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (isError) {
    return <p className="text-center py-12 text-red-600">Impossible de charger les revenus.</p>;
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Sélecteur de période */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{t('billing.revenueOverview')}</h2>
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="3">{t('billing.last3months')}</SelectItem>
            <SelectItem value="6">{t('billing.last6months')}</SelectItem>
            <SelectItem value="12">{t('billing.last12months')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* KPIs principaux */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">{t('billing.billed')}</p>
                <p className="text-3xl font-bold mt-1">{formatEuros(data.totalBilled)}</p>
                {data.growth !== null && <div className="flex items-center gap-1 mt-2">
                  {data.growth >= 0 ? (
                    <ArrowUpRight className="w-4 h-4 text-green-600" />
                  ) : (
                    <ArrowDownRight className="w-4 h-4 text-red-600" />
                  )}
                  <span className={`text-sm ${data.growth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {Math.abs(data.growth).toFixed(1)}%
                  </span>
                  <span className="text-xs text-muted-foreground">{t('billing.vsPrevPeriod')}</span>
                </div>}
              </div>
              <div className="w-12 h-12 shrink-0 rounded-xl bg-blue-100 flex items-center justify-center">
                <Euro className="w-6 h-6 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">{t('billing.collected')}</p>
                <p className="text-3xl font-bold mt-1 text-green-600">{formatEuros(data.totalCollected)}</p>
                <p className="text-sm text-muted-foreground mt-2">
                  {t('billing.rate')}: <span className="font-semibold">{data.collectionRate.toFixed(1)}%</span>
                </p>
              </div>
              <div className="w-12 h-12 shrink-0 rounded-xl bg-green-100 flex items-center justify-center">
                <CheckCircle className="w-6 h-6 text-green-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">{t('billing.pending')}</p>
                <p className="text-3xl font-bold mt-1 text-amber-600">{formatEuros(data.totalPending)}</p>
                <p className="text-sm text-muted-foreground mt-2">
                  {data.pendingCount} {t('billing.invoicesWord')}
                </p>
              </div>
              <div className="w-12 h-12 shrink-0 rounded-xl bg-amber-100 flex items-center justify-center">
                <Clock className="w-6 h-6 text-amber-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className={data.overdueCount > 0 ? 'border-red-200' : ''}>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">{t('billing.unpaidAmount')}</p>
                <p className="text-3xl font-bold mt-1 text-red-600">{formatEuros(data.totalOverdue)}</p>
                <p className="text-sm text-muted-foreground mt-2">
                  {t('billing.invoicesOverdue', { count: data.overdueCount })}
                </p>
              </div>
              <div className="w-12 h-12 shrink-0 rounded-xl bg-red-100 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-red-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Graphiques */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Évolution mensuelle */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5" />
              {t('billing.monthlyEvolution')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={data.monthlyData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip 
                  formatter={(value) => [`${formatEuros(value)}`]}
                  labelFormatter={(label) => data.monthlyData.find(m => m.month === label)?.fullMonth}
                />
                <Legend />
                <Area 
                  type="monotone" 
                  dataKey="billed" 
                  name={t('billing.billed')}
                  stroke="var(--graphe-violet)" 
                  fill="var(--graphe-violet)" 
                  fillOpacity={0.2}
                />
                <Area 
                  type="monotone" 
                  dataKey="collected" 
                  name={t('billing.collected')}
                  stroke="var(--graphe-vert)" 
                  fill="var(--graphe-vert)" 
                  fillOpacity={0.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Répartition par statut */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PieChart className="w-5 h-5" />
              {t('billing.invoiceDistribution')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <RechartsPie>
                <Pie
                  data={data.statusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {data.statusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </RechartsPie>
            </ResponsiveContainer>
            <div className="flex flex-wrap gap-2 justify-center mt-4">
              {data.statusData.map((item, i) => (
                <Badge 
                  key={i} 
                  variant="outline"
                  style={{ borderColor: item.color, color: item.color }}
                >
                  {item.name}: {item.value}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Répartition par type et stats */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t('billing.billingTypeDistribution')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={data.typeData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" />
                <YAxis type="category" dataKey="name" />
                <Tooltip formatter={(value) => [`${formatEuros(value)}`]} />
                <Bar dataKey="value" fill="var(--graphe-violet)" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('billing.keyStats')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                <span className="text-muted-foreground">{t('billing.invoiceCountLabel')}</span>
                <span className="font-bold text-lg">{data.invoiceCount}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                <span className="text-muted-foreground">{t('billing.avgAmount')}</span>
                <span className="font-bold text-lg">{formatEuros(data.avgInvoiceAmount)}</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                <span className="text-muted-foreground">{t('billing.recoveryRate')}</span>
                <span className="font-bold text-lg text-green-600">{data.collectionRate.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                <span className="text-muted-foreground">{t('billing.totalReceivables')}</span>
                <span className="font-bold text-lg text-amber-600">{formatEuros(data.totalPending + data.totalOverdue)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}