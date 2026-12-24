import React, { useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Info, Loader2, TrendingUp } from 'lucide-react';
import { differenceInMonths, isValid, parseISO } from 'date-fns';
import GrowthSummaryPanel, { MEASURES } from './GrowthSummaryPanel';
import { referenceCurve, whyNoPercentile } from './whoGrowth';

const SERIES_LABELS = { p3: 'P3', p15: 'P15', p50: 'P50 (médiane)', p85: 'P85', p97: 'P97', patient: 'Patient' };

/**
 * Croissance d'un enfant : ses mesures, et les courbes de l'OMS seulement quand
 * la table officielle est présente dans `whoGrowth.js`.
 */
export default function PediatricGrowthCharts({ patient }) {
  const [measure, setMeasure] = useState('weight');
  const birthDate = patient.birthDate ? parseISO(patient.birthDate) : null;
  const hasBirthDate = !!birthDate && isValid(birthDate);

  const { data: measurements = [], isLoading, isError } = useQuery({
    queryKey: ['growthMeasurements', patient.id],
    // Le poids et la taille pris en consultation sont dans VitalSigns.
    queryFn: async () => {
      const [growth, vitals] = await Promise.all([
        base44.entities.GrowthMeasurement.filter({ patient_id: patient.id }, '-date_mesure', 200),
        base44.entities.VitalSigns.filter({ patient_id: patient.id }, '-measured_at', 200),
      ]);
      return [
        ...growth,
        ...vitals.filter((v) => v.weight || v.height)
          .map((v) => ({ date_mesure: v.measured_at, poids_kg: v.weight, taille_cm: v.height })),
      ];
    },
    enabled: hasBirthDate
  });

  // L'âge se calcule à la date de la mesure : l'âge enregistré devient faux si la
  // date de naissance a été corrigée depuis.
  const dated = useMemo(() => {
    const birth = parseISO(patient.birthDate || '');
    return measurements
      .filter((m) => m.date_mesure && isValid(parseISO(m.date_mesure)) && isValid(birth))
      .map((m) => ({ ...m, age_mois: differenceInMonths(parseISO(m.date_mesure), birth) }))
      .filter((m) => m.age_mois >= 0)
      .sort((a, b) => parseISO(a.date_mesure) - parseISO(b.date_mesure));
  }, [measurements, patient.birthDate]);

  if (!hasBirthDate) return null;

  const { label, unit, field } = MEASURES[measure];
  const points = dated.filter((m) => m[field] > 0).map((m) => ({ month: m.age_mois, patient: m[field] }));
  const ageMonths = differenceInMonths(new Date(), birthDate);
  const reason = whyNoPercentile(measure, patient.gender, points.at(-1)?.month ?? ageMonths);
  // Les courbes ne couvrent que les âges de la table : rien n'est prolongé au-delà.
  const reference = referenceCurve(measure, patient.gender);
  const chartData = [...reference, ...points].sort((a, b) => a.month - b.month);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <TrendingUp className="w-6 h-6 text-blue-600" />
          Croissance de l&apos;enfant
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="flex items-center justify-center h-40"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
        ) : isError ? (
          <p className="text-orange-900">Les mesures n&apos;ont pas pu être lues.</p>
        ) : (
          <>
            <GrowthSummaryPanel gender={patient.gender} measurements={dated} />

            <Tabs value={measure} onValueChange={setMeasure}>
              <TabsList>
                {Object.entries(MEASURES).map(([key, config]) => (
                  <TabsTrigger key={key} value={key}>{config.label}</TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            {reason && (
              <p className="flex items-start gap-2 rounded-2xl bg-orange-50 p-3 text-sm text-orange-900">
                <Info className="mt-0.5 h-5 w-5 shrink-0" /> {reason}
              </p>
            )}

            {chartData.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground">Aucune mesure de ce type.</p>
            ) : (
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="month"
                      type="number"
                      domain={['dataMin', 'dataMax']}
                      label={{ value: 'Âge (mois)', position: 'insideBottom', offset: -8 }}
                      tick={{ fontSize: 14 }}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      label={{ value: unit, angle: -90, position: 'insideLeft' }}
                      tick={{ fontSize: 14 }}
                    />
                    <Tooltip
                      formatter={(value, name) => [`${value} ${unit}`, SERIES_LABELS[name] || name]}
                      labelFormatter={(month) => `${month} mois`}
                    />
                    {reference.length > 0 && ['p3', 'p15', 'p50', 'p85', 'p97'].map((key) => (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        connectNulls
                        dot={false}
                        stroke="hsl(var(--muted-foreground))"
                        strokeWidth={key === 'p50' ? 2 : 1}
                        strokeDasharray={key === 'p50' ? undefined : '4 4'}
                      />
                    ))}
                    <Line
                      type="monotone"
                      dataKey="patient"
                      connectNulls
                      stroke="hsl(var(--primary))"
                      strokeWidth={3}
                      dot={{ r: 5, fill: 'hsl(var(--primary))' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}

            <p className="text-sm text-muted-foreground">
              {label} : trait épais, les mesures du patient.
              {reference.length > 0 && ' Traits fins : courbes de l\'OMS, garçons, 0 à 5 ans (P3, P15, médiane, P85, P97).'}
              {' '}Âge réel, non corrigé en cas de naissance prématurée.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
