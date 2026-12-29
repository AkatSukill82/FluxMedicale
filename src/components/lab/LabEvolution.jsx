import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import LabCurve, { shortDate, Sparkline } from './LabCurve';
import { describeRange, flagLabel, isAbnormal, shownValue } from './labData';

const Flag = ({ flag }) => (
  <span className="whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-medium text-red-800">{flagLabel(flag)}</span>
);

/** Une analyse : sa dernière valeur, son allure et, une fois ouverte, sa courbe et toutes ses valeurs. */
function Analysis({ series, reports, isOpen, onToggle }) {
  const { name, unit, latest, points, values } = series;
  const range = describeRange(latest);
  const isAlert = isAbnormal(latest);
  return (
    <li className={cn('rounded-xl', isAlert ? 'bg-red-50' : 'bg-card', isOpen && 'col-span-full')}>
      <button
        type="button" aria-expanded={isOpen} onClick={onToggle}
        className="flex h-full w-full flex-col rounded-xl p-3.5 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex w-full items-start gap-2">
          <span translate="no" className="min-w-0 flex-1 break-words font-semibold leading-snug">{name}</span>
          {isAlert && <Flag flag={latest.flag} />}
          <ChevronDown aria-hidden="true" className={cn('h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')} />
        </span>
        <span className="mt-1 flex w-full items-end justify-between gap-3">
          <span className={cn('tabular min-w-0 break-words text-2xl font-semibold leading-tight', isAlert && 'text-red-700')}><span translate="no">{shownValue(latest)}</span> <span translate="no" className="text-sm font-normal">{unit}</span></span>
          {!isOpen && <Sparkline points={points} />}
        </span>
        <span className="tabular mt-1.5 flex w-full flex-col text-sm text-muted-foreground"><span>{shortDate(latest.date)}</span>{range && <span>Normes : {range}</span>}</span>
      </button>
      {isOpen && (
        <div className="m-2 mt-0 space-y-4 rounded-lg bg-card p-3 duration-200 animate-in fade-in">
          {points.length > 1 ? <LabCurve series={series} />
            : <p className="text-sm text-muted-foreground">La courbe apparaît à partir de deux valeurs chiffrées.</p>}
          <table className="tabular w-full max-w-xl text-left text-sm">
            <thead className="text-muted-foreground"><tr><th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Valeur</th><th className="py-1 font-medium">Normes</th></tr></thead>
            <tbody>
              {[...values].reverse().map((v, index) => (
                <tr key={`${v.reportId}-${index}`} className="border-t">
                  <td className="py-1.5" title={reports.find((report) => report.id === v.reportId)?.laboratory_name}>{shortDate(v.date)}</td>
                  <td className={cn('py-1.5 font-medium', isAbnormal(v) && 'text-red-700')}>{shownValue(v)} {v.unit}{isAbnormal(v) && `, ${flagLabel(v.flag).toLowerCase()}`}</td>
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
    <ul className="grid grid-flow-row-dense grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-2.5">
      {series.map((s) => <Analysis key={s.key} series={s} reports={reports} isOpen={openKey === s.key} onToggle={() => setOpenKey(openKey === s.key ? null : s.key)} />)}
    </ul>
  );
}
