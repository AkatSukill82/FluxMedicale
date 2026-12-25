/**
 * Dates du cabinet.
 *
 * Les fonctions tournent en UTC alors que l'agenda est tenu à l'heure belge.
 * `new Date().toISOString().split('T')[0]` donne donc la veille entre minuit et
 * 1 h (2 h en été), et `new Date('2026-07-01T09:00')` désigne 11 h à Bruxelles.
 */
export const TIME_ZONE = 'Europe/Brussels';

function parts(date: Date): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date)) out[p.type] = p.value;
  return out;
}

/** Date du jour en Belgique, 'YYYY-MM-DD'. */
export function brusselsDate(date = new Date()): string {
  const p = parts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Minutes écoulées depuis minuit en Belgique. */
export function brusselsMinutes(date = new Date()): number {
  const p = parts(date);
  return Number(p.hour) * 60 + Number(p.minute);
}

/** Ajoute des jours à une date 'YYYY-MM-DD', sans passer par un fuseau. */
export function addDays(day: string, count: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}

/** Jours calendaires entre deux dates 'YYYY-MM-DD' (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Instant UTC d'une heure belge : le jour, et les minutes depuis minuit. */
export function brusselsInstant(day: string, minutes: number): Date {
  const utc = Date.parse(`${day}T00:00:00Z`) + minutes * 60_000;
  // Date ou heure illisible : une date invalide, pas une panne. Une seule fiche abîmée fermerait sinon tout l'agenda.
  if (Number.isNaN(utc)) return new Date(NaN);
  // Le décalage est mesuré à l'instant recherché : +1 h ou +2 h selon la saison.
  for (const hours of [1, 2]) {
    const candidate = new Date(utc - hours * 3_600_000);
    if (brusselsDate(candidate) === day && brusselsMinutes(candidate) === minutes) return candidate;
  }
  return new Date(utc);
}

/** Instant UTC correspondant à minuit, heure belge, du jour donné. */
export const brusselsMidnight = (day: string): Date => brusselsInstant(day, 0);

/**
 * Date et heure locales pour Google Calendar, à accompagner de `timeZone`.
 * Le débordement après minuit passe au jour suivant.
 */
export function localDateTime(day: string, minutes: number): string {
  const date = addDays(day, Math.floor(minutes / 1440));
  const rest = ((minutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(rest / 60)).padStart(2, '0');
  const mm = String(rest % 60).padStart(2, '0');
  return `${date}T${hh}:${mm}:00`;
}

/** 'HH:mm' (ou 'HH:mm:ss') en minutes, NaN si illisible. */
export function timeToMinutes(time?: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(time || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}
