import React from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { percent, showPercent } from './criteria';
import { Failure } from './PatientAnalysis';

/** Chiffres d'une analyse, montrés de la même façon dans les baromètres et dans « Mes patients DMG ». */
export const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';

export function Bar({ count, total, className }) {
  return (
    <span aria-hidden="true" className={cn('block h-2.5 overflow-hidden rounded-full bg-secondary', className)}>
      <span className="block h-full rounded-full bg-primary" style={{ width: `${total ? percent(count, total) : 0}%` }} />
    </span>
  );
}

/** Un chiffre : on le touche pour voir les patients. */
export function Figure({ entry, onOpen }) {
  const { label, when, count, total } = entry;
  return (
    <li>
      <button type="button" disabled={!total} onClick={() => onOpen(entry.analysis)} className={cn('grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-left transition-colors enabled:hover:bg-accent sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_8.5rem_1.25rem] sm:px-5', FOCUS)}>
        <span className="min-w-0"><span className="block break-words font-medium">{label}</span>{when && <span className="block text-sm text-muted-foreground">{when}</span>}</span>
        <Bar count={count} total={total} className="order-4 col-span-3 sm:order-none sm:col-span-1" />
        <span className="tabular text-right">{total ? <><strong className="text-lg">{showPercent(count, total)}</strong> <span className="block text-sm text-muted-foreground">{count} sur {total}</span></> : <span className="text-sm text-muted-foreground">Aucun patient</span>}</span>
        <ChevronRight className={cn('h-5 w-5 text-muted-foreground', !total && 'invisible')} />
      </button>
    </li>
  );
}

export const FigureList = ({ title, children }) => (
  <section className="space-y-2.5">
    <h3 className="text-lg font-semibold">{title}</h3>
    <ul className="divide-y overflow-hidden rounded-3xl border bg-card">{children}</ul>
  </section>
);

export function Reading({ isError, refetch }) {
  if (isError) return <Failure onRetry={refetch} />;
  return <p className="flex items-center justify-center gap-3 py-16 text-muted-foreground" role="status"><Loader2 className="h-5 w-5 animate-spin" /> Lecture des dossiers…</p>;
}
