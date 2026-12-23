import React from 'react';
import { cn } from '@/lib/utils';

const TONES = {
  danger: 'bg-red-100 text-red-800',
  warning: 'bg-amber-100 text-amber-800',
  success: 'bg-green-100 text-green-800',
};

/**
 * Chiffres clés en grandes pastilles. La couleur signale :
 * `tone` se met sur un chiffre qui demande une action.
 *
 * @param {{label: string, value: React.ReactNode, hint?: string, tone?: 'danger'|'warning'|'success'}[]} items
 */
export default function StatStrip({ items, className }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-3 md:flex', className)}>
      {items.map(({ label, value, hint, tone }) => (
        <div key={label} className={cn('min-w-0 flex-1 rounded-xl bg-secondary px-5 py-4', TONES[tone])}>
          <dt className="text-sm font-semibold">{label}</dt>
          <dd className="tabular mt-0.5 text-3xl font-extrabold">{value}</dd>
          {hint && <dd className="text-sm">{hint}</dd>}
        </div>
      ))}
    </dl>
  );
}
