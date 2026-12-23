import React from 'react';
import { Loader2 } from 'lucide-react';

/** Cadre commun des blocs du tableau de bord : titre, compteur, chargement, erreur, vide. */
export default function WidgetCard({ title, aside, isLoading, isError, onRetry, empty, children }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <header className="flex min-h-12 items-center justify-between gap-3 border-b px-5 py-2.5">
        <h2 className="text-base font-semibold">{title}</h2>
        {!isLoading && !isError && aside && <div className="text-sm text-muted-foreground">{aside}</div>}
      </header>
      {isLoading ? (
        <p role="status" className="flex items-center gap-2 px-5 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
        </p>
      ) : isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-6 text-sm">
          <span>Ces données n&apos;ont pas pu être chargées.</span>
          {onRetry && <button type="button" onClick={onRetry} className="font-semibold text-primary underline underline-offset-2">Réessayer</button>}
        </div>
      ) : empty ? (
        <div className="px-5 py-6 text-sm text-muted-foreground">{empty}</div>
      ) : children}
    </section>
  );
}
