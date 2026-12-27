import React from 'react';
import { cn } from '@/lib/utils';
import { LOOKS } from './look';

const PANE = 'min-w-0 lg:min-h-0 lg:overflow-y-auto lg:[scrollbar-width:thin]';

/**
 * Un onglet du patient en deux colonnes qui remplissent l'écran : à gauche ce qui est au dossier, sur le fond de sa couleur,
 * à droite ce que l'on fait. Sur un écran étroit, la droite passe au-dessus.
 *
 * @param {keyof LOOKS} look
 * @param {React.ReactNode} [first]  ce qui attend une décision : au-dessus de tout, sur chaque écran
 * @param {React.ReactNode} [side]  absente, la gauche prend toute la place
 * @param {boolean} [isReading]  la droite montre une fiche de la gauche : sur un écran étroit, elle la remplace
 */
export default function Panes({ look, label, first, side, isReading = false, children }) {
  return (
    <div className="flex flex-col gap-3 md:gap-4 lg:h-full">
      {first}
      <div className={cn('grid gap-3 md:gap-4 lg:min-h-[26rem] lg:flex-1 lg:grid-rows-[minmax(0,1fr)]', side && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]')}>
        <section aria-label={label} className={cn(PANE, 'space-y-4 rounded-3xl p-3 xl:p-4', LOOKS[look].desk, side && isReading && 'max-lg:hidden')}>{children}</section>
        {side && <div className={cn(PANE, 'rounded-3xl border bg-card max-lg:order-first')}>{side}</div>}
      </div>
    </div>
  );
}
