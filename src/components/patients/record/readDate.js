import { fold } from '../../measures/formula.js';

/** Mois en français, en néerlandais et en anglais, sans accents ; les abréviations sont acceptées. */
const MONTHS = [
  ['janvier', 'janv', 'januari', 'january', 'jan'], ['fevrier', 'fevr', 'fev', 'februari', 'february', 'feb'],
  ['mars', 'maart', 'march', 'mrt', 'mar'], ['avril', 'avr', 'april', 'apr'], ['mai', 'mei', 'may'],
  ['juin', 'juni', 'june', 'jun'], ['juillet', 'juil', 'juli', 'july', 'jul'], ['aout', 'augustus', 'august', 'aug'],
  ['septembre', 'september', 'sept', 'sep'], ['octobre', 'oktober', 'october', 'oct', 'okt'],
  ['novembre', 'november', 'nov'], ['decembre', 'december', 'dec'],
];
const NAMES = MONTHS.flat().sort((a, b) => b.length - a.length).join('|');
const monthOf = (name) => MONTHS.findIndex((names) => names.includes(name)) + 1;

const two = (n) => String(n).padStart(2, '0');
const iso = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const isDay = (year, month, day) => {
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day;
};

const START = '(?<![\\p{L}\\d])';
const END = '(?![\\p{L}\\d])';
const find = (text, source, start = START) => new RegExp(start + source + END, 'u').exec(text);
/** Pas la fin d'une date impossible, comme « 31/02/2020 ». */
const ALONE = '(?<![\\p{L}\\d/.-])';

const RELATIVE = [
  ['avant[- ]hier|eergisteren|(?:the )?day before yesterday', (d) => d.setDate(d.getDate() - 2), 'day'],
  ['hier|gisteren|yesterday', (d) => d.setDate(d.getDate() - 1), 'day'],
  ["aujourd.?hui|vandaag|today", () => {}, 'day'],
  ['(?:le )?mois (?:passe|dernier)|vorige maand|last month', (d) => d.setMonth(d.getMonth() - 1, 1), 'month'],
  ["(?:l.)?an(?:nee)? (?:passee?|derniere|dernier)|vorig jaar|last year", (d) => d.setFullYear(d.getFullYear() - 1, 0, 1), 'year'],
];

/**
 * Première date écrite dans un texte : « 16/12/1998 », « 16 décembre 1998 », « décembre 1998 », « 1998 », « hier ».
 * Un jour sans année (« le 16 décembre ») vaut pour toutes les années.
 *
 * @returns {{ kind: 'day' | 'month' | 'year' | 'yearly', start: string, rest: string } | null}  `start` : début du jour
 *   cherché (AAAA-MM-JJ, AAAA-MM, AAAA ou -MM-JJ) ; `rest` : le texte sans la date
 */
export function readDate(text, today = new Date()) {
  const written = fold(text);
  const take = (match, kind, start) => ({ kind, start, rest: `${written.slice(0, match.index)} ${written.slice(match.index + match[0].length)}`.replace(/\s+/g, ' ').trim() });
  const fullYear = (year) => (year.length === 4 ? Number(year) : Number(year) + (Number(year) > today.getFullYear() % 100 ? 1900 : 2000));

  let match = find(written, '(\\d{4})-(\\d{1,2})-(\\d{1,2})');
  if (match && isDay(+match[1], +match[2], +match[3])) return take(match, 'day', `${match[1]}-${two(+match[2])}-${two(+match[3])}`);

  match = find(written, '(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4}|\\d{2})');
  if (match && isDay(fullYear(match[3]), +match[2], +match[1])) return take(match, 'day', `${fullYear(match[3])}-${two(+match[2])}-${two(+match[1])}`);

  match = find(written, `(\\d{1,2})(?:er|e|st|nd|rd|th)?(?: (?:de|of|van))? (${NAMES})\\.?(?:,? (\\d{4}))?`);
  if (match && isDay(match[3] ? +match[3] : 2024, monthOf(match[2]), +match[1])) {
    const day = `-${two(monthOf(match[2]))}-${two(+match[1])}`;
    return match[3] ? take(match, 'day', match[3] + day) : take(match, 'yearly', day);
  }
  match = find(written, `(${NAMES})\\.? (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})`);
  if (match && isDay(+match[3], monthOf(match[1]), +match[2])) return take(match, 'day', `${match[3]}-${two(monthOf(match[1]))}-${two(+match[2])}`);

  match = find(written, `(${NAMES})\\.? (\\d{4})`);
  if (match) return take(match, 'month', `${match[2]}-${two(monthOf(match[1]))}`);
  match = find(written, '(0?[1-9]|1[0-2])/(\\d{4})', ALONE);
  if (match) return take(match, 'month', `${match[2]}-${two(+match[1])}`);

  for (const [source, move, kind] of RELATIVE) {
    match = find(written, `(?:${source})`);
    if (match) {
      const date = new Date(today);
      move(date);
      return take(match, kind, iso(date).slice(0, { day: 10, month: 7, year: 4 }[kind]));
    }
  }

  match = find(written, '(\\d{4})', ALONE);
  if (match && +match[1] >= 1900 && +match[1] <= today.getFullYear() + 1) return take(match, 'year', match[1]);
  return null;
}

/** @param {string} day  AAAA-MM-JJ */
export const isOn = (day, date) => (date.kind === 'yearly' ? day.endsWith(date.start) : day.startsWith(date.start));
