import { format, isValid, parseISO } from 'date-fns';
import { dateLocale } from '../i18n/dateLocale.js';
import { LANG } from '../i18n/language.js';

/** Une date en lettres : « 1er janvier 2027 », mais « 1 januari 2027 ». '' si elle n'est pas connue. */
export function longDate(value, pattern = 'd MMMM yyyy') {
  const date = typeof value === 'string' ? parseISO(value) : value;
  if (!date || !isValid(date)) return '';
  const text = format(date, pattern, { locale: dateLocale });
  return LANG === 'fr' ? text.replace(/(^| )1 /, '$11er ') : text;
}
