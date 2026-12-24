/**
 * Comprendre un refus de mutuelle : recherche d'un code, lecture d'un texte collé, recherche par mots.
 *
 * Fonctions pures, testées dans tests/unit/insurerErrors.test.js. Ce module porte toute la liste
 * officielle (environ 300 Ko) : l'interface le charge avec `import()`, voir RefusalExplanation.jsx.
 */
import officialText, { SOURCE as OFFICIAL_SOURCE } from './officialCodes.js';
import { compose, dataName, PARTS, plain } from './composed.js';
import platformRows, { PLATFORM_SOURCE } from './platformErrors.js';
import writtenRows from './written.js';

export const SOURCE = OFFICIAL_SOURCE;

const WHO = { M: 'Médecin', S: 'Secrétariat', L: 'Support du logiciel', A: 'Mutuelle' };

/** Ce que la lettre de l'INAMI veut dire pour le médecin (instructions, annexe 5.1). */
export const NATURES = {
  B: "Tout l'envoi est renvoyé, avec toutes ses factures.",
  F: 'Toute la facture de ce patient est refusée.',
  R: 'Cette prestation est refusée.',
  S: 'La mutuelle peut corriger elle-même : ce n\'est pas toujours un refus.',
  E: 'Simple information : ce code ne refuse rien.',
};

const official = new Map(officialText.trim().split('\n').map((line) => {
  const [code, nature, fr, nl, note = '', replacedBy = ''] = line.split('\t');
  return [code, { code, nature: nature[0], removed: nature.endsWith('-'), fr, nl, note, replacedBy: replacedBy ? replacedBy.split(' ') : [] }];
}));

const written = new Map(writtenRows.flatMap(([codes, titre, pourquoi, quoiFaire, qui, ou]) => (
  codes.split(' ').map((code) => [code, { titre, pourquoi, quoiFaire, qui, ou }])
)));

const platform = new Map(platformRows.map(([code, label, titre, pourquoi, quoiFaire, qui]) => [code, {
  code, known: true, written: true, removed: false, nature: null, consequence: null,
  official: { fr: label, nl: '', note: '' }, source: PLATFORM_SOURCE, titre, pourquoi, quoiFaire, qui: WHO[qui], ou: null,
}]));

/** Début des mots d'un libellé : « facturé » et « facturée » se valent. */
const words = (label) => new Set((plain(label).match(/[a-z]{4,}/g) || []).map((word) => word.slice(0, 6)));

/** L'erreur jumelle dans la partie « prestations » : même donnée, même sorte, libellé proche. */
function findTwin({ code, fr }) {
  if (!/^[34]0/.test(code)) return undefined;
  const twin = `50${code.slice(2)}`;
  // Une même case change parfois de sens : médecin ou établissement, soignant ou pharmacien.
  if (code.slice(2, 4) !== '04' && dataName(code) !== dataName(twin)) return undefined;
  if (!written.has(twin) || !official.has(twin)) return undefined;
  const mine = words(fr);
  const other = words(official.get(twin).fr);
  const shared = [...mine].filter((word) => other.has(word)).length;
  return shared >= 0.6 * Math.min(mine.size, other.size) ? written.get(twin) : undefined;
}

const entries = new Map();
function getEntry(code) {
  if (platform.has(code)) return platform.get(code);
  if (!official.has(code)) return null;
  if (!entries.has(code)) {
    const row = official.get(code);
    const text = written.get(code) || compose(row, findTwin(row));
    entries.set(code, {
      code, known: true, written: written.has(code), removed: row.removed, nature: row.nature, consequence: NATURES[row.nature],
      official: { fr: row.fr, nl: row.nl, note: row.note }, replacedBy: row.replacedBy, source: null, ou: null,
      ...text, qui: WHO[text.qui],
    });
  }
  return entries.get(code);
}

export const allCodes = () => [...official.keys()];

/** « 500 403 », « R-500403 » ou « soa-02002 » : la même écriture que dans les listes. */
function normalize(code) {
  const compact = String(code ?? '').toUpperCase().replace(/[\s.-]/g, '');
  const soa = compact.match(/^SOA(\d{5})$/);
  if (soa) return `SOA-${soa[1]}`;
  return compact.replace(/^[BFERS](?=\d{4}[0-9A-Z]{2}$)/, '');
}

const SORTS = {
  '01': "Fin du code « 01 » : en général, la donnée n'est pas lisible.",
  '02': 'Fin du code « 02 » : en général, les chiffres de contrôle sont faux, donc il y a une faute de frappe.',
  '03': "Fin du code « 03 » : en général, la valeur n'est pas admise.",
  20: 'Fin du code « 20 » : en général, la mutuelle ne trouve pas la donnée dans ses fichiers.',
};

function unknown(code) {
  const wellFormed = /^\d{4}[0-9A-Z]{2}$/.test(code);
  const part = wellFormed ? PARTS[code.slice(0, 2)] : null;
  const name = part ? dataName(code) : null;
  const clues = [
    part && `D'après ses premiers chiffres, il concerne ${part}${name ? `, plus précisément ${name}` : ''}.`,
    part && SORTS[code.slice(4)],
  ].filter(Boolean);
  let pourquoi = "Un code d'erreur a 6 caractères, par exemple 500423. Celui-ci n'a pas cette forme.";
  if (wellFormed) pourquoi = `Ce code n'est pas dans la liste officielle de l'INAMI (mise à jour ${SOURCE.update}). ${clues.join(' ') || "Ses premiers chiffres ne correspondent à aucune partie d'une facture."}`;
  return {
    code, known: false, written: false, removed: false, nature: null, consequence: null, official: null, source: null, ou: null,
    titre: 'Code inconnu', pourquoi, quoiFaire: "Vérifiez que le code est bien recopié. S'il est juste, appelez la mutuelle avec ce code et le numéro de la facture.", qui: WHO.S,
  };
}

/** Toujours une réponse pour un code donné : l'entrée connue, ou ce qu'on peut en déduire. `null` si rien n'est donné. */
export function findInsurerError(code) {
  const wanted = normalize(code);
  if (!wanted) return null;
  return getEntry(wanted) || unknown(wanted);
}

// Codes d'erreur qui sont aussi des codes de prestation (tables de référence NomenSoft de l'INAMI, 12/2026).
const ALSO_NOMENCLATURE = new Set(`102211 104510 200130 200152 201110 201401 202020 202204 202403 202720 203420
  300311 300403 300414 300425 301011 301103 301420 301910 302201 302212 302746 303041 303203 303310 303321 303601 304301 305001 305701
  400352 400455 400514 400551 400643 400901 400912 401111 401203 401413 401520 401612 401704 403012
  503005 503020 503042 503241 504313 510414 510812 511512 520111 520203 520310 520601 520903 521603 521802 521920`.split(/\s+/));

const ERROR_BEFORE = /(erreurs?|foutcodes?|fout(en)?|rejets?|refus(ee?s?)?|motifs?|errors?|(?<!pseudo-|prestation |nomenclature )codes?)[\s:=#(\-n°o.]*$/;
const SERVICE_BEFORE = /(prestations?|nomenclature|pseudo-?codes?|verstrekking(en)?|nomenclatuur(nummer)?|acte)[\s:=#(\-n°o.]*(codes?[\s:=]*)?$/;
const PHONE_BEFORE = /(\+32[\s/.]?|(?<!\d)0)\d{1,3}[\s/.-]*$/;
// « Facture 2026-500403 » : le groupe appartient à un numéro plus long.
const NUMBER_BEFORE = /(?<!\d)(\d{1,5}|\d{7,})[-/.]$/;
const NUMBER_AFTER = /^[-/.](\d{1,5}|\d{7,})(?!\d)/;
const MONEY_BEFORE = /(€|\beuros?|\beur)\s*$/;
const MONEY_AFTER = /^([.,]\d{1,2}(?!\d)|\s?(€|euros?\b|eur\b|cents?\b))/;
// Numéro national écrit en un ou plusieurs blocs, et compte bancaire : retirés avant la lecture.
const LONG_NUMBERS = [/\b[a-z]{2}\d{2}(?:[ .]?\d{4}){3,}\b/g, /(?<![\da-z])\d{2}[.\s]?\d{2}[.\s]?\d{2}[-\s]?\d{3}[.\s-]?\d{2}(?![\da-z])/g];

/** « 503012 - Honoraire non autorisé... » : le libellé officiel suit le code, il n'y a plus de doute. */
function isFollowedByLabel(entry, after) {
  const next = words(after.slice(0, 200));
  return [entry.official.fr, entry.official.nl].some((label) => {
    const expected = [...words(label)];
    const shared = expected.filter((word) => next.has(word)).length;
    return shared >= 2 && shared >= expected.length / 2;
  });
}

/**
 * Lit un texte collé (décompte, courrier, message d'erreur).
 *
 * Règle : un groupe isolé de 6 caractères n'est un code d'erreur que s'il est dans la liste officielle
 * et si rien ne dit autre chose. Sont écartés d'office : numéro national, compte bancaire, date avec
 * séparateurs, nombre plus court ou plus long. Le reste va dans `doubtful`, avec la raison du doute.
 *
 * @returns {{ codes: object[], doubtful: { value: string, reason: string, known: boolean }[] }}
 */
export function parseInsurerErrors(text) {
  const source = String(text ?? '');
  const alone = normalize(source);
  if (/^\d{4}[0-9A-Z]{2}$/.test(alone) || /^SOA-\d{5}$/.test(alone)) {
    return { codes: [findInsurerError(alone)], doubtful: [] };
  }

  let clean = source.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const pattern of LONG_NUMBERS) clean = clean.replace(pattern, (match) => ' '.repeat(match.length));

  const token = /(?<![\da-z])(?:[bfers][\s-]?)?(\d{4}[\da-z]{2})(?![\da-z])|(?<![\da-z])(soa-\d{5})(?!\d)/g;
  // Rien d'autre que des codes : la personne les a tapés exprès.
  const onlyCodes = clean.replace(token, '').replace(/[\s,;/&+.-]|\bet\b|\ben\b/g, '') === '';
  const codes = new Map();
  const doubtful = new Map();
  for (const match of clean.matchAll(token)) {
    const value = (match[1] || match[2]).toUpperCase();
    const entry = getEntry(value);
    const start = match.index + match[0].length - value.length;
    const after = clean.slice(match.index + match[0].length);
    // « Erreurs : 202403, 202420 » : le mot vaut pour toute l'énumération.
    const before = clean.slice(Math.max(0, start - 60), start).replace(/(?:\d{4}[\da-z]{2}\s*(?:[,;/&+]|et|en)?\s*)+$/, '');
    const isMarked = /[a-z]/.test(match[0][0]) || ERROR_BEFORE.test(before) || (!!entry && isFollowedByLabel(entry, after));
    // Une lettre n'est admise à la fin que pour un code de la liste : « 2024ab » n'en est pas un.
    if (!entry && /[a-z]/.test(match[1] || '')) continue;

    let doubt = null;
    if (MONEY_AFTER.test(after) || MONEY_BEFORE.test(before)) doubt = 'Peut être un montant';
    else if (PHONE_BEFORE.test(clean.slice(Math.max(0, start - 8), start))) doubt = 'Peut être un numéro de téléphone';
    else if (NUMBER_BEFORE.test(clean.slice(0, start)) || NUMBER_AFTER.test(after)) doubt = "Peut être un morceau d'un autre numéro";
    else if (SERVICE_BEFORE.test(before)) doubt = 'Peut être un code de prestation';
    else if (!isMarked && !onlyCodes) {
      if (/^20[0-4]\d(0[1-9]|1[0-2])$/.test(value)) doubt = `Peut être un mois (${value.slice(4)}/${value.slice(0, 4)})`;
      else if (ALSO_NOMENCLATURE.has(value) || !entry) doubt = 'Peut être un code de prestation';
    }

    if (!doubt) codes.set(value, findInsurerError(value));
    // Un nombre hors liste dont le début n'existe pas dans une facture ne mérite pas d'être signalé.
    else if (entry || PARTS[value.slice(0, 2)]) doubtful.set(value, { value, reason: doubt, known: !!entry });
  }
  for (const value of codes.keys()) doubtful.delete(value);
  return { codes: [...codes.values()], doubtful: [...doubtful.values()] };
}

/**
 * Refus reçu pour une attestation ou un envoi : le code noté, puis ceux cités dans le message.
 * `message` est le texte de la mutuelle, à montrer tel quel.
 */
export function explainRefusal(code, message) {
  const given = String(code ?? '').trim();
  const isCode = /\d/.test(given);
  const noted = isCode ? parseInsurerErrors(`erreur ${given}`).codes : [];
  if (isCode && noted.length === 0) noted.push(findInsurerError(given));
  const entriesByCode = new Map([...noted, ...parseInsurerErrors(message).codes].map((entry) => [entry.code, entry]));
  return { entries: [...entriesByCode.values()], message: [!isCode && given, String(message ?? '').trim()].filter(Boolean).join('\n') };
}

// Mots du cabinet → mots des explications.
const SYNONYMS = {
  doublon: 'deja', double: 'deja', mort: 'decede', morte: 'decede', deces: 'decede', gmd: 'dmg', pseudo: 'prestation', niss: 'national', registre: 'national',
  banque: 'compte', retard: 'tardive', prescripteur: 'prescri', prescription: 'prescri', dedouble: 'deja', overleden: 'decede',
};
const EMPTY_WORDS = new Set('le la les un une des du de au aux en et ou est sont pas ne que qui par pour sur dans avec son sa ses ce cette mon ma il elle code codes erreur erreurs refus refuse refusee het een van de der den met niet voor'.split(' '));

/** Mots séparés par une seule espace : chercher « âge » ne doit pas trouver « message ». */
const spaced = (text) => ` ${plain(text).replace(/[^a-z0-9]+/g, ' ')} `;

let haystacks;
function getHaystacks() {
  haystacks ||= [...platform.keys(), ...official.keys()].map((code) => {
    const entry = getEntry(code);
    return {
      entry,
      title: spaced(entry.titre),
      explanation: spaced(`${entry.pourquoi} ${entry.quoiFaire}`),
      label: spaced(`${entry.official.fr} ${entry.official.nl}`),
    };
  });
  return haystacks;
}

/** Mot court : entier. Mot long : le début suffit, « décédée » trouve « décédé ». */
const toTerm = (word) => {
  if (word.length < 4) return ` ${word} `;
  return ` ${word.length > 5 ? word.slice(0, Math.max(5, word.length - 2)) : word}`;
};

/**
 * Recherche par mots, en français ou en néerlandais, sans tenir compte des accents.
 * Les codes qui ont exactement la même explication sont réunis dans `sameAs`.
 */
export function searchInsurerErrors(query, limit = 20) {
  const terms = [...new Set((plain(String(query ?? '')).match(/[a-z0-9]+/g) || [])
    .filter((word) => word.length > 1 && !EMPTY_WORDS.has(word))
    .map((word) => toTerm(SYNONYMS[word] || word)))];
  if (terms.length === 0) return [];

  const scored = [];
  for (const { entry, title, explanation, label } of getHaystacks()) {
    let found = 0;
    let score = 0;
    for (const term of terms) {
      const points = (title.includes(term) ? 6 : 0) + (label.includes(term) ? 3 : 0) + (explanation.includes(term) ? 1 : 0);
      if (points) found += 1;
      score += points;
    }
    if (found) scored.push({ entry, found, score: score + (entry.written ? 5 : 0) - (entry.removed ? 5 : 0) });
  }
  // Tous les mots si possible, sinon les codes qui en contiennent le plus.
  const best = Math.max(0, ...scored.map(({ found }) => found));
  if (best < terms.length / 2) return [];

  const results = new Map();
  for (const { entry } of scored.filter(({ found }) => found === best).sort((a, b) => b.score - a.score)) {
    const key = `${entry.titre}|${entry.pourquoi}|${entry.quoiFaire}`;
    if (results.has(key)) results.get(key).sameAs.push(entry.code);
    else results.set(key, { ...entry, sameAs: [] });
  }
  return [...results.values()].slice(0, limit);
}
