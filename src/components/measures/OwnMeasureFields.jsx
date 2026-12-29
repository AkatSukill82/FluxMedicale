import React, { useId, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
 * reste ouvert la fois suivante, sur cet appareil. Ceux de sa spécialité s'ajoutent du même geste.
 *
 * @param {object[]} [proposed]  groupes prêts qu'il n'a pas encore (proposedGroups)
 * @param {(ready: object) => void} [onAdd]
 * @param {boolean} [isShort]  sans les mesures hors groupe, sauf celles déjà remplies
 * @param {React.ReactNode} [children]  autre bouton, en tête de la même ligne
 */
export default function OwnMeasureFields({ measures, typed, context, onChange, proposed = [], onAdd, isShort = false, children }) {
  const id = useId();
  const [open, setOpen] = useState(readOpen);
  const results = new Map(ownResults(measures, context).map((r) => [r.measure_id, r]));
  const groups = [...new Set(measures.map((m) => m.group || ''))].sort((a, b) => a.localeCompare(b, 'fr'));
  const isTyped = (group) => measures.some((m) => (m.group || '') === group && typed[m.id]);
  const isOpen = (group) => (group ? open.includes(group) || isTyped(group) : !isShort || isTyped(group));
  const toggle = (group, isWanted = !open.includes(group)) => {
    const next = isWanted ? [...new Set([...open, group])] : open.filter((g) => g !== group);
    setOpen(next);
    try { localStorage.setItem(MEMORY, JSON.stringify(next)); } catch { /* mémoire du navigateur fermée */ }
  };
  const named = groups.filter(Boolean);

  return (
    <>
      {(children || named.length > 0 || proposed.length > 0) && (
        <div className="-ml-3 flex flex-wrap gap-x-1">
          {children}
          {named.map((group) => (
            <Button key={group} type="button" variant="ghost" size="sm" aria-expanded={isOpen(group)} onClick={() => toggle(group)}>
              <ChevronDown className={cn('transition-transform duration-200', !isOpen(group) && '-rotate-90')} /> {group}
            </Button>
          ))}
          {proposed.map((ready) => (
            <Button key={ready.group} type="button" variant="ghost" size="sm" onClick={() => { toggle(ready.group, true); onAdd(ready); }}>
              <Plus /> {ready.group}
            </Button>
          ))}
        </div>
      )}
      {groups.filter(isOpen).map((group) => (
        <section key={group} aria-label={group || 'Mes mesures'} className="border-t pt-3">
          {group && <h4 className="mb-2 text-sm font-semibold text-muted-foreground">{group}</h4>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] items-end gap-x-4 gap-y-3">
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
        </section>
      ))}
    </>
  );
}
