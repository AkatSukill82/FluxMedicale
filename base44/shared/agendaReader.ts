import ICAL from 'npm:ical.js@2.2.1';
import { AgendaError } from './agendaDownload.ts';
import { addDays, brusselsDate, brusselsMidnight, brusselsMinutes, TIME_ZONE } from './brussels.ts';

/**
 * Lit un agenda au format iCalendar (.ics) : Google, Outlook, Apple, Doctena…
 *
 * Le fichier vient de l'extérieur : rien n'y est cru. Seuls le titre, le début et la fin en sortent ;
 * la description, le lieu et les participants ne sont jamais rendus.
 */
const DAYS_BEFORE = 1;
const DAYS_AFTER = 120;
const MAX_EVENTS = 1500;
const MAX_TITLE = 120;
/** Une règle comme « chaque seconde » ou « chaque 31 février » tournerait sans fin. */
const MAX_STEPS = 20_000;
const MAX_STEPS_IN_ALL = 200_000;
/** Événements à lire en détail, une fois écartés ceux d'un autre temps ; dates ajoutées ou retirées à une série ; signes d'un événement. */
const MAX_READ = 5000;
const MAX_DATES = 2000;
const MAX_LENGTH = 200_000;
const MAX_ZONES = 100;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Un événement sans fin occupe la durée d'un rendez-vous ordinaire. */
const DEFAULT_LENGTH = 30 * MINUTE;

/** Ce qui marque un événement envoyé par FluxMed. Il ne doit pas revenir : les deux sens tourneraient en boucle. */
export const FLUXMED_NOTE = 'Détails dans FluxMed.';
export const FLUXMED_UID = '@fluxmed';

/** Outlook nomme les fuseaux à sa façon. */
const WINDOWS_ZONES: Record<string, string> = {
  'Romance Standard Time': 'Europe/Brussels', 'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest', 'Central European Standard Time': 'Europe/Warsaw',
  'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Helsinki', 'GTB Standard Time': 'Europe/Athens',
  'Turkey Standard Time': 'Europe/Istanbul', 'Russian Standard Time': 'Europe/Moscow', 'Morocco Standard Time': 'Africa/Casablanca',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles', 'tzone://Microsoft/Utc': 'UTC',
};

export type Appointment = { uid: string; title: string; date: string; heure_debut: string; heure_fin: string; duree_estimee: number };
export type Absence = { uid: string; start_time: string; end_time: string };
export type Calendar = {
  name: string;
  appointments: Appointment[];
  absences: Absence[];
  /** Identifiants présents mais illisibles : on ne sait pas s'ils ont changé. */
  unreadable: Set<string>;
  /** Aucun événement du tout, même passé : une panne y ressemble. */
  isEmpty: boolean;
  /** Fin de ce qui a été lu. Au-delà, ne pas trouver un événement ne veut rien dire. `isCut` : il y en avait trop. */
  until: number;
  isCut: boolean;
};

// deno-lint-ignore no-explicit-any
type Ical = any;
/** `wall` : l'heure affichée, comptée comme si elle était en UTC. */
type Moment = { wall: number; zone: string; isDay: boolean };

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterOf(zone: string): Intl.DateTimeFormat {
  const known = formatters.get(zone);
  if (known) return known;
  if (formatters.size >= MAX_ZONES) formatters.clear();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  formatters.set(zone, formatter);
  return formatter;
}

function zoneOf(name: string | undefined): string {
  if (!name || name.length > 100) return TIME_ZONE;
  // Certains logiciels écrivent « /freeassociation.sourceforge.net/Europe/Brussels ».
  const zone = WINDOWS_ZONES[name] || /[A-Z]\w+\/[A-Z][\w-]+$/.exec(name)?.[0] || name;
  try {
    formatterOf(zone);
    return zone;
  } catch {
    // Fuseau inventé par un logiciel : l'agenda d'un cabinet belge est à l'heure belge.
    return TIME_ZONE;
  }
}

/** Heure affichée dans ce fuseau à cet instant. */
function wallAt(instant: number, zone: string): number {
  const part = Object.fromEntries(formatterOf(zone).formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
}

/** Instant où une horloge de ce fuseau affiche cette heure. */
function instantOf({ wall, zone }: Moment): number {
  const offsetAt = (instant: number) => wallAt(instant, zone) - instant;
  const before = offsetAt(wall - DAY);
  const match = [before, offsetAt(wall + DAY)].find((offset) => offsetAt(wall - offset) === offset);
  // Une heure sautée au printemps : 2 h 30 devient 3 h 30, comme dans les autres agendas.
  return wall - (match ?? before);
}

const dayOf = (wall: number): string => new Date(wall).toISOString().slice(0, 10);
/** Une journée entière commence à minuit en Belgique, quel que soit le fuseau. */
const startOf = (moment: Moment): number => (moment.isDay ? brusselsMidnight(dayOf(moment.wall)).getTime() : instantOf(moment));

function momentOf(value: Ical, tzid?: string): Moment {
  const wall = Date.UTC(value.year, value.month - 1, value.day, value.hour, value.minute, value.second);
  if (!Number.isFinite(wall)) throw new Error('date illisible');
  return { wall, isDay: value.isDate, zone: value.zone === ICAL.Timezone.utcTimezone ? 'UTC' : zoneOf(tzid) };
}

function momentsIn(event: Ical, name: string): Moment[] {
  const values = event.getAllProperties(name).flatMap((property: Ical) => property.getValues().map((value: Ical) => ({ value, tzid: property.getParameter('tzid') })));
  if (values.length > MAX_DATES) throw new Error('trop de dates');
  // RDATE peut donner une période : seul son début compte.
  return values.map(({ value, tzid }: Ical) => momentOf(value.start || value, tzid));
}

/** Heure affichée, sans fuseau : une série se compte en heures d'horloge, pas en heures écoulées. */
function floating(wall: number): Ical {
  const [year, month, day, hour, minute, second] = new Date(wall).toISOString().split(/\D/).map(Number);
  return new ICAL.Time({ year, month, day, hour, minute, second, isDate: false }, ICAL.Timezone.localTimezone);
}

/** Fin d'une règle, en heures affichées. « Jusqu'au 30 juin » comprend le 30 juin. */
function lastWall(limit: Moment, first: Moment): number {
  if (limit.isDay) return limit.wall + DAY - 1000;
  return limit.zone === 'UTC' ? wallAt(limit.wall, first.isDay ? TIME_ZONE : first.zone) : limit.wall;
}

const textOf = (event: Ical, name: string): string => String(event.getFirstPropertyValue(name) ?? '');
/** Une ligne de texte simple, bornée, sans caractère de commande ni caractère invisible. */
const plainLine = (value: string, maxLength: number): string =>
  Array.from(value.replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim()).slice(0, maxLength).join('').trim();
const uidIn = (content: string): string => Array.from((/^UID[^:\r\n]*:(.*)$/im.exec(content)?.[1] || '').trim().slice(0, 1200)).slice(0, 300).join('');
/** Un événement unique, entièrement avant ou après la période lue, ne se lit pas : un agenda garde souvent des années d'archives. */
function isFarAway(content: string, first: string, last: string): boolean {
  if (/^(?:RRULE|RDATE|DURATION)\b/im.test(content)) return false;
  const days = Array.from(content.matchAll(/^(?:DTSTART|DTEND|RECURRENCE-ID)\b[^:\r\n]*:(\d{8})/gim), ([, day]) => day);
  return days.length > 0 && (days.every((day) => day < first) || days.every((day) => day > last));
}
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Découpe le fichier en événements : l'un d'eux, illisible, n'empêche pas de lire les autres. */
function splitEvents(text: string): { header: string; events: string[] } {
  const file = text.trim();
  if (!/^BEGIN:VCALENDAR\s/i.test(file) || !/\sEND:VCALENDAR$/i.test(file)) throw new Error('fichier incomplet');
  const [header, ...rest] = file.replace(/\r?\n[ \t]/g, '').split(/^BEGIN:VEVENT[ \t]*$/im);
  const events = rest.map((part) => {
    const end = part.search(/^END:VEVENT[ \t]*$/im);
    if (end < 0) throw new Error('fichier incomplet');
    return part.slice(0, end);
  });
  return { header, events };
}

/**
 * Invitation refusée, ou reçue d'un autre et restée sans réponse. N'importe qui peut en envoyer une à une adresse
 * connue : elle n'occupe l'agenda, et ne rappelle rien à un patient, qu'une fois acceptée.
 */
function isUnanswered(event: Ical, mine: Set<string>): boolean {
  const isMine = (property: Ical) => mine.has(String(property?.getFirstValue() ?? '').replace(/^mailto:/i, '').trim().toLowerCase());
  const answer = String(event.getAllProperties('attendee').find(isMine)?.getParameter('partstat') ?? '').toUpperCase();
  return answer === 'DECLINED' || (answer === 'NEEDS-ACTION' && !isMine(event.getFirstProperty('organizer')));
}

/**
 * Rendez-vous et absences d'un fichier iCalendar, de la veille à 120 jours.
 * Lève une erreur si le fichier est illisible ou coupé.
 *
 * @param isOurs  dit si cet identifiant est celui d'un événement envoyé par FluxMed
 * @param owners  adresses du médecin : une invitation à laquelle il n'a pas répondu n'est pas un rendez-vous
 */
export function readCalendar(text: string, isOurs: (uid: string) => boolean = () => false, owners: string[] = []): Calendar {
  const { header, events } = splitEvents(text);
  const name = plainLine((/^X-WR-CALNAME[^:\r\n]*:(.*)$/im.exec(header)?.[1] || '').replace(/\\(.)/g, '$1'), 60);
  const mine = new Set([name, ...owners].filter((address) => address.includes('@')).map((address) => address.trim().toLowerCase()));
  const today = brusselsDate();
  const from = brusselsMidnight(addDays(today, -DAYS_BEFORE)).getTime();
  let until = brusselsMidnight(addDays(today, DAYS_AFTER + 1)).getTime();

  let stepsInAll = 0;
  /** Débuts d'une série dans la période lue, en heures affichées. */
  function startsOfSeries(event: Ical, first: Moment, length: number): number[] {
    let steps = 0;
    const count = () => {
      steps += 1;
      stepsInAll += 1;
      if (steps > MAX_STEPS || stepsInAll > MAX_STEPS_IN_ALL) throw new Error('répétition sans fin');
    };
    // La bibliothèque cherche la date suivante sans limite : chaque pas est compté.
    const Bounded = class extends ICAL.RecurIterator {
      check_contracting_rules() { count(); return super.check_contracting_rules(); }
      increment_year(years: number) { count(); super.increment_year(years); }
    };
    const starts = new Set<number>(momentsIn(event, 'rdate').map(({ wall }) => wall));
    const rules = event.getAllProperties('rrule').map((property: Ical) => property.getFirstValue().clone());
    if (!rules.length) starts.add(first.wall);
    for (const rule of rules) {
      if (rule.until) rule.until = floating(lastWall(momentOf(rule.until), first));
      const iterator = new Bounded({ rule, dtstart: floating(first.wall) });
      for (let next = iterator.next(); next; next = iterator.next()) {
        const { wall } = momentOf(next);
        if (wall > until + DAY) break;
        starts.add(wall);
      }
    }
    const removed = momentsIn(event, 'exdate');
    const removedDays = new Set(removed.filter(({ isDay }) => isDay).map(({ wall }) => dayOf(wall)));
    const removedStarts = new Set(removed.filter(({ isDay }) => !isDay).map(startOf));
    return [...starts].filter((wall) => wall + length > from - DAY && !removedDays.has(dayOf(wall)) && !removedStarts.has(startOf({ ...first, wall })));
  }

  const compact = (day: string) => day.replaceAll('-', '');
  const [firstDay, lastDay] = [compact(addDays(today, -DAYS_BEFORE - 2)), compact(addDays(today, DAYS_AFTER + 2))];
  const near = events.filter((content) => !isFarAway(content, firstDay, lastDay));
  if (near.length > MAX_READ) throw new AgendaError('trop_grand');

  const unreadable = new Set<string>();
  const parsed = near.flatMap((content) => {
    try {
      if (content.length > MAX_LENGTH) throw new Error('événement trop long');
      const event = new ICAL.Component(ICAL.parse(`BEGIN:VEVENT${content}END:VEVENT`));
      const [first] = momentsIn(event, 'dtstart');
      const [occurrence] = momentsIn(event, 'recurrence-id');
      return [{ event, first, occurrence, uid: uidIn(content) || `sans-identifiant-${startOf(first)}` }];
    } catch {
      unreadable.add(uidIn(content));
      return [];
    }
  });
  /** Jours d'une série décrits à part : déplacés, renommés ou annulés une seule fois. */
  const apart = new Set(parsed.filter(({ occurrence }) => occurrence)
    .map(({ uid, occurrence }) => `${uid} ${occurrence.isDay ? dayOf(occurrence.wall) : startOf(occurrence)}`));

  const found: { uid: string; title: string; start: number; end: number; isAbsence: boolean }[] = [];
  const taken = new Set<string>();
  const times = new Map<string, number>();
  for (const { event, uid, first, occurrence } of parsed) {
    if (/^TRANSPARENT$/i.test(textOf(event, 'transp')) || /^CANCELLED$/i.test(textOf(event, 'status'))) continue;
    if (isUnanswered(event, mine)) continue;
    if (uid.endsWith(FLUXMED_UID) || textOf(event, 'description').includes(FLUXMED_NOTE) || isOurs(uid)) continue;
    try {
      const [last] = momentsIn(event, 'dtend');
      const written = last ? startOf(last) - startOf(first) : ((event.getFirstPropertyValue('duration') as Ical)?.toSeconds() ?? 0) * 1000;
      const length = written > 0 ? written : first.isDay ? DAY : DEFAULT_LENGTH;
      const isSeries = !occurrence && (event.hasProperty('rrule') || event.hasProperty('rdate'));
      const isPrivate = /^(PRIVATE|CONFIDENTIAL)$/i.test(textOf(event, 'class'));
      const title = plainLine(textOf(event, 'summary'), MAX_TITLE);

      for (const wall of isSeries ? startsOfSeries(event, first, length) : [first.wall]) {
        const start = startOf({ ...first, wall });
        // Une journée finit à minuit, même le jour où elle compte 23 ou 25 heures.
        const end = first.isDay ? brusselsMidnight(dayOf(wall + Math.round(length / DAY) * DAY)).getTime() : start + length;
        if (start >= until || end <= from) continue;
        if (isSeries && (apart.has(`${uid} ${start}`) || apart.has(`${uid} ${dayOf(wall)}`))) continue;
        // Le jour d'origine, sans l'heure : une série qui passe de 9 h à 9 h 30 garde ses patients.
        const day = isSeries || occurrence ? ` ${brusselsDate(new Date(occurrence ? startOf(occurrence) : start))}` : '';
        // Le même identifiant deux fois : un numéro le distingue, sans recompter depuis le début.
        let key = `${uid}${day}`;
        let n = times.get(key) || 0;
        while (n > 0 ? taken.has(`${uid}${day} ${n + 1}`) : taken.has(key)) n += 1;
        times.set(`${uid}${day}`, n + 1);
        if (n > 0) key = `${uid}${day} ${n + 1}`;
        taken.add(key);
        // Une journée entière, ou une plage qui passe la nuit : personne ne consulte aussi longtemps. Un événement
        // privé n'est qu'une plage prise : son titre ne regarde pas le cabinet.
        const isAbsence = isPrivate || first.isDay || length >= 23 * HOUR || brusselsDate(new Date(start)) !== brusselsDate(new Date(end - 1));
        if (isAbsence || start >= from) found.push({ uid: key, title, start, end, isAbsence });
      }
    } catch {
      unreadable.add(uid);
    }
  }

  found.sort((a, b) => a.start - b.start);
  if (found.length > MAX_EVENTS) until = found[MAX_EVENTS].start;
  const kept = found.slice(0, MAX_EVENTS);
  return {
    name,
    appointments: kept.filter(({ isAbsence }) => !isAbsence).map(({ uid, title, start, end }) => {
      const debut = brusselsMinutes(new Date(start));
      const fin = Math.min(debut + Math.max(1, Math.round((end - start) / MINUTE)), 24 * 60 - 1);
      return { uid, title, date: brusselsDate(new Date(start)), heure_debut: clock(debut), heure_fin: clock(fin), duree_estimee: fin - debut };
    }),
    absences: kept.filter(({ isAbsence }) => isAbsence).map(({ uid, start, end }) => ({
      uid, start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(),
    })),
    unreadable, isEmpty: events.length === 0, until, isCut: found.length > MAX_EVENTS,
  };
}
