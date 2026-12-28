import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend
} from 'recharts';
import { TrendingUp, PieChart as PieChartIcon, BarChart3 } from 'lucide-react';
import { format, startOfMonth, subMonths } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { STATUT_LABELS, formatEuros, getExpected, getReceived, getRemaining, isAwaitingPayment } from './tiersPayantUtils';

const COLORS = ['var(--graphe-violet)', 'var(--graphe-vert)', 'var(--graphe-or)', 'var(--graphe-rouge)', 'var(--graphe-prune)', 'var(--graphe-rose)'];

/** Un paiement partiel est aussi un montant reçu. */
const hasReceipt = (f) => ['payee', 'partielle'].includes(f.statut);

export default function TiersPayantStats({ factures }) {
  // Stats par statut
  const statsByStatus = factures.reduce((acc, f) => {
    const statut = f.statut || 'brouillon';
    acc[statut] = (acc[statut] || 0) + 1;
    return acc;
  }, {});

  const statusData = Object.entries(statsByStatus).map(([statut, value]) => ({
    name: STATUT_LABELS[statut] || statut,
    value
  }));

  // Stats par mutuelle
  const statsByMutuelle = factures.reduce((acc, f) => {
    const key = f.mutuelle_nom || f.mutuelle_code || 'Autre';
    if (!acc[key]) {
      acc[key] = { count: 0, total: 0, paye: 0 };
    }
    acc[key].count++;
    acc[key].total += getExpected(f);
    if (hasReceipt(f)) acc[key].paye += getReceived(f);
    return acc;
  }, {});

  const mutuelleData = Object.entries(statsByMutuelle)
    .map(([name, data]) => ({
      name: name.length > 15 ? name.substring(0, 15) + '...' : name,
      total: data.total,
      paye: data.paye,
      count: data.count
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  // Evolution mensuelle (6 derniers mois)
  const monthlyData = [];
  for (let i = 5; i >= 0; i--) {
    const monthDate = subMonths(startOfMonth(new Date()), i);
    const monthKey = format(monthDate, 'yyyy-MM');
    const monthFactures = factures.filter(f => f.date_facturation?.startsWith(monthKey));

    monthlyData.push({
      month: format(monthDate, 'MMM yy', { locale: dateLocale }),
      envoye: monthFactures.filter(f => f.statut !== 'brouillon').reduce((s, f) => s + getExpected(f), 0),
      recu: monthFactures.filter(hasReceipt).reduce((s, f) => s + getReceived(f), 0),
      count: monthFactures.length
    });
  }

  // Calculs globaux
  const totalEnvoye = factures.filter(f => f.statut !== 'brouillon').reduce((s, f) => s + getExpected(f), 0);
  const totalRecu = factures.filter(hasReceipt).reduce((s, f) => s + getReceived(f), 0);
  const totalEnAttente = factures.filter(isAwaitingPayment).reduce((s, f) => s + getRemaining(f), 0);
  const tauxRecouvrement = totalEnvoye > 0 ? (totalRecu / totalEnvoye * 100) : 0;

  if (factures.length === 0) {
    return <p className="py-12 text-center text-muted-foreground">Aucune facture tiers payant à analyser</p>;
  }

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Total envoyé</p>
            <p className="text-2xl font-bold text-blue-600">{formatEuros(totalEnvoye)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Total reçu</p>
            <p className="text-2xl font-bold text-emerald-600">{formatEuros(totalRecu)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">En attente</p>
            <p className="text-2xl font-bold text-orange-600">{formatEuros(totalEnAttente)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Taux recouvrement</p>
            <p className="text-2xl font-bold text-purple-600">{tauxRecouvrement.toFixed(1)}%</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Répartition par statut */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PieChartIcon className="w-4 h-4" />
              Répartition par statut
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    fill="var(--graphe-violet)"
                    paddingAngle={5}
                    dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    {statusData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Par mutuelle */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="w-4 h-4" />
              Montants par mutuelle
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mutuelleData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" tickFormatter={(v) => `${v}€`} />
                  <YAxis type="category" dataKey="name" width={100} fontSize={11} />
                  <Tooltip formatter={(v) => `${formatEuros(v)}`} />
                  <Bar dataKey="total" fill="var(--graphe-violet)" name="Total facturé" />
                  <Bar dataKey="paye" fill="var(--graphe-vert)" name="Payé" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Evolution mensuelle */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="w-4 h-4" />
            Évolution mensuelle (6 derniers mois)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis tickFormatter={(v) => `${v}€`} />
                <Tooltip formatter={(v) => `${formatEuros(v)}`} />
                <Legend />
                <Line 
                  type="monotone" 
                  dataKey="envoye" 
                  stroke="var(--graphe-violet)" 
                  strokeWidth={2}
                  name="Facturé" 
                />
                <Line 
                  type="monotone" 
                  dataKey="recu" 
                  stroke="var(--graphe-vert)" 
                  strokeWidth={2}
                  name="Reçu" 
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}