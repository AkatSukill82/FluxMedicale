import React, { useId } from 'react';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const DAYS = [1, 2, 3, 5, 7];
const lastDay = (start, days) => format(addDays(parseISO(start), days - 1), 'yyyy-MM-dd');

/**
 * Dates d'une incapacité : un geste pour les durées courantes, premier et dernier jour compris.
 *
 * @param {(value: { start: string, end: string, outings: string }) => void} onChange
 * @param {'oui' | 'non' | ''} [outings]  sorties autorisées ; absent pour l'école
 */
export default function SickLeaveDates({ start, end = '', outings, withOutings = true, onChange }) {
  const id = useId();
  const days = start && end ? differenceInCalendarDays(parseISO(end), parseISO(start)) + 1 : null;
  const update = (changes) => onChange({ start, end, outings: outings || '', ...changes });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Durée de l'incapacité">
        {DAYS.map((count) => (
          <Button
            key={count} type="button" variant={days === count ? 'default' : 'outline'} aria-pressed={days === count} disabled={!start}
            onClick={() => update({ end: lastDay(start, count) })}
          >
            {count === 1 ? '1 jour' : `${count} jours`}
          </Button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${id}-start`}>Premier jour</Label>
          <Input
            id={`${id}-start`} type="date" value={start || ''}
            // La durée choisie se garde quand le premier jour change.
            onChange={(e) => update({ start: e.target.value, end: days > 0 && e.target.value ? lastDay(e.target.value, days) : end })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-end`}>Dernier jour inclus</Label>
          <Input id={`${id}-end`} type="date" value={end} min={start || undefined} onChange={(e) => update({ end: e.target.value })} />
        </div>
      </div>
      {withOutings && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Sorties">
          {[['oui', 'Sorties autorisées'], ['non', 'Sorties non autorisées']].map(([value, label]) => (
            <Button
              key={value} type="button" variant={outings === value ? 'default' : 'outline'} aria-pressed={outings === value}
              onClick={() => update({ outings: outings === value ? '' : value })}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
