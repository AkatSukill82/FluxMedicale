import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { ownResults, showNumber } from './measures';

const MEMORY = 'fluxmed.mesures.groupes';
const readOpen = () => {
  try { return JSON.parse(localStorage.getItem(MEMORY)) || []; } catch { return []; }
};

function Choice({ measure, value, onChange }) {
  return (
    <div role="group" aria-label={measure.name} className="col-span-full space-y-1 sm:col-span-2">
      <p className="text-sm font-medium">{measure.name}</p>
      <div className="flex flex-wrap gap-1.5">
        {measure.options.map((option) => (
          <button
            key={option} type="button" aria-pressed={value === option} onClick={() => onChange(value === option ? '' : option)}
            className={cn('min-h-10 rounded-full px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', value === option ? 'bg-primary font-medium text-primary-foreground' : 'bg-secondary hover:bg-accent')}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Mesures créées par le médecin, sous les constantes. Un groupe s'ouvre en le touchant et
 * reste ouvert la fois suivante, sur cet appareil.
 */
export default function OwnMeasureFields({ measures, typed, context, onChange }) {
  const id = useId();
  const [open, setOpen] = useState(readOpen);
  const results = new Map(ownResults(measures, context).map((r) => [r.measure_id, r]));
  const groups = [...new Set(measures.map((m) => m.group || ''))].sort((a, b) => a.localeCompare(b, 'fr'));
  const isOpen = (group) => !group || open.includes(group) || measures.some((m) => m.group === group && typed[m.id]);
  const toggle = (group) => {
    const next = open.includes(group) ? open.filter((g) => g !== group) : [...open, group];
    setOpen(next);
    try { localStorage.setItem(MEMORY, JSON.stringify(next)); } catch { /* mémoire du navigateur fermée */ }
  };

  return groups.map((group) => (
    <section key={group} className="border-t pt-3">
      {group && (
        <button
          type="button" aria-expanded={isOpen(group)} onClick={() => toggle(group)}
          className="-mx-2 flex min-h-10 items-center gap-2 rounded-full px-2 font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown className={cn('h-4 w-4 transition-transform duration-200', !isOpen(group) && '-rotate-90')} /> {group}
        </button>
      )}
      {isOpen(group) && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-1 sm:grid-cols-3 xl:grid-cols-5">
          {measures.filter((m) => (m.group || '') === group).map((measure) => {
            if (measure.kind === 'choix') {
              return <Choice key={measure.id} measure={measure} value={typed[measure.id] || ''} onChange={(value) => onChange({ ...typed, [measure.id]: value })} />;
            }
            const result = results.get(measure.id);
            if (measure.kind === 'calcul') {
              return (
                <div key={measure.id} className="min-w-0 space-y-1">
                  <p><span className="text-sm font-medium leading-none">{measure.name}</span></p>
                  <p className="flex min-h-11 items-center gap-2" title={result?.formula}>
                    {result
                      ? <><span className="tabular text-lg font-semibold">{showNumber(result.value)}</span> <span className="text-sm text-muted-foreground">{measure.unit}</span></>
                      : <span className="text-sm text-muted-foreground">Se calcule tout seul</span>}
                  </p>
                </div>
              );
            }
            return (
              <div key={measure.id} className="min-w-0 space-y-1">
                <Label htmlFor={`${id}-${measure.id}`}>{measure.name}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id={`${id}-${measure.id}`} type="number" inputMode="decimal" step="any" value={typed[measure.id] || ''} className="w-20 shrink-0"
                    onChange={(e) => onChange({ ...typed, [measure.id]: e.target.value })}
                  />
                  <span className="text-sm text-muted-foreground">{measure.unit}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  ));
}
