import React, { useMemo, useState } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isToday, startOfMonth, startOfWeek, subMonths } from 'date-fns';
import { ChevronLeft, ChevronRight, Coffee, Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dateLocale, SHORT_DAY } from '@/i18n/dateLocale';
import { cn } from '@/lib/utils';
import EmptyState from '../EmptyState';
import { Calls, Counts, TypeBadge, Zone } from './GardeParts';
import { couvreLeJour, estActive, formatDate, typeGarde } from './gardeLook';

const WEEK = { weekStartsOn: 1 };

/** Le mois à gauche ; à droite le jour choisi, puis les prochaines gardes. */
export default function GardePlanning({ gardes, canCancel, onCancel, isCancelling }) {
  const [day, setDay] = useState(new Date());
  const [month, setMonth] = useState(new Date());

  const days = useMemo(() => eachDayOfInterval({ start: startOfWeek(startOfMonth(month), WEEK), end: endOfWeek(endOfMonth(month), WEEK) }).map((date) => {
    const ofDay = gardes.filter((g) => estActive(g) && couvreLeJour(g, date));
    return { date, gardes: ofDay, calls: ofDay.reduce((sum, g) => sum + (g.appels?.filter((a) => isSameDay(new Date(a.heure), date)).length || 0), 0) };
  }), [month, gardes]);
  const chosen = gardes.filter((g) => estActive(g) && couvreLeJour(g, day));
  const next = gardes
    .filter((g) => new Date(g.date_debut) > new Date() && (g.status || 'planifiee') === 'planifiee')
    .sort((a, b) => new Date(a.date_debut) - new Date(b.date_debut))
    .slice(0, 4);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
      <section aria-label="Calendrier des gardes" className="rounded-3xl border bg-card p-2 sm:p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="px-2 text-lg font-semibold first-letter:uppercase">{format(month, 'MMMM yyyy', { locale: dateLocale })}</h2>
          <div className="flex">
            <Button variant="ghost" size="icon" aria-label="Mois précédent" onClick={() => setMonth(subMonths(month, 1))}><ChevronLeft /></Button>
            <Button variant="ghost" size="icon" aria-label="Mois suivant" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></Button>
          </div>
        </div>
        <div aria-hidden="true" className="grid grid-cols-7 gap-1 pb-1 text-center text-sm text-muted-foreground">{days.slice(0, 7).map(({ date }) => <span key={date.toISOString()}>{format(date, SHORT_DAY, { locale: dateLocale })}</span>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {days.map(({ date, gardes: ofDay, calls }) => (
            <button
              key={date.toISOString()} type="button" onClick={() => setDay(date)} aria-pressed={isSameDay(date, day)}
              aria-label={`${format(date, 'd MMMM yyyy', { locale: dateLocale })}, ${ofDay.length} garde(s)`}
              className={cn(
                'flex min-h-[4.5rem] min-w-0 flex-col gap-1 rounded-lg bg-secondary/50 p-1 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[5.5rem] md:p-1.5',
                !isSameMonth(date, month) && 'opacity-40', isSameDay(date, day) && 'bg-accent ring-2 ring-inset ring-blush hover:bg-accent',
              )}
            >
              <span className={cn('tabular grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm', isToday(date) && 'bg-primary font-semibold text-primary-foreground')}>{format(date, 'd')}</span>
              {ofDay.slice(0, 2).map((g) => <span key={g.id} title={typeGarde(g).label} className={cn('block truncate rounded-md px-1 py-0.5 text-xs font-semibold leading-tight max-sm:h-2 max-sm:p-0 max-sm:text-[0] xl:px-1.5', typeGarde(g).color)}>{typeGarde(g).court}</span>)}
              {calls > 0 && <span className="tabular flex items-center gap-1 px-1 text-xs text-muted-foreground"><Phone aria-hidden="true" className="h-3 w-3 shrink-0 sm:hidden" /> {calls} <span className="max-sm:sr-only">{calls > 1 ? 'appels' : 'appel'}</span></span>}
            </button>
          ))}
        </div>
      </section>

      <div className="space-y-4">
        <section className="space-y-3 rounded-3xl bg-secondary p-4">
          <h2 className="text-lg font-semibold first-letter:uppercase">{format(day, 'EEEE d MMMM', { locale: dateLocale })}</h2>
          {chosen.length === 0 && <EmptyState isCompact icon={Coffee} tone="menthe" title="Pas de garde ce jour-là" />}
          {chosen.map((garde) => (
            <article key={garde.id} className="space-y-2 rounded-xl bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <TypeBadge garde={garde} />
                <span className="tabular text-sm text-muted-foreground">{formatDate(garde.date_debut, 'dd/MM HH:mm')} - {formatDate(garde.date_fin, 'dd/MM HH:mm')}</span>
              </div>
              {garde.medecin_nom && <p translate="no" className="font-semibold">{garde.medecin_nom}</p>}
              <Zone garde={garde} />
              <Counts garde={garde} />
              {garde.appels?.length > 0 && <Calls calls={garde.appels} />}
              {new Date(garde.date_debut) > new Date() && canCancel(garde) && (
                <Button variant="ghost" size="sm" className="-ml-3 text-red-700" disabled={isCancelling} onClick={() => onCancel(garde)}>Annuler la garde</Button>
              )}
            </article>
          ))}
        </section>

        {next.length > 0 && (
          <section className="space-y-2 rounded-3xl border bg-card p-4">
            <h2 className="text-lg font-semibold">Prochaines gardes</h2>
            <ul className="-mx-2">
              {next.map((garde) => (
                <li key={garde.id}>
                  <button
                    type="button" onClick={() => { setDay(new Date(garde.date_debut)); setMonth(new Date(garde.date_debut)); }}
                    className="flex min-h-14 w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="tabular block font-semibold">{formatDate(garde.date_debut, `${SHORT_DAY} d MMM, HH:mm`)}</span>
                      <span translate="no" className="block truncate text-sm text-muted-foreground">{garde.medecin_nom}</span>
                    </span>
                    <TypeBadge garde={garde} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
