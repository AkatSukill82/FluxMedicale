import React from 'react';
import { cn } from '@/lib/utils';

const TONES = { danger: 'text-red-700', warning: 'text-amber-700', success: 'text-green-700' };

/**
 * Chiffres clés sur une seule bande. La couleur ne sert qu'à signaler :
 * `tone` se met sur un chiffre qui demande une action.
 *
 * @param {{label: string, value: React.ReactNode, hint?: string, tone?: 'danger'|'warning'|'success'}[]} items
 */
export default function StatStrip({ items, className }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:flex', className)}>
      {items.map(({ label, value, hint, tone }) => (
        <div key={label} className="min-w-0 flex-1 bg-card px-5 py-4">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className={cn('tabular mt-0.5 text-2xl font-semibold', TONES[tone])}>{value}</dd>
          {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
        </div>
      ))}
    </dl>
  );
}
