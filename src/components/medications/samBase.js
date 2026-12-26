/**
 * Liste officielle des médicaments vendus en Belgique (SAM v2), écrite par scripts/medicaments/generer.mjs.
 * Fonctions pures, sans React. Les montants sont en centimes, tels que publiés par l'État.
 */
import { LANG } from '../../i18n/language.js';
import { norm, shape } from '../prescriptions/interactionBase.js';

/** SAM demande de prévenir le médecin quand la liste a plus de trois jours. */
export const MAX_AGE_DAYS = 3;
export const ageInDays = (date, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(date)) / 86_400_000));

/** Une liste reçue du serveur ne remplace celle de l'app que si elle est complète et plus récente. */
export const isNewerList = (list, current) => !!list && /^\d{4}-\d{2}-\d{2}$/.test(list.date) && list.version > current.version
  && ['substances', 'forms', 'companies', 'impacts', 'paragraphs'].every((name) => list[name] && typeof list[name] === 'object')
  && Array.isArray(list.products) && list.products.length > current.products.length * 0.9;

// ─── Recherche ───
/** « 1g », « 1 000 mg » et « 1000mg » s'écrivent pareil, comme « 0,5 » et « 0.5 » ou « µg » et « mcg ». */
const written = (text) => norm(String(text ?? '').toLowerCase()
  .replace(/[µμ]g/g, 'mcg')
  .replace(/(\d)[ \u00a0\u202f](?=000\b)/g, '$1')
  .replace(/(\d)\s*(mg|mcg|g|ml|ui|ie)\b/g, '$1 $2')
  .replace(/(\d+(?:[.,]\d+)?) g\b/g, (_, grams) => `${Number(grams.replace(',', '.')) * 1000} mg`)
  .replace(/(\d)[.,](?=\d)/g, '$1v'));
const isNumber = (word) => /^\d/.test(word);

/** « Eliquis 5 mg (Abacus Medicine) » : la firme entre parenthèses est celle qui importe la boîte d'un autre pays. */
const isImported = (name, firms) => [...name.matchAll(/\(([^)]+)\)/g)].some(([, text]) => firms.has(norm(text)));

/** Chaque mot cherché commence un mot du médicament. Un nombre doit être entier, sauf s'il est encore en train d'être tapé. */
const matches = (words, shapes, asked) => asked.every(({ word, form, isLast }) => (isNumber(word)
  ? words.some((w) => w === word || (isLast && w.startsWith(word)))
  : words.some((w) => w.startsWith(word)) || (form.length > 2 && shapes.some((w) => w.startsWith(form)))));

const byName = new Intl.Collator('fr', { numeric: true }).compare;

export function createSamBase(list) {
  const lang = LANG === 'nl' ? 1 : 0;
  const firms = new Set(Object.values(list.companies).map(norm));
  const entries = list.products.flatMap((product) => product[6].map((pack) => {
    const names = written(`${pack[1]} ${pack[2]}`);
    const substance = written((list.substances[product[0]] || []).join(' '));
    const words = [...new Set(`${names} ${substance}`.split(' '))];
    return { product, pack, words, shapes: words.map(shape), starts: [pack[1], pack[2]].map((name) => shape(written(name))), substance: shape(substance), isImport: isImported(pack[1], firms) };
  }));
  const byCode = new Map(entries.map((entry) => [entry.pack[0], entry]));

  /** Fiche d'une boîte, comme les écrans la lisent. */
  const describe = ({ product, pack }) => {
    const [substance, form, strength, company, atc, group] = product;
    const [cnk, fr, nl, size, price, cti, cbip, isHospital, terms, shortage, endOfSale] = pack;
    const usual = terms.find(([chapter, category]) => chapter !== 'IV' && category !== 'J');
    const agreed = terms.filter(([chapter]) => chapter === 'IV');
    const young = terms.find(([, category]) => category === 'J');
    const term = usual || agreed[0];
    return {
      cnk,
      product_name: lang ? nl : fr,
      substance_name: list.substances[substance]?.[lang],
      // Le contrôle des interactions connaît les substances par leur nom français.
      dci: list.substances[substance]?.[0],
      atc_code: atc || undefined,
      form: list.forms[form]?.[lang],
      strength: strength ? strength[0] : undefined,
      unit: strength ? strength[1] : undefined,
      package_size: size,
      manufacturer: list.companies[company],
      public_price: price ?? undefined,
      reimbursement: term ? {
        category: term[1], chapter: term[0], patient_share_bim: term[2], patient_share: term[3],
        // Plusieurs paragraphes, plusieurs montants : l'écran le dit au lieu d'en choisir un.
        varies: !usual && agreed.length > 1,
      } : null,
      contraception_share: young ? young[3] : undefined,
      chapter_iv: agreed.length ? {
        required: !usual,
        paragraphs: [...new Set(agreed.flatMap((one) => one[4]))].map((code) => ({ code, title: list.paragraphs[code]?.[lang] })),
      } : null,
      shortage: shortage ? { since: shortage[0], until: shortage[1] || undefined, advice: list.impacts[shortage[2]]?.[lang] } : null,
      end_of_sale: endOfSale || undefined,
      is_hospital: !!isHospital,
      group: group || undefined,
      links: {
        cbip: cbip ? (lang ? `https://www.bcfi.be/nl/contents/jump?amppid=${cbip}` : `https://www.cbip.be/fr/contents/jump?amppid=${cbip}`) : undefined,
        leaflet: cti ? (lang ? `https://farmainfo.be/geneesmiddel/${cti}` : `https://pharmainfo.be/medicament/${cti}`) : undefined,
      },
      source: 'sam_v2',
    };
  };

  /** Ce que paie le patient, quand SAM permet de le dire sans condition. */
  const cost = (med) => (med.reimbursement && !med.chapter_iv?.required ? med.reimbursement.patient_share : med.public_price);

  /** Boîtes équivalentes que le CBIP permet d'échanger, de la moins chère à la plus chère pour le patient. */
  const equivalents = (med) => {
    if (!med?.group) return [];
    return entries.filter(({ product, pack }) => product[5] === med.group && pack[0] !== med.cnk && pack[3] === med.package_size && !pack[7] && !pack[9])
      .map(describe).filter((other) => Number.isFinite(cost(other)) && !!other.chapter_iv?.required === !!med.chapter_iv?.required)
      .sort((a, b) => cost(a) - cost(b) || byName(a.product_name, b.product_name));
  };

  return {
    date: list.date,
    version: list.version,
    count: entries.length,

    byCnk: (cnk) => {
      const entry = byCode.get(String(cnk ?? ''));
      return entry ? describe(entry) : null;
    },

    /** @returns {{ total: number, results: object[] }} nom, substance, code CNK ou code ATC */
    search(query, limit = 40) {
      const text = written(query);
      if (text.length < 2) return { total: 0, results: [] };
      const code = String(query).replace(/[\s.-]/g, '');
      if (/^\d{4,7}$/.test(code)) {
        const found = entries.filter(({ pack }) => pack[0].startsWith(code));
        return { total: found.length, results: found.slice(0, limit).map(describe) };
      }
      const words = text.split(' ');
      const asked = words.map((word, i) => ({ word, form: shape(word), isLast: i === words.length - 1 }));
      const atc = /^[a-z]\d\d[a-z0-9]*$/i.test(code) ? code.toUpperCase() : null;
      const [whole, first] = [shape(text), shape(words[0])];
      /** Le nom d'abord, puis la substance. Importé, en rupture, sans prix public ou réservé à l'hôpital : après les autres. */
      const rank = ({ words: known, shapes, starts, substance, isImport, product, pack }) => {
        const late = (isImport ? 0.5 : 0) + (pack[9] || pack[4] === null ? 10 : 0) + (pack[7] ? 20 : 0);
        if (matches(known, shapes, asked)) {
          if (starts.some((name) => name.startsWith(whole))) return late;
          if (starts.some((name) => name.startsWith(first))) return late + 1;
          return late + (substance === first ? 2 : substance.startsWith(first) ? 3 : 4);
        }
        return atc && product[4].startsWith(atc) ? late + 5 : null;
      };
      const found = entries.map((entry) => [rank(entry), entry]).filter(([place]) => place !== null)
        .sort(([a, x], [b, y]) => a - b || byName(x.pack[1 + lang], y.pack[1 + lang]));
      return { total: found.length, results: found.slice(0, limit).map(([, entry]) => describe(entry)) };
    },

    equivalents,

    /** La même boîte, moins chère pour le patient d'au moins dix centimes, ou `null`. */
    cheaper(cnk) {
      const med = this.byCnk(cnk);
      const now = med && cost(med);
      const [best] = Number.isFinite(now) ? equivalents(med) : [];
      return best && now - cost(best) >= 10 ? { ...best, saving: now - cost(best) } : null;
    },
  };
}
