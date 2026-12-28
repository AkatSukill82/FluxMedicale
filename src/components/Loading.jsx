import React from 'react';
import { cn } from '@/lib/utils';

const Bar = ({ className }) => <span className={cn('block animate-pulse rounded-full bg-secondary', className)} />;
const WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2', 'w-2/3', 'w-1/3'];

/** L'attente n'apparaît qu'après un instant : ce qui est déjà là ne clignote pas. */
const Waiting = ({ label = 'Chargement', className, children }) => (
  <div role="status" className={cn('page-loader', className)}>
    <span className="sr-only">{label}</span>
    <div aria-hidden="true">{children}</div>
  </div>
);

const Row = ({ index, hasTile }) => (
  <span className="flex items-center gap-3 px-2 py-2.5">
    {hasTile && <Bar className="h-9 w-9 shrink-0 rounded-md" />}
    <span className="min-w-0 flex-1 space-y-2">
      <Bar className={cn('h-3.5', WIDTHS[index % WIDTHS.length])} />
      <Bar className={cn('h-3', WIDTHS[(index + 2) % WIDTHS.length])} />
    </span>
    <Bar className="h-3 w-12 shrink-0" />
  </span>
);

/** La forme d'une liste, en gris clair, pendant qu'elle se charge. */
export function LoadingRows({ rows = 6, hasTile = true, label, className }) {
  return <Waiting label={label} className={className}>{Array.from({ length: rows }, (_, i) => <Row key={i} index={i} hasTile={hasTile} />)}</Waiting>;
}

/** La forme d'une page : un titre, quelques cartes, une liste. */
export function LoadingPage({ label = 'Ouverture de la page' }) {
  return (
    <Waiting label={label} className="w-full px-4 pt-3 lg:px-6">
      <Bar className="h-8 w-56 max-w-full" />
      <span className="mt-6 grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <Bar key={i} className={cn('h-24 rounded-3xl', i > 0 && 'max-sm:hidden')} />)}
      </span>
      <span className="mt-6 block rounded-3xl border p-3">{[0, 1, 2, 3, 4, 5].map((i) => <Row key={i} index={i} hasTile />)}</span>
    </Waiting>
  );
}

/** La forme d'un dossier : le bandeau du patient, puis les trois colonnes. */
export function LoadingRecord({ label }) {
  return (
    <Waiting label={label} className="h-full w-full px-4 pt-2 lg:px-6">
      <span className="flex h-28 items-center gap-3 rounded-3xl bg-gradient-to-r from-purple-100 via-accent to-yellow-50 p-4">
        <span className="h-12 w-12 shrink-0 animate-pulse rounded-full bg-card" />
        <span className="flex-1 space-y-2.5"><span className="block h-5 w-52 max-w-full animate-pulse rounded-full bg-card" /><span className="block h-3.5 w-36 animate-pulse rounded-full bg-card" /></span>
      </span>
      <span className="mt-4 grid gap-4 md:grid-cols-[minmax(14rem,1fr)_minmax(0,1.8fr)] lg:grid-cols-[minmax(14rem,1fr)_minmax(16rem,1.3fr)_minmax(0,2.4fr)]">
        <span className="hidden space-y-3 lg:block">{[0, 1, 2, 3].map((i) => <Bar key={i} className="h-24 rounded-xl" />)}</span>
        <span className="block">{[0, 1, 2, 3, 4, 5].map((i) => <Row key={i} index={i} hasTile />)}</span>
        <Bar className="hidden h-[28rem] rounded-3xl md:block" />
      </span>
    </Waiting>
  );
}

/** La forme de l'agenda : les heures, les jours, quelques rendez-vous. */
export function LoadingAgenda({ days = 5, label }) {
  const at = ['top-[8%]', 'top-[30%]', 'top-[17%]', 'top-[42%]', 'top-[24%]', 'top-[36%]', 'top-[12%]'];
  return (
    <Waiting label={label} className="h-full overflow-hidden [&>div]:h-full">
      <span className="grid h-full gap-2 pl-12" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}>
        {Array.from({ length: days }, (_, i) => (
          <span key={i} className="relative block border-l">
            <Bar className={cn('absolute inset-x-1 h-14 rounded-md', at[i % at.length])} />
            <Bar className={cn('absolute inset-x-1 h-10 translate-y-28 rounded-md', at[(i + 3) % at.length])} />
          </span>
        ))}
      </span>
    </Waiting>
  );
}
