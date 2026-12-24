import { LOCALE } from '../i18n/language.js';

const EUROS = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'EUR' });

/** Montant en euros, écrit à la belge : 1 234,50 €. */
// Le séparateur de milliers fin (U+202F) n'existe pas dans les polices des PDF.
export const formatEuros = (euros) => EUROS.format(Number(euros) || 0).replace(/\u202f/g, '\u00a0');

/** Les entités gardent leurs montants en centimes. */
export const formatCents = (cents) => formatEuros((Number(cents) || 0) / 100);
