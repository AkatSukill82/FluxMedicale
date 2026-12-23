import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const TONES = {
  peche: 'bg-orange-200/80',
  jaune: 'bg-amber-100',
  bleu: 'bg-sky-100',
  lilas: 'bg-blue-100',
  vert: 'bg-green-100',
  mauve: 'bg-purple-100',
};

/** Bloc de couleur du tableau de bord : titre, compteur, chargement, erreur, vide. */
export default function WidgetCard({ title, icon: Icon, tone = 'lilas', aside, isLoading, isError, onRetry, empty, children }) {
  return (
    <section className={cn('rounded-3xl p-5 lg:p-6', TONES[tone])}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-3 text-xl font-extrabold">
          {Icon && <Icon className="h-6 w-6" aria-hidden="true" />}
          {title}
        </h2>
        {!isLoading && !isError && aside && <div className="text-sm font-semibold">{aside}</div>}
      </header>
      {isLoading ? (
        <p role="status" className="flex items-center gap-2 py-4">
          <Loader2 className="h-5 w-5 animate-spin" /> Chargement…
        </p>
      ) : isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 py-4">
          <span>Ces données n&apos;ont pas pu être chargées.</span>
          {onRetry && <button type="button" onClick={onRetry} className="font-bold text-primary underline underline-offset-2">Réessayer</button>}
        </div>
      ) : empty ? (
        <p className="py-4">{empty}</p>
      ) : children}
    </section>
  );
}
