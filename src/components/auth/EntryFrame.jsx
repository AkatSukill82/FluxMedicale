import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import Logo from '@/components/Logo';
import OtherLanguage from '@/components/OtherLanguage';
import { glide } from '@/lib/motion';

/** Heure courante, mise à jour au changement de minute et au réveil de l'appareil. */
function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer;
    const tick = () => {
      clearTimeout(timer);
      setNow(new Date());
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

const HOURS = Array.from({ length: 12 }, (_, hour) => hour);

function WallClock({ now, className }) {
  const minutes = now.getMinutes();
  const hours = (now.getHours() % 12) + minutes / 60;
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
      <circle cx="100" cy="100" r="100" className="fill-card" />
      <g className="stroke-primary" strokeLinecap="round">
        {HOURS.map((hour) => (
          <line
            key={hour} x1="100" x2="100" y1="13" y2={hour % 3 ? 19 : 27}
            strokeWidth={hour % 3 ? 2.5 : 5} transform={`rotate(${hour * 30} 100 100)`}
          />
        ))}
        <line x1="100" y1="100" x2="100" y2="55" strokeWidth="9" transform={`rotate(${hours * 30} 100 100)`} />
        <line x1="100" y1="100" x2="100" y2="35" strokeWidth="6" transform={`rotate(${minutes * 6} 100 100)`} />
      </g>
      <circle cx="100" cy="100" r="9" className="fill-primary" />
      <circle cx="100" cy="100" r="4" className="fill-blush" />
    </svg>
  );
}

// Gardé hors du composant : le cadre est remonté d'un écran à l'autre.
let shownTitle = null;

/** L'écran suivant glisse à sa place ; le premier affiché ne bouge pas. */
function useStepMotion(title) {
  const step = useRef(null);
  useLayoutEffect(() => {
    if (shownTitle && shownTitle !== title) glide(step.current, { x: 20, fade: true });
    shownTitle = title;
  }, [title]);
  return step;
}

const DEMO_NOTICE = "Version de démonstration : n'y entrez aucun vrai patient.";

/**
 * Cadre des écrans vus avant d'entrer dans l'application : connexion, code, accès refusé.
 * Une tablette laissée sans activité s'arrête ici : elle montre l'heure, jamais un dossier.
 */
export default function EntryFrame({ title, intro, children }) {
  const now = useMinute();
  const step = useStepMotion(title);
  const time = format(now, 'HH:mm');
  const day = format(now, 'EEEE d MMMM', { locale: dateLocale });

  return (
    <ThemeProvider>
      <div className="fond-app flex min-h-dvh flex-col pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] md:items-center md:justify-center md:p-6 md:pl-[max(1.5rem,env(safe-area-inset-left,0px))] md:pr-[max(1.5rem,env(safe-area-inset-right,0px))]">
        <div className="flex items-center justify-between gap-4 px-6 py-4 [padding-top:max(1rem,env(safe-area-inset-top))] md:hidden">
          <Brand />
          <p className="tabular text-right leading-tight"><span className="font-semibold">{time}</span>, {day}</p>
        </div>

        <div className="grid w-full flex-1 grid-rows-1 rounded-t-[2rem] bg-background md:min-h-[min(47rem,calc(100dvh-3rem))] md:max-w-[68rem] md:flex-none md:grid-cols-2 md:rounded-[2.25rem] md:p-3">
          <main className="flex min-w-0 flex-col px-6 pb-8 pt-9 sm:px-12 md:px-8 md:py-6 lg:px-14">
            <div className="mx-auto hidden w-full max-w-[26rem] items-center justify-between md:flex"><Brand /><OtherLanguage className="-mr-3" /></div>
            <div ref={step} className="mx-auto w-full max-w-[26rem] md:my-auto md:py-5">
              <h1 className="text-[2.125rem] font-semibold leading-tight">{title}</h1>
              {intro && <p className="mt-2 text-lg leading-snug text-muted-foreground">{intro}</p>}
              <div className="mt-7">{children}</div>
            </div>
            <div className="mx-auto mt-auto w-full max-w-[26rem] pt-8 text-muted-foreground md:hidden">
              <p>{DEMO_NOTICE}</p>
              <div className="-mx-3 mt-1"><OtherLanguage /></div>
            </div>
          </main>

          <aside className="hidden grid-rows-[1fr_auto_1fr] justify-items-center rounded-[1.5rem] bg-blush px-8 py-6 text-center text-blue-900 md:grid">
            <div className="row-start-2 grid w-full justify-items-center">
              <WallClock now={now} className="w-full max-w-[18rem]" />
              <p className="tabular mt-7 text-[3.25rem] font-semibold leading-none">{time}</p>
              <p className="mt-2 text-xl first-letter:uppercase">{day}</p>
            </div>
            <p className="row-start-3 mt-6 self-end text-balance">{DEMO_NOTICE}</p>
          </aside>
        </div>
      </div>
    </ThemeProvider>
  );
}

function Brand() {
  return (
    <a href="/" className="inline-flex min-h-11 items-center gap-2.5 rounded-full pr-2 text-xl font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Logo className="h-10 w-10" /> FluxMed
    </a>
  );
}

/** Ligne d'information ou d'erreur, au-dessus d'un formulaire. */
export function EntryNotice({ tone = 'info', children }) {
  if (!children) return null;
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={tone === 'error'
        ? 'mb-5 rounded-2xl bg-red-50 px-4 py-3 font-medium text-red-800'
        : 'mb-5 rounded-2xl bg-secondary px-4 py-3'}
    >
      {children}
    </p>
  );
}
