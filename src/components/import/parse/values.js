/** Dates, NISS et clés : les valeurs lues sont vérifiées, jamais complétées. */

export const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

const pad = (value, length = 2) => String(value).padStart(length, '0');

/** Jour réel au format AAAA-MM-JJ, ou null. Avant 1850, c'est une date de remplissage. */
export function isoDay(year, month, day) {
  const [y, m, d] = [year, month, day].map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (!(y >= 1850 && y <= 2200) || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export const frenchDay = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

/**
 * Date écrite en texte. `iso` n'est rempli que pour un jour complet ; une date partielle garde
 * son texte, et `last` donne le dernier jour possible pour savoir si elle est passée.
 */
export function readDate(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const complete = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s+Z].*|-\d\d:\d\d)?$/)
    || text.match(/^((?:18|19|20)\d{2})(\d{2})(\d{2})$/);
  if (complete) {
    const iso = isoDay(complete[1], complete[2], complete[3]);
    return { iso, last: iso, text: iso ? frenchDay(iso) : text };
  }
  const belgian = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s.*)?$/);
  if (belgian) {
    const iso = isoDay(belgian[3], belgian[2], belgian[1]);
    return { iso, last: iso, text: iso ? frenchDay(iso) : text };
  }
  const month = text.match(/^(\d{4})-(\d{2})(?:Z|[+-]\d\d:\d\d)?$/) || text.match(/^(\d{1,2})[/.](\d{4})$/)?.slice(0).reverse();
  if (month) {
    const [y, m] = /^\d{4}$/.test(month[0]) ? [month[0], month[1]] : [month[1], month[2]];
    if (isoDay(y, m, 1)) {
      const end = new Date(Date.UTC(Number(y), Number(m), 0)).getUTCDate();
      return { iso: null, last: isoDay(y, m, end), text: `${pad(m)}/${y}` };
    }
  }
  const year = text.match(/^(\d{4})(?:Z|[+-]\d\d:\d\d)?$/)?.[1];
  if (year && isoDay(year, 12, 31)) return { iso: null, last: `${year}-12-31`, text: year };
  return { iso: null, last: null, text };
}

/** Jour et heure en ISO complet. Sans fuseau, c'est l'heure du poste, comme dans l'ancien logiciel. */
export function isoDateTime(day, time) {
  const clock = String(time ?? '').trim().match(/^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/);
  // Sans heure connue : midi, pour rester sur le bon jour quel que soit le fuseau
  const [h, m, s, zone] = clock ? [clock[1], clock[2], clock[3] || '00', clock[4] || ''] : ['12', '00', '00', ''];
  const date = new Date(`${day}T${h}:${m}:${s}${zone}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * NISS vérifié par ses deux chiffres de contrôle, ou null.
 * Beaucoup d'exports perdent le zéro de tête : on ne le remet que si le contrôle ET la date
 * de naissance le confirment.
 */
export function readNiss(raw, birthDate) {
  const digits = String(raw ?? '').replace(/[\s.\-/]/g, '');
  if (!/^\d{10,11}$/.test(digits)) return null;
  const niss = digits.padStart(11, '0');
  const body = Number(niss.slice(0, 9));
  const check = Number(niss.slice(9));
  const births = [[1900, 97 - (body % 97)], [2000, 97 - ((2_000_000_000 + body) % 97)]]
    .filter(([, expected]) => expected === check)
    .map(([century]) => {
      const month = Number(niss.slice(2, 4));
      return isoDay(century + Number(niss.slice(0, 2)), month % 20, niss.slice(4, 6));
    });
  // Le numéro 000 ou 999 d'un même jour n'est jamais attribué
  if (!births.length || ['000', '999'].includes(niss.slice(6, 9))) return null;
  const restored = digits.length === 10;
  if (restored && !births.includes(birthDate)) return null;
  const known = births.filter(Boolean);
  return {
    niss,
    restored,
    birthDate: known.length === 1 ? known[0] : null,
    // Numéro bis (mois + 20) : sexe inconnu, le numéro d'ordre ne le dit pas
    gender: Number(niss.slice(2, 4)) > 20 && Number(niss.slice(2, 4)) <= 32 ? null : Number(niss.slice(6, 9)) % 2 ? 'male' : 'female',
  };
}

/** Texte comparable : sans accents, sans ponctuation, en minuscules. */
export const plain = (text) => String(text ?? '')
  .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Empreinte courte et stable (cyrb53) : la même donnée redonne la même clé à chaque reprise. */
export function hash(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
}

/** Ce qui n'est pas repris, compté par nature et par raison. */
export function addIgnored(list, what, reason, count = 1) {
  const known = list.find((entry) => entry.label === what && entry.reason === reason);
  if (known) known.count += count;
  else list.push({ label: what, reason, count });
}
