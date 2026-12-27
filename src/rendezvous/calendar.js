/** Date écrite en toutes lettres dans la langue du patient : « lundi 11 janvier ». */
export const showDay = (date, language) => new Intl.DateTimeFormat({ nl: 'nl-BE', en: 'en-GB' }[language] || 'fr-BE', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
}).format(new Date(`${date}T00:00:00Z`));

const stamp = (instant) => `${new Date(instant).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
const escapeText = (text) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
/** Une ligne iCalendar ne dépasse pas 75 octets : la suite va à la ligne, précédée d'un espace. */
const fold = (line) => line.replace(/.{36}(?=.)/gu, '$&\r\n ');

/**
 * Rendez-vous à ajouter au calendrier du patient, au format .ics. Ni motif, ni coordonnées.
 *
 * @param {{ debut: string, fin: string }} appointment  instants donnés par le serveur
 * @param {{ title: string, place: string, note: string }} texts  déjà dans la langue du patient
 */
export const calendarFile = ({ debut, fin }, { title, place, note }) => [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FluxMed//Rendez-vous//FR', 'BEGIN:VEVENT',
  `UID:${stamp(debut)}-${crypto.randomUUID()}@fluxmed`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(debut)}`, `DTEND:${stamp(fin)}`,
  `SUMMARY:${escapeText(title)}`, ...(place ? [`LOCATION:${escapeText(place)}`] : []), `DESCRIPTION:${escapeText(note)}`,
  'END:VEVENT', 'END:VCALENDAR', '',
].map(fold).join('\r\n');
