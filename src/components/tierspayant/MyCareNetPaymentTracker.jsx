import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  Send, CheckCircle, Clock, XCircle, ArrowRight, Loader2
} from 'lucide-react';
import { differenceInDays, subDays } from 'date-fns';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { formatDateSafe, getBalance, isBillable, isInsuranceError } from '@/components/facturation/invoiceUtils';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';
import { formatEuros } from '@/lib/money';

const STATUS_FLOW = [
  { key: 'PENDING', label: 'En file', color: 'var(--graphe-gris)', icon: Clock },
  { key: 'SENT', label: 'Envoyé', color: 'var(--graphe-violet)', icon: Send },
  { key: 'ACCEPTED', label: 'Accepté', color: 'var(--graphe-vert)', icon: CheckCircle },
  { key: 'PAID', label: 'Payé', color: 'var(--graphe-foret)', icon: CheckCircle },
];

const STATUS_LABELS = {
  PENDING: 'En file', NOT_SENT: 'Non envoyé', SENT: 'Envoyé', ACCEPTED: 'Accepté', PAID: 'Payé',
  PARTIAL: 'Partiel', ERROR: 'Erreur', ERROR_CORRECTED: 'Corrigé', REJECTED: 'Refusé'
};

/** Étape du suivi : chaque facture est comptée une seule fois. */
const getStage = (inv) => {
  if (isInsuranceError(inv)) return 'ERROR';
  if (inv.status === 'PAID') return 'PAID';
  if (['PENDING', 'NOT_SENT', 'ERROR_CORRECTED'].includes(inv.status)) return 'PENDING';
  if (getBalance(inv) === 0) return 'PAID';
  return inv.status === 'SENT' ? 'SENT' : 'ACCEPTED';
};

export default function MyCareNetPaymentTracker() {
  const { data: invoices = [], isLoading, isError } = useQuery({
    queryKey: ['mycarenet_tracking_invoices'],
    queryFn: () => base44.entities.Invoice.list('-invoice_date', 1000)
  });

  // eFact/eAttest seulement, hors brouillons, annulations et notes de crédit
  const efactInvoices = useMemo(() => {
    return invoices
      .filter(i => ['EFACT', 'EATTEST'].includes(i.type) && isBillable(i))
      .map(i => ({ ...i, stage: getStage(i) }));
  }, [invoices]);

  // Pipeline summary
  const pipeline = useMemo(() => {
    const counts = { PENDING: 0, SENT: 0, ACCEPTED: 0, PAID: 0, ERROR: 0 };
    const amounts = { PENDING: 0, SENT: 0, ACCEPTED: 0, PAID: 0, ERROR: 0 };
    efactInvoices.forEach(inv => {
      counts[inv.stage] += 1;
      amounts[inv.stage] += inv.total_amount || 0;
    });
    return { counts, amounts };
  }, [efactInvoices]);

  // Recent activity (last 30 days)
  const recentActivity = useMemo(() => {
    const cutoff = subDays(new Date(), 30);
    return efactInvoices
      .filter(i => i.sent_at && new Date(i.sent_at) >= cutoff)
      .sort((a, b) => (b.sent_at || '').localeCompare(a.sent_at || ''))
      .slice(0, 20);
  }, [efactInvoices]);

  // Average processing time
  const avgProcessingDays = useMemo(() => {
    // Seules les factures dont la date de paiement est connue : updated_date
    // change à chaque modification et ne mesure pas un délai.
    const processed = efactInvoices.filter(i => i.sent_at && i.paid_at && i.paid_at >= i.sent_at);
    if (processed.length === 0) return null;
    const totalDays = processed.reduce((sum, i) =>
      sum + differenceInDays(new Date(i.paid_at), new Date(i.sent_at)), 0);
    return Math.round(totalDays / processed.length);
  }, [efactInvoices]);

  // Group by mutuelle for chart
  const mutuelleChart = useMemo(() => {
    const groups = {};
    efactInvoices.forEach(inv => {
      const key = inv.oa_name || inv.oa_code || 'Autre';
      if (!groups[key]) groups[key] = { name: key, sent: 0, accepted: 0, paid: 0, error: 0 };
      const serie = { PENDING: 'sent', SENT: 'sent', ACCEPTED: 'accepted', PAID: 'paid', ERROR: 'error' }[inv.stage];
      groups[key][serie] += (inv.total_amount || 0) / 100;
    });
    return Object.values(groups).sort((a, b) => (b.sent + b.accepted + b.paid) - (a.sent + a.accepted + a.paid)).slice(0, 8);
  }, [efactInvoices]);

  const formatAmount = (cents) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;

  if (isLoading) {
    return <Card><CardContent className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-slate-400" /></CardContent></Card>;
  }

  if (isError) {
    return <p className="py-12 text-center text-red-600">Impossible de charger le suivi MyCareNet.</p>;
  }

  return (
    <div className="space-y-4">
      <IntegrationStatusBanner service="myCareNet" />

      {/* Pipeline visualization */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Send className="w-4 h-4 text-blue-600" />
            Pipeline MyCareNet — Suivi des paiements
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2 py-4 sm:grid-cols-3 lg:flex lg:items-center lg:justify-between">
            {STATUS_FLOW.map((step, i) => {
              const Icon = step.icon;
              const count = pipeline.counts[step.key] || 0;
              const amount = pipeline.amounts[step.key] || 0;
              return (
                <React.Fragment key={step.key}>
                  {i > 0 && <ArrowRight className="hidden w-5 h-5 text-slate-300 shrink-0 lg:block" />}
                  <div className="flex-1 rounded-xl p-3 text-center" style={{ backgroundColor: `color-mix(in srgb, ${step.color} 8%, transparent)`, borderColor: `color-mix(in srgb, ${step.color} 25%, transparent)`, borderWidth: '1px' }}>
                    <Icon className="w-5 h-5 mx-auto mb-1" style={{ color: step.color }} />
                    <p className="text-xs font-medium text-slate-600">{step.label}</p>
                    <p className="text-xl font-bold" style={{ color: step.color }}>{count}</p>
                    <p className="text-xs text-slate-500">{formatAmount(amount)}</p>
                  </div>
                </React.Fragment>
              );
            })}

            {/* Errors */}
            {pipeline.counts.ERROR > 0 && (
              <>
                <div className="hidden h-16 w-px bg-slate-200 lg:block" />
                <div className="flex-1 rounded-xl p-3 text-center bg-red-50 border border-red-200">
                  <XCircle className="w-5 h-5 mx-auto mb-1 text-red-500" />
                  <p className="text-xs font-medium text-slate-600">Erreurs</p>
                  <p className="text-xl font-bold text-red-600">
                    {pipeline.counts.ERROR}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatAmount(pipeline.amounts.ERROR)}
                  </p>
                </div>
              </>
            )}
          </div>

          {avgProcessingDays !== null && (
            <p className="text-xs text-center text-slate-500 mt-2">
              Délai moyen entre envoi et paiement: <strong>{avgProcessingDays} jours</strong>
            </p>
          )}
        </CardContent>
      </Card>

      {/* Chart by mutuelle */}
      {mutuelleChart.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Montants par mutuelle (€)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mutuelleChart} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" tickFormatter={v => `${v}€`} />
                  <YAxis type="category" dataKey="name" width={100} fontSize={11} />
                  <Tooltip formatter={v => `${formatEuros(v)}`} />
                  <Bar dataKey="paid" stackId="a" fill="var(--graphe-foret)" name="Payé" />
                  <Bar dataKey="accepted" stackId="a" fill="var(--graphe-vert)" name="Accepté" />
                  <Bar dataKey="sent" stackId="a" fill="var(--graphe-violet)" name="En file ou envoyé" />
                  <Bar dataKey="error" stackId="a" fill="var(--graphe-rouge)" name="Erreur" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Recent activity */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Activité récente (30 jours)</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {recentActivity.length === 0 ? (
            <p className="text-center text-slate-500 py-8">Aucune activité récente</p>
          ) : (
            <div className="divide-y">
              {recentActivity.map(inv => {
                const statusColors = {
                  PENDING: 'bg-slate-100 text-slate-700',
                  SENT: 'bg-blue-100 text-blue-700',
                  ACCEPTED: 'bg-green-100 text-green-700',
                  PAID: 'bg-emerald-100 text-emerald-800',
                  ERROR: 'bg-red-100 text-red-700',
                  REJECTED: 'bg-red-100 text-red-700'
                };
                return (
                  <div key={inv.id} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50">
                    <div className="flex items-center gap-3">
                      <div>
                        <p className="text-sm font-medium">{inv.patient_name || 'Patient'}</p>
                        <p className="text-xs text-slate-500">{inv.oa_name || inv.oa_code || '-'}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Badge className={`text-xs ${statusColors[inv.status] || 'bg-slate-100 text-slate-700'}`}>
                        {STATUS_LABELS[inv.status] || inv.status}
                      </Badge>
                      <span className="font-semibold text-sm">{formatAmount(inv.total_amount || 0)}</span>
                      <span className="text-xs text-slate-500">
                        {formatDateSafe(inv.sent_at, 'dd/MM')}
                      </span>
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