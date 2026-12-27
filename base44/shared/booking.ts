import { isDoctor } from './auth.ts';
import { addDays, brusselsDate, brusselsInstant, brusselsMidnight, brusselsMinutes, timeToMinutes } from './brussels.ts';
import { asText } from './input.ts';
import { inAgendaOf, practiceStamp } from './practice.ts';
import { findAll } from './records.ts';

/**
 * Page publique où un patient prend rendez-vous : ses réglages, et les heures encore libres.
 *
 * L'écran du médecin écrit les réglages par « bookingSettings », le patient réserve par « publicBooking ».
 * Les deux passent par ici : une heure que la page ne montre pas ne se réserve pas non plus.
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
type Range = { jour: number; debut: string; fin: string };
export type Settings = { horaires: Range[]; duree: number; delai_minutes: number; accueil: string };

/** Tant que le médecin n'a rien réglé. Samedi et dimanche fermés. */
export const DEFAULTS: Settings = {
  horaires: [1, 2, 3, 4, 5].map((jour) => ({ jour, debut: '08:00', fin: '18:00' })), duree: 30, delai_minutes: 120, accueil: '',
};
export const DUREES = [10, 15, 20, 30, 45, 60];
export const DELAIS = [0, 60, 120, 240, 1440, 2880];
export const MAX_RANGES = 3;
export const MAX_WELCOME = 200;
export const MAX_DAYS_AHEAD = 90;

/** Coordonnées du patient : mêmes formes que src/rendezvous/fields.js. */
export const RE_NAME = /^[\p{L}\p{M}\s'’-]{1,60}$/u;
export const RE_PHONE = /^[+0-9][0-9\s./-]{7,19}$/;
export const RE_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Statuts qui ne prennent plus la place. */
export const FREED = ['Annulé', 'Report'];

/** Adresse de la page : src/rendezvous/path.js la reconnaît, un essai le vérifie. */
export const bookingAddress = (origin: string, code: string): string => `${origin}/rendez-vous/${code}`;

/** 32 signes, sans « l », « o », « 0 » ni « 1 » qui se confondent sur une affiche : 60 bits au hasard. */
const LETTERS = '23456789abcdefghijkmnpqrstuvwxyz';
const RE_CODE = /^[2-9a-km-np-z]{12}$/;
export const newCode = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => LETTERS[byte % 32]).join('');

const RE_LINK = /^[\w-]{43}$/;
/** Le code d'annulation vient de la page du patient : seule sa forme exacte est acceptée. */
export const isCancelCode = (value: unknown): value is string => typeof value === 'string' && RE_LINK.test(value);
export async function hashCancelCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rendez-vous:${code}`));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

type ReadSecret = (name: string) => string | undefined;
export const allowedOrigins = (read: ReadSecret): string[] =>
  (read('PUBLIC_BOOKING_ALLOWED_ORIGINS') || '').split(',').map((origin) => origin.trim()).filter(Boolean);

/** Secrets de Base44 encore à remplir, par leur nom. `origin` : adresse de l'app, qui doit figurer parmi les autorisées. */
export function missingKeys(read: ReadSecret, origin: string | null = null): string[] {
  const origins = allowedOrigins(read);
  const isOriginMissing = origin ? !origins.includes(origin) : !origins.length;
  return [
    ...['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'BOOKING_IP_SALT'].filter((name) => !read(name)),
    ...(isOriginMissing ? ['PUBLIC_BOOKING_ALLOWED_ORIGINS'] : []),
  ];
}

export const settingsOf = (page?: Row | null): Settings => ({
  horaires: page?.horaires?.length ? page.horaires : DEFAULTS.horaires,
  duree: page?.duree || DEFAULTS.duree,
  delai_minutes: page?.delai_minutes ?? DEFAULTS.delai_minutes,
  accueil: page?.accueil || '',
});

/** Réglages envoyés par l'écran, ou la phrase qui dit ce qui ne va pas. */
export function readSettings(body: Row): Settings | string {
  const { duree, delai_minutes } = body;
  if (!DUREES.includes(duree) || !DELAIS.includes(delai_minutes)) return 'Choisissez une durée et un délai dans la liste.';
  if (!Array.isArray(body.horaires) || !body.horaires.length) return 'Ouvrez au moins un jour de la semaine.';
  if (body.horaires.length > 7 * MAX_RANGES) return `${MAX_RANGES} plages au plus par jour.`;
  const horaires: Range[] = body.horaires.map((range: Row | null) => ({ jour: range?.jour, debut: range?.debut, fin: range?.fin }));
  const isRange = ({ jour, debut, fin }: Range) => Number.isInteger(jour) && jour >= 1 && jour <= 7
    && [debut, fin].every((time) => typeof time === 'string' && RE_TIME.test(time));
  if (!horaires.every(isRange)) return 'Une heure manque ou n\'est pas correcte.';
  horaires.sort((a, b) => a.jour - b.jour || a.debut.localeCompare(b.debut));
  if (horaires.some(({ debut, fin }) => timeToMinutes(fin) - timeToMinutes(debut) < duree)) return 'Chaque plage doit laisser la place à au moins un rendez-vous.';
  if (horaires.some((range, i) => i > 0 && horaires[i - 1].jour === range.jour && range.debut < horaires[i - 1].fin)) return 'Deux plages du même jour se chevauchent.';
  if (horaires.some(({ jour }) => horaires.filter((range) => range.jour === jour).length > MAX_RANGES)) return `${MAX_RANGES} plages au plus par jour.`;
  return { horaires, duree, delai_minutes, accueil: asText(body.accueil, MAX_WELCOME).replace(/\s+/g, ' ') };
}

/** Le médecin travaille-t-il encore là où il a ouvert sa page ? Une affiche ne doit pas mener à un autre cabinet. */
export const isStillThere = (page: Row, doctor: Row): boolean => page.cabinet_id === practiceStamp(doctor).cabinet_id;

/** Page ouverte que désigne ce code, ou `null` : code inconnu, page coupée, médecin parti. L'appelant répond pareil aux trois. */
export async function openPage(db: Row, code: unknown): Promise<{ page: Row; doctor: Row } | null> {
  if (typeof code !== 'string' || !RE_CODE.test(code)) return null;
  const [page] = await db.BookingPage.filter({ code, actif: true }, 'created_date', 1);
  if (!page) return null;
  const [doctor] = await db.User.filter({ id: page.medecin_id }, 'email', 1);
  return isDoctor(doctor) && isStillThere(page, doctor) ? { page, doctor } : null;
}

/** Noms montrés au patient. Sans nom, un compte Base44 porte parfois l'adresse e-mail : elle ne sort jamais. */
export async function publicNames(db: Row, doctor?: Row | null): Promise<{ medecin: string; cabinet: string }> {
  const name = String(doctor?.full_name || '');
  const cabinet = doctor?.cabinet_membre === 'oui' && doctor.cabinet_id ? await db.Cabinet.get(doctor.cabinet_id).catch(() => null) : null;
  return { medecin: name.includes('@') ? '' : name, cabinet: cabinet?.nom || '' };
}

const toTime = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const weekday = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** Minutes prises un jour donné. Une fiche sans heure lisible ne prend aucune place. */
function appointmentRange(rdv: Row) {
  const start = timeToMinutes(rdv.heure_debut);
  const end = timeToMinutes(rdv.heure_fin);
  return { day: String(rdv.date).slice(0, 10), start, end: end > start ? end : start + (Number(rdv.duree_estimee) || 30) };
}

/** Heure affichée d'un instant, et non durée depuis minuit : elles diffèrent aux changements d'heure. */
const localTime = (instant: string) => ({ day: brusselsDate(new Date(instant)), minute: brusselsMinutes(new Date(instant)) });

/**
 * Heures encore libres, jour par jour, de `first` à `last`. Un jour fermé n'y figure pas ; un jour complet
 * a une liste vide. Un congé donne aussi « complet » : la page ne dit pas pourquoi.
 */
export async function freeTimes(db: Row, doctor: Row, settings: Settings, first: string, last = first): Promise<Map<string, string[]>> {
  const agenda = inAgendaOf(doctor);
  const [appointments, blocks] = await Promise.all([
    findAll(db.RendezVous, { medecin_assigne: doctor.email, date: { $gte: first, $lte: last }, statut: { $nin: FREED }, ...agenda }),
    findAll(db.CalendarSlot, {
      medecin_email: doctor.email, type: 'Bloque', ...agenda,
      end_time: { $gte: brusselsMidnight(first).toISOString() }, start_time: { $lte: brusselsMidnight(addDays(last, 1)).toISOString() },
    }),
  ]);
  const booked = appointments.map(appointmentRange);
  const away = blocks.filter((block) => Date.parse(block.end_time) > Date.parse(block.start_time))
    .map((block) => ({ from: localTime(block.start_time), to: localTime(block.end_time) }));
  const soonest = localTime(new Date(Date.now() + settings.delai_minutes * 60_000).toISOString());

  const free = new Map<string, string[]>();
  for (let day = first; day <= last; day = addDays(day, 1)) {
    if (day < soonest.day) continue;
    const starts = settings.horaires.filter(({ jour }) => jour === weekday(day)).flatMap(({ debut, fin }) => {
      const [from, to] = [timeToMinutes(debut), timeToMinutes(fin)];
      return Array.from({ length: Math.max(0, Math.floor((to - from) / settings.duree)) }, (_, i) => from + i * settings.duree);
    }).filter((start) => day > soonest.day || start > soonest.minute);
    if (!starts.length) continue;
    const taken = [
      ...booked.filter((range) => range.day === day),
      ...away.filter(({ from, to }) => from.day <= day && to.day >= day)
        .map(({ from, to }) => ({ start: from.day < day ? 0 : from.minute, end: to.day > day ? 1440 : to.minute })),
    ];
    free.set(day, starts.filter((start) => !taken.some(({ start: from, end: to }) => start < to && from < start + settings.duree)).map(toTime));
  }
  return free;
}

/** Ce que le patient sait de son rendez-vous. `debut` et `fin` : instants, pour son calendrier. */
export function appointmentView(rdv: Row) {
  const { day, start, end } = appointmentRange(rdv);
  return {
    date: day, heure_debut: toTime(start), heure_fin: toTime(end),
    debut: brusselsInstant(day, start).toISOString(), fin: brusselsInstant(day, end).toISOString(),
  };
}

/** Fin de l'annulation en ligne : le temps de rendre l'heure à un autre patient. */
const CANCEL_BEFORE_MS = 120 * 60_000;

/** Où en est ce rendez-vous pour le patient qui a le lien d'annulation. */
export function stateOf(rdv: Row): 'prevu' | 'annule' | 'trop_tard' {
  if (FREED.includes(rdv.statut)) return 'annule';
  const start = brusselsInstant(String(rdv.date).slice(0, 10), timeToMinutes(rdv.heure_debut)).getTime();
  return ['Planifié', 'Confirmé'].includes(rdv.statut) && !rdv.arrive_a && start - Date.now() > CANCEL_BEFORE_MS ? 'prevu' : 'trop_tard';
}
