import React from 'react';
import { Moon, Sun, SunMoon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '../theme/ThemeProvider';

const MODES = [['clair', 'Clair', Sun], ['sombre', 'Sombre', Moon], ['auto', 'Auto', SunMoon, "Comme l'appareil"]];

/** Mode clair, sombre, ou celui de l'appareil. L'effet est immédiat, sur cet appareil seulement. */
export default function DisplayModeControl({ className }) {
  const { accessibility, setAccessibility } = useTheme();
  return (
    <div role="group" aria-label="Clair ou sombre" className={cn('flex flex-wrap gap-1 rounded-[1.5rem] bg-secondary p-1', className)}>
      {MODES.map(([mode, label, Icon, title]) => (
        <button
          key={mode} type="button" aria-pressed={accessibility.mode === mode} title={title}
          onClick={() => setAccessibility({ ...accessibility, mode })}
          className={cn(
            'flex min-h-10 flex-auto items-center justify-center gap-1 rounded-full px-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            accessibility.mode === mode && 'bg-blush font-medium text-blue-900'
          )}
        >
          <Icon className="h-4 w-4 shrink-0 max-[22rem]:hidden" /> {label}
        </button>
      ))}
    </div>
  );
}
