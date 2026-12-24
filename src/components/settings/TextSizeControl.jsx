import React from 'react';
import { AArrowDown, AArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TEXT_SCALES, useTheme } from '../theme/ThemeProvider';

/** Rend tout l'affichage plus petit ou plus grand, sur cet appareil. L'effet est immédiat. */
export default function TextSizeControl({ className }) {
  const { accessibility, setAccessibility } = useTheme();
  const index = TEXT_SCALES.indexOf(accessibility.textScale);
  const choose = (next) => setAccessibility({ ...accessibility, textScale: TEXT_SCALES[next] });
  const button = 'grid h-10 w-12 place-items-center rounded-full bg-card transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40';

  return (
    <div role="group" aria-label="Taille de l'affichage" className={cn('flex items-center gap-1 rounded-full bg-secondary p-1', className)}>
      <button type="button" className={button} onClick={() => choose(index - 1)} disabled={index === 0} aria-label="Plus petit">
        <AArrowDown className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={() => choose(TEXT_SCALES.indexOf(100))}
        title="Revenir à la taille normale"
        className="tabular min-h-10 flex-1 rounded-full px-3 text-center font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-live="polite">{accessibility.textScale} %</span>
      </button>
      <button type="button" className={button} onClick={() => choose(index + 1)} disabled={index === TEXT_SCALES.length - 1} aria-label="Plus grand">
        <AArrowUp className="h-5 w-5" />
      </button>
    </div>
  );
}
