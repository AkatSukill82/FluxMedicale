import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell
} from 'recharts';
import { Syringe, TrendingUp } from 'lucide-react';
import { format, startOfMonth, subMonths } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';

const COLORS = ['var(--graphe-violet)', 'var(--graphe-vert)', 'var(--graphe-or)', 'var(--graphe-rouge)', 'var(--graphe-prune)', 'var(--graphe-rose)', 'var(--graphe-lavande)', 'var(--graphe-pousse)'];

const VACC_TYPE_LABELS = {
  'COVID': 'COVID-19', 'GRIPPE': 'Grippe', 'TETANOS': 'Tétanos/dTpa',
  'HEPATITE_B': 'Hépatite B', 'PNEUMOCOQUE': 'Pneumocoque', 'HPV': 'HPV', 'AUTRE': 'Autres'
};

export default function VaccinationsSection({ vaccinations, patients, showCoverage }) {
  const totalPatients = patients?.length || 0;

  const vaccStats = useMemo(() => {
    const byType = {};
    const vaccinatedIds = new Set();
    (vaccinations || []).forEach(v => {
      const type = v.vaccine_type || 'AUTRE';
      byType[type] = (byType[type] || 0) + 1;
      vaccinatedIds.add(v.patient_id);
    });
    return { byType, vaccinatedCount: vaccinatedIds.size };
  }, [vaccinations]);

  const vaccChartData = Object.entries(vaccStats.byType)
    .map(([key, value]) => ({ name: VACC_TYPE_LABELS[key] || key, value, rawType: key }))
    .sort((a, b) => b.value - a.value);

  // Coverage per type
  const coverageData = useMemo(() => {
    return vaccChartData.map(vacc => {
      const patientsVaccinated = new Set(
        (vaccinations || [])
          .filter(v => (v.vaccine_type || 'AUTRE') === vacc.rawType)
          .map(v => v.patient_id)
      ).size;
      const pct = totalPatients > 0 ? Math.round((patientsVaccinated / totalPatients) * 100) : 0;
      return { ...vacc, patients: patientsVaccinated, pct };
    });
  }, [vaccChartData, vaccinations, totalPatients]);

  // Tendance sur les 12 derniers mois calendaires, mois sans vaccination compris.
  const trendData = useMemo(() => {
    const months = {};
    (vaccinations || []).forEach(v => {
      const key = v.vaccination_date?.slice(0, 7); // yyyy-MM
      if (key) months[key] = (months[key] || 0) + 1;
    });
    const debut = startOfMonth(new Date());
    return Array.from({ length: 12 }, (_, i) => {
      const mois = subMonths(debut, 11 - i);
      return { name: format(mois, 'MMM yy', { locale: dateLocale }), value: months[format(mois, 'yyyy-MM')] || 0 };
    });
  }, [vaccinations]);

  return (
    <div className="space-y-6">
      {/* Vaccinations par type */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Syringe className="w-5 h-5 text-blue-600" />
              Vaccinations par type
              <Badge variant="secondary" className="ml-auto">{vaccinations?.length || 0} doses</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {vaccChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={vaccChartData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" fontSize={11} angle={-30} textAnchor="end" height={60} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="value" name="Doses" radius={[4, 4, 0, 0]}>
                    {vaccChartData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState text="Aucune vaccination enregistrée" />
            )}
          </CardContent>
        </Card>

        {/* Tendance vaccinale */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-green-600" />
              Tendance vaccinale (12 mois)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {trendData.some(m => m.value > 0) ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" fontSize={10} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="value" name="Vaccinations" fill="var(--graphe-vert)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState text="Aucune vaccination ces 12 derniers mois" />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Couverture vaccinale */}
      {showCoverage && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <TrendingUp className="w-5 h-5" />
              Couverture vaccinale par maladie
              <Badge variant="outline" className="ml-auto">{totalPatients} patients</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {coverageData.map((vacc, i) => (
                <div key={i}>
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <span className="text-sm font-medium">{vacc.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted-foreground">{vacc.patients}/{totalPatients}</span>
                      <Badge variant={vacc.pct > 50 ? 'default' : vacc.pct > 25 ? 'secondary' : 'destructive'}>
                        {vacc.pct}%
                      </Badge>
                    </div>
                  </div>
                  <Progress value={vacc.pct} className="h-2" />
                </div>
              ))}
              {coverageData.length === 0 && (
                <EmptyState text="Aucune donnée de vaccination" />
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function EmptyState({ text }) {
  return <div className="flex items-center justify-center h-48 text-muted-foreground text-sm">{text}</div>;
}