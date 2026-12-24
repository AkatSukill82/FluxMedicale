import React from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

const TONES = {
  known: 'bg-red-600 text-white',
  none: 'bg-secondary text-foreground',
  loading: 'bg-secondary text-muted-foreground',
};

/**
 * Allergies du patient, toujours visibles : rouge si connues, orange si l'information manque.
 *
 * @param {object} info  résultat de describeAllergies
 */
export default function AllergyPill({ info, className, children }) {
  return (
    <div className={cn(
      'flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl px-3 py-1.5 text-sm',
      TONES[info.status] || 'bg-orange-100 text-orange-900',
      className
    )}
    >
      {info.status === 'none' ? <ShieldCheck className="h-4 w-4 shrink-0" /> : info.status !== 'loading' && <AlertTriangle className="h-4 w-4 shrink-0" />}
      <p className="min-w-0 break-words font-medium">{info.status === 'known' ? `Allergies : ${info.label}` : info.label}</p>
      {children}
    </div>
  );
}
