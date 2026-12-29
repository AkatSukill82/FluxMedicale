import React from 'react';
import { format } from 'date-fns';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { dateLocale } from '@/i18n/dateLocale';
import { cn } from '@/lib/utils';
import { parseLocalDate } from './agendaUtils';
import { MAX_SERIE } from './series';

export const RYTHMES = { 0: 'Une seule fois', 1: 'Chaque semaine', 2: 'Toutes les 2 semaines', 3: 'Toutes les 3 semaines', 4: 'Toutes les 4 semaines' };
const JOURS = [1, 2, 3, 4, 5, 6, 7];
/** Le 1er janvier 2024 était un lundi. */
const nomDuJour = (jour, forme) => format(new Date(2024, 0, jour), forme, { locale: dateLocale });

/**
 * Répéter le rendez-vous : le rythme, les jours, le nombre, puis les dates trouvées. Toucher une date la retire ou la remet.
 *
 * @param {{ toutes: number, jours: number[], nombre: string }} serie
 * @param {{ date: string, raison: string, gardee: boolean }[]} dates
 */
export default function SeriesFields({ serie, onChange, dates, onToggleDate }) {
  const sautees = dates.filter(({ raison, gardee }) => raison && !gardee).length;
  const changerJour = (jour) => {
    const jours = serie.jours.includes(jour) ? serie.jours.filter((autre) => autre !== jour) : [...serie.jours, jour];
    if (jours.length > 0) onChange({ ...serie, jours });
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Répéter</Label>
          <Select value={String(serie.toutes)} onValueChange={(value) => onChange({ ...serie, toutes: Number(value) })}>
            <SelectTrigger aria-label="Répéter"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(RYTHMES).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {serie.toutes > 0 && (
          <div>
            <Label htmlFor="rdv-nombre">Nombre de rendez-vous</Label>
            <Input id="rdv-nombre" type="number" inputMode="numeric" min={2} max={MAX_SERIE} value={serie.nombre} onChange={(event) => onChange({ ...serie, nombre: event.target.value })} />
          </div>
        )}
      </div>
      {serie.toutes > 0 && (
        <>
          <div role="group" aria-label="Jours de la semaine" className="flex gap-1.5">
            {JOURS.map((jour) => (
              <button
                key={jour} type="button" aria-pressed={serie.jours.includes(jour)} aria-label={nomDuJour(jour, 'EEEE')} onClick={() => changerJour(jour)}
                className={cn('h-9 min-w-0 flex-1 rounded-full bg-secondary text-sm uppercase transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:h-11', serie.jours.includes(jour) && 'bg-blush font-semibold hover:bg-blush')}
              >{nomDuJour(jour, 'EEEEEE')}</button>
            ))}
          </div>
          {dates.length > 0 && (
            <div className="space-y-2 rounded-2xl bg-secondary p-3">
              <p className="text-sm text-muted-foreground">
                {sautees > 0 ? 'Les jours fériés et les heures déjà prises sont sautés. ' : ''}Touchez une date pour la retirer ou la remettre.
              </p>
              <ul aria-label="Dates de la série" className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto [scrollbar-width:thin]">
                {dates.map(({ date, raison, gardee }) => (
                  <li key={date}>
                    <button
                      type="button" aria-pressed={gardee} onClick={() => onToggleDate(date, !gardee)}
                      className={cn(
                        'tabular min-h-8 rounded-full bg-card px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-10',
                        gardee ? 'font-medium' : 'bg-transparent text-muted-foreground', gardee && raison && 'bg-orange-100 text-orange-950',
                      )}
                    >
                      <span className={cn(!gardee && 'line-through')}>{format(parseLocalDate(date), 'EEE d MMM', { locale: dateLocale })}</span>
                      {raison && <span>, {raison}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
