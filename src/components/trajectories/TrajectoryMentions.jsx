import React from 'react';
import { format } from 'date-fns';
import { Checkbox } from '@/components/ui/checkbox';
import { tr } from '@/i18n/translate';
import { mentionsFor } from './trajectories';
import { useTrajectories } from './useTrajectories';

/**
 * Mention « trajet de soins » à imprimer sur l'ordonnance. Le médecin la coche : elle ne l'est jamais d'avance. Sans
 * trajet en cours, rien à l'écran.
 *
 * @param {string[]} value  codes cochés, TSD ou TSI
 * @param {(codes: string[]) => void} onChange
 */
export default function TrajectoryMentions({ patientId, value, onChange, disabled }) {
  const { data = [], isError } = useTrajectories(patientId);
  if (isError) return <p className="text-sm text-orange-900">Les trajets de soins n&apos;ont pas pu être lus.</p>;
  const mentions = mentionsFor(data, format(new Date(), 'yyyy-MM-dd'));
  if (!mentions.length) return null;
  return (
    <div role="group" aria-label="Mention à imprimer" className="space-y-1 rounded-2xl bg-secondary px-4 py-2 text-sm">
      {mentions.map(({ code, text, limit }) => (
        <div key={code}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
            <Checkbox
              checked={value.includes(code)} disabled={disabled}
              onCheckedChange={(checked) => onChange(checked === true ? [...value, code] : value.filter((one) => one !== code))}
            />
            <span className="min-w-0">{`Imprimer « ${tr(text)} »`}</span>
          </label>
          {limit && value.includes(code) && <p className="pb-1.5 pl-9 text-muted-foreground">{limit}</p>}
        </div>
      ))}
    </div>
  );
}
