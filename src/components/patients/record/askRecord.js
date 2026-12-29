import { fold } from '../../measures/formula.js';
import { isOn, readDate } from './readDate.js';

/**
 * Répond à une question sur le dossier ouvert, sur l'appareil et sans IA : une date, un mot, le dernier résultat.
 * Il montre ce qui est écrit, et refuse de conseiller un traitement.
 */

const ADVICE = [
  /\b(dois|devrais|puis|pourrais|peux)[- ]je\b.*\b(donner|prescrire|arreter|augmenter|diminuer|changer|traiter|remplacer|ajouter)/,
  /\bje (dois|devrais|peux|pourrais|puisse)\b.*\b(donner|prescrire|arreter|augmenter|diminuer|changer|traiter|remplacer|ajouter)/,
  /\bquel(le)?s? (medicament|traitement|dose|dosage|antibiotique|posologie)s? .*\b(donner|prescrire|choisir|faut|devrais|dois|conviendrait)\b/,
  /\b(faut[- ]il|faudrait[- ]il|que faire|quoi (faire|donner|prescrire)|que (donner|prescrire))\b/,
  /\b(conseilles|conseillez|recommandes|recommandez|proposes|proposez)\b/,
  /\bdiagnostic (probable|possible)|\bqu.?est[- ]ce qu.?(il|elle) a ?\??$/,
  /\b(moet|zou|kan|mag) ik\b.*\b(geven|voorschrijven|stoppen|verhogen|verlagen|veranderen|behandelen|toevoegen)/,
  /\bwelke? (geneesmiddel|behandeling|dosis|antibioticum).*\b(geven|voorschrijven|moet|kiezen|zou)\b/,
  /\b(raad je aan|raadt u aan|aanraden|beveel je aan|waarschijnlijke diagnose|wat moet ik doen)\b/,
  /\b(should|can|could|may|must) i\b.*\b(give|prescribe|stop|increase|reduce|change|treat|add|replace)/,
  /\b(which|what) (drug|medication|medicine|treatment|dose|antibiotic)s? .*\b(should|give|prescribe|choose)\b/,
  /\b(do you (recommend|suggest|advise)|likely diagnosis|what should i do)\b/,
];

const KIND_WORDS = [
  ['consultation', /\b(consultations?|visites?|raadpleging(en)?|bezoek(en)?|visits?|appointments?)\b/],
  ['labo', /\b(labos?|laboratoire|prises? de sang|bilans?( sanguins?)?|analyses?|bloedafnames?|bloedonderzoek(en)?|bloed|blood tests?|labs?|blood)\b/],
  ['ordonnance', /\b(ordonnances?|prescriptions?|prescrit(e|es|s)?|voorschrift(en)?|voorgeschreven|prescribed)\b/],
  ['soin', /\b(soins?|infirmi(er|ers|ere|eres)|pansements?|verzorging(en)?|verpleegkund\w*|nursing|dressings?)\b/],
  ['document', /\b(documents?|lettres?|courriers?|rapports?|certificats?|brie(f|ven)|documenten|verslag(en)?|attest(en)?|letters?|reports?|certificates?)\b/],
];
const FACT_WORDS = [
  ['allergies', /\b(allergi\w*)\b/],
  ['vaccins', /\b(vaccin\w*|vaccine\w*|gevaccineerd|inent\w*)\b/],
  ['traitement', /\b(traitement|medicaments?|traitements|behandeling|geneesmiddelen|medicatie|medication|medicines?|treatment|drugs)\b/],
  ['grossesse', /\b(grossesses?|enceinte|accouch\w*|terme|zwanger\w*|uitgerekend\w*|bevall\w*|pregnan\w*|due date)\b/],
  ['antecedents', /\b(antecedents?|maladies?|operations?|opere|operee|voorgeschiedenis|ziekten?|operaties?|history|diseases?|surger(y|ies))\b/],
];
const LATEST = /\b(derni(er|ere|ers|eres)|plus recente?s?|recent(e|es|s)?|laatste|recentste|last|latest|most recent)\b/;
const FIRST = /\b(depuis quand|premi(er|ere)( fois)?|sinds wanneer|(voor het )?eerste?( keer)?|since when|first( time)?)\b/;

/** Mots qui ne disent rien de ce que l'on cherche. */
const EMPTY = new Set(`a ai as au aux avait avec avez avoir bien ca ce cela ces cet cette comme dans de depuis des dit dites donne du elle en encore est et ete etait eu
  fait fois il ils je jour jours la lui le les leur ma me memoire mes moi mois mon montre moi ne note notee notees notes nous on ont ou par pas patient patiente peux plus pour pourquoi
  quand que quel quelle quelles quels quest qui quoi rafraichis rafraichir rappelle rappeler s sa se ses si son sont sur ta te trouve trouver tu un une va vu vous y annee annees dossier chez parle parler
  avons ecrit ecrite jamais deja
  aan af als bij dan dat de deze die dit doen door een en er had heb hebben heeft hem het hij hoe ik in is je jij kan me met mij mijn naar niet nog of om ons ook op over patient te tot toon u uit van voor was
  wat we welke wanneer wie wij zij zijn zeg genoteerd geschreven gezegd opgeschreven geheugen dag jaar maand dossier ooit
  about an and any are at been but by can did do does for from had has have he her him his how i it its let me my no not of on or our patient please record refresh memory remind she show so that the their them there they this to
  told us was we were what when where which who why will with write wrote written noted you day month year ever`.split(/\s+/));

const letters = /[\p{L}\d%]+/gu;
/** « genoux » trouve « genou », « comprimés » trouve « comprimé ». */
const stem = (word) => (word.length > 4 ? word.replace(/(aux|s|x)$/, (end) => (end === 'aux' ? 'a' : '')) : word);
const wordsOf = (text) => [...new Set((text.match(letters) || []).filter((word) => (word.length > 2 || /\d/.test(word)) && !EMPTY.has(word)).map(stem))];

const has = (text, word) => new RegExp(`(?<![\\p{L}\\d])${word.replace(/[%]/g, '\\$&')}`, 'u').test(text);
/** Combien de ces mots figurent dans la fiche. */
const score = (entry, words) => words.filter((word) => has(entry.text, word)).length;

/** Les fiches qui contiennent tous les mots ; à défaut, celles qui en contiennent le plus. */
export function findByWords(entries, words) {
  if (words.length === 0) return [];
  const scored = entries.map((entry) => ({ entry, count: score(entry, words) })).filter(({ count }) => count > 0);
  const best = Math.max(0, ...scored.map(({ count }) => count));
  return scored.filter(({ count }) => count === best).map(({ entry }) => entry);
}

/** Filtre du milieu : chaque mot, et la date s'il y en a une. */
export function searchEntries(entries, search, today) {
  const date = readDate(search, today);
  const words = (fold(date ? date.rest : search).match(letters) || []);
  return entries.filter((entry) => (!date || isOn(entry.day, date)) && words.every((word) => entry.text.includes(word)));
}

/** Passage du texte autour d'un des mots cherchés. */
export function excerptOf(entry, words = [], size = 150) {
  for (const [label, text] of entry.fields) {
    const plain = fold(text);
    const places = words.map((word) => plain.search(new RegExp(`(?<![\\p{L}\\d])${word.replace(/[%]/g, '\\$&')}`, 'u'))).filter((at) => at >= 0);
    if (places.length > 0) {
      const from = Math.max(0, Math.min(...places) - 50);
      const start = from === 0 ? 0 : text.indexOf(' ', from) + 1;
      return { label, text: `${start > 0 ? '… ' : ''}${text.slice(start, start + size).trim()}${start + size < text.length ? ' …' : ''}` };
    }
  }
  return null;
}

/**
 * @param {string} question
 * @param {object[]} entries  voir buildEntries, du plus récent au plus ancien
 * @param {{ name: string, series: object }[]} [measures]  mesures et analyses suivies, par leur nom
 * @returns {{ type: 'refus' | 'vide' | 'date' | 'faits' | 'mesure' | 'dernier' | 'mots', ... }}
 */
export function askRecord(question, entries, measures = [], today = new Date()) {
  const asked = fold(question).replace(/[’`]/g, "'").trim();
  if (ADVICE.some((pattern) => pattern.test(asked))) return { type: 'refus' };

  const date = readDate(asked, today);
  const text = date ? date.rest : asked;
  const kind = KIND_WORDS.find(([, pattern]) => pattern.test(text))?.[0];
  const words = wordsOf(text.replace(LATEST, ' ').replace(FIRST, ' ').replace(kind ? new RegExp(KIND_WORDS.find(([key]) => key === kind)[1].source, 'g') : /$^/, ' '));
  const narrow = (list, keep) => { const kept = list.filter(keep); return kept.length > 0 ? kept : list; };

  if (date) {
    let found = entries.filter((entry) => isOn(entry.day, date));
    if (kind) found = narrow(found, (entry) => entry.kind === kind);
    if (words.length > 0) found = narrow(found, (entry) => score(entry, words) > 0);
    if (found.length > 0) return { type: 'date', date, entries: found, words };
    const [before, after] = date.kind === 'yearly' ? [] : [entries.find((e) => e.day && e.day < date.start), entries.findLast((e) => e.day > date.start)];
    return { type: 'date', date, entries: [], near: [after, before].filter(Boolean) };
  }

  const measure = measures.find(({ name }) => wordsOf(fold(name)).some((word) => words.includes(word)));
  if (measure) return { type: 'mesure', measure };

  const isLatest = LATEST.test(asked);
  const fact = FACT_WORDS.find(([, pattern]) => pattern.test(asked))?.[0];
  const about = words.filter((word) => !FACT_WORDS.some(([, pattern]) => pattern.test(word)) && !/^(actuel|cours|prend|huidig|neemt|current|takes?|taking)/.test(word));
  if (fact && about.length === 0) return { type: 'faits', fact };

  const pool = kind ? entries.filter((entry) => entry.kind === kind) : entries;
  if (about.length === 0) {
    if (!kind && !isLatest) return { type: 'vide' };
    return { type: 'dernier', kind, entries: pool.slice(0, 1) };
  }
  let found = findByWords(pool, about);
  if (found.length === 0 && kind) found = findByWords(entries, about);
  if (FIRST.test(asked)) return { type: 'mots', words: about, entries: [...found].reverse(), isFirst: true };
  return { type: 'mots', words: about, entries: isLatest ? found.slice(0, 1) : found, isLatest };
}
