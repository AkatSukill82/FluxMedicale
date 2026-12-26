import React from 'react';
import { cn } from '@/lib/utils';
import { LookIcon, LOOKS } from './look';

/** La feuille blanche où se lit une fiche, posée sur le fond de sa couleur. */
export const Sheet = ({ className, children }) => <div className={cn('min-w-0 rounded-xl bg-card p-4 xl:p-5', className)}>{children}</div>;

/** En-tête commun de ce qui se lit à droite : genre, titre, date et auteur. */
export function DetailHeader({ look, label, type, note, title, isWritten = false, children }) {
  return (
    <header className="mb-4 flex items-start gap-3">
      <LookIcon look={look} className="h-12 w-12 rounded-lg [&>svg.lucide]:h-6 [&>svg.lucide]:w-6" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground"><span className={cn('font-semibold', LOOKS[look].ink)}>{label}</span>{type && <span>{type}</span>}</p>
        <h2 translate={isWritten ? 'no' : undefined} className="break-words text-xl font-semibold leading-snug">{title}</h2>
        {note && <p className="tabular break-words text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </header>
  );
}
