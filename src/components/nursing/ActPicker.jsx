import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ACTS } from './acts';

/** Les soins à choisir. Plusieurs peuvent être cochés en même temps, sauf pour une demande. */
export default function ActPicker({ label, chosen, onToggle }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {ACTS.map(({ key, label: name }) => {
        const isOn = chosen.includes(key);
        return (
          <button
            key={key} type="button" aria-pressed={isOn} onClick={() => onToggle(key)}
            className={cn(
              'flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11',
              isOn ? 'bg-primary text-primary-foreground' : 'bg-secondary hover:bg-accent',
            )}
          >
            {isOn && <Check aria-hidden="true" className="h-4 w-4" />}{name}
          </button>
        );
      })}
    </div>
  );
}
