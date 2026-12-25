import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import LabCurve, { shortDate, Sparkline } from './LabCurve';
import { describeRange, flagLabel, isAbnormal } from './labData';

const Flag = ({ flag }) => (
  <span className="whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-medium text-red-800">{flagLabel(flag)}</span>
);

/** Une analyse : sa dernière valeur, son allure et, une fois ouverte, sa courbe et toutes ses valeurs. */
function Analysis({ series, reports, isOpen, onToggle }) {
  const { name, unit, latest, points, values } = series;
  const range = describeRange(latest);
  return (
    <li>
      <button
        type="button" aria-expanded={isOpen} onClick={onToggle}
        className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-4 px-4 py-2.5 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none 2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_96px_6rem_1.25rem]"
      >
        <span className="min-w-0">
          <span className="block font-semibold">{name}</span>
          {range && <span className="tabular block text-sm text-muted-foreground">Normes : {range}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 max-2xl:justify-end">
          <span className={cn('tabular text-lg font-semibold', isAbnormal(latest) && 'text-red-700')}>{latest.value} <span className="text-sm font-normal">{unit}</span></span>
          {isAbnormal(latest) && <Flag flag={latest.flag} />}
        </span>
        <span className="hidden 2xl:block"><Sparkline points={points} /></span>
        <span className="tabular hidden text-sm text-muted-foreground 2xl:block">{shortDate(latest.date)}</span>
        <ChevronDown className={cn('h-5 w-5 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')} />
      </button>
      {isOpen && (
        <div className="space-y-4 px-4 pb-4 pt-1 duration-200 animate-in fade-in">
          {points.length > 1 ? <LabCurve series={series} />
            : <p className="text-sm text-muted-foreground">La courbe apparaît à partir de deux valeurs chiffrées.</p>}
          <table className="tabular w-full max-w-xl text-left text-sm">
            <thead className="text-muted-foreground"><tr><th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Valeur</th><th className="py-1 font-medium">Normes</th></tr></thead>
            <tbody>
              {[...values].reverse().map((v, index) => (
                <tr key={`${v.reportId}-${index}`} className="border-t">
                  <td className="py-1.5" title={reports.find((report) => report.id === v.reportId)?.laboratory_name}>{shortDate(v.date)}</td>
                  <td className={cn('py-1.5 font-medium', isAbnormal(v) && 'text-red-700')}>{v.value} {v.unit}{isAbnormal(v) && `, ${flagLabel(v.flag).toLowerCase()}`}</td>
                  <td className="py-1.5 text-muted-foreground">{describeRange(v) || 'Non indiquées'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </li>
  );
}

/**
 * Évolution de chaque analyse, d'un bilan à l'autre.
 *
 * @param {string} [initialKey]  analyse ouverte d'office
 */
export default function LabEvolution({ series, reports, initialKey = null }) {
  const [openKey, setOpenKey] = useState(initialKey);
  if (series.length === 0) return <p className="text-muted-foreground">Les rapports de ce patient ne contiennent pas encore de valeurs encodées.</p>;
  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {series.map((s) => <Analysis key={s.key} series={s} reports={reports} isOpen={openKey === s.key} onToggle={() => setOpenKey(openKey === s.key ? null : s.key)} />)}
    </ul>
  );
}
