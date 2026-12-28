import React from 'react';
import { ChartNoAxesColumn } from 'lucide-react';
import { LOCALE } from '@/i18n/language';
import { cn } from '@/lib/utils';
import EmptyState from '../EmptyState';
import StatStrip from '../StatStrip';
import { TypeAndPeriod } from './GardeParts';
import { debutPeriode, estActive, GARDE_TYPES, URGENCE_LEVELS } from './gardeLook';

const total = (gardes, field) => gardes.reduce((sum, g) => sum + (g[field] || 0), 0);
const average = (value, count) => (value / count).toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Des barres droites, le chiffre au bout. */
const Bars = ({ title, rows, empty }) => {
  const most = Math.max(...rows.map(({ count }) => count), 1);
  const shown = rows.filter(({ count }) => count > 0);
  return (
    <section className="space-y-3 rounded-3xl border bg-card p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {shown.length === 0 ? <p className="text-muted-foreground">{empty}</p> : (
        <dl className="space-y-2">
          {shown.map(({ label, count, bar }) => (
            <div key={label} className="grid grid-cols-[7.5rem_minmax(0,1fr)_2.5rem] items-center gap-3">
              <dt>{label}</dt>
              <dd aria-hidden="true" className="h-3 rounded-full bg-secondary"><span className={cn('block h-full rounded-full', bar)} style={{ width: `${(count / most) * 100}%` }} /></dd>
              <dd className="tabular text-right font-semibold">{count}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
};

/** Les gardes déjà commencées : les futures fausseraient les moyennes. */
export default function GardeStats({ gardes, type, onType, period, onPeriod }) {
  const start = debutPeriode(period);
  const done = gardes.filter((g) => new Date(g.date_debut) <= new Date() && estActive(g));
  const shown = done.filter((g) => (type === 'all' || g.type_garde === type) && (!start || new Date(g.date_debut) >= start));
  const [calls, visits, consultations] = ['nb_appels', 'nb_visites', 'nb_consultations'].map((field) => total(shown, field));
  const hint = (value) => (shown.length > 0 ? `${average(value, shown.length)} par garde` : undefined);

  if (done.length === 0) return <EmptyState icon={ChartNoAxesColumn} tone="creme" title="Pas encore de chiffres" text="Ils se calculent dès votre première garde." className="rounded-3xl bg-secondary/60" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2"><TypeAndPeriod type={type} onType={onType} period={period} onPeriod={onPeriod} /></div>
      <StatStrip
        items={[
          { label: 'Gardes', value: shown.length },
          { label: 'Appels', value: calls, hint: hint(calls) },
          { label: 'Visites à domicile', value: visits, hint: hint(visits) },
          { label: 'Consultations', value: consultations, hint: hint(consultations) },
        ]}
      />
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Bars title="Gardes par type" empty="Aucune garde." rows={Object.entries(GARDE_TYPES).map(([key, { label, bar }]) => ({ label, bar, count: shown.filter((g) => g.type_garde === key).length }))} />
        <Bars title="Appels par urgence" empty="Aucun appel." rows={Object.entries(URGENCE_LEVELS).map(([key, { label, bar }]) => ({ label, bar, count: shown.reduce((sum, g) => sum + (g.appels?.filter((a) => a.urgence_level === key).length || 0), 0) }))} />
      </div>
    </div>
  );
}
