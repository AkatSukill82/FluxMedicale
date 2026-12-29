/**
 * Dossier ou résultat de laboratoire en PDF vers les fiches de l'app.
 *
 * Un PDF n'a pas de champs. Chaque ligne est rangée d'après le titre au-dessus d'elle et sa forme, en
 * français ou en néerlandais. Trois règles :
 *  - une ligne douteuse reste un texte : elle n'est jamais devinée ;
 *  - le médecin relit le rangement ligne par ligne, et peut le changer, avant d'enregistrer ;
 *  - le PDF d'origine rejoint toujours le dossier : rien ne se perd.
 *
 * `classify` range les lignes, `toPatient` en fait un patient de la même forme que les autres lecteurs.
 */
import { flagOf, readNumber } from '../../lab/labData.js';
import { toAllergyList } from '../../prescriptions/drugSafety.js';
import { distinctRefs, fileName, finishIdentity, shorten } from './kmehr.js';
import { hash, isoDateTime, isoDay, plain, readDate, readNiss } from './values.js';

/** Une vraie ligne tient sur une page. Au-delà, elle reste un texte : la découper prendrait des secondes et figerait l'écran. */
const MAX_LINE = 1000;

/** Où va une ligne. L'ordre est celui de l'écran de relecture. */
export const KINDS = {
  allergie: 'Allergie', chronique: 'Problème en cours', antecedent: 'Antécédent', operation: 'Opération', famille: 'Antécédent familial',
  traitement: 'Traitement en cours', arrete: 'Ancien traitement', vaccin: 'Vaccin', labo: 'Laboratoire', mesure: 'Mesure', visite: 'Consultation', texte: 'Texte',
};

const words = (kind, list) => list.split('|').map((title) => [title, kind]);
/** Titres de rubrique, sans accents ni ponctuation. */
const TITLES = new Map([
  ...words('identite', 'identite|patient|donnees administratives|donnees du patient|coordonnees|identification|fiche administrative|patientgegevens|identificatie|administratieve gegevens|persoonsgegevens'),
  ...words('dessin', 'dessins|dessin|tekeningen|tekening|drawings'),
  ...words('allergie', 'allergies|allergie|allergies et intolerances|intolerances|allergies notees|allergies connues|allergieen|allergieen en intoleranties|overgevoeligheden|intoleranties'),
  ...words('chronique', 'problemes actifs|problemes|liste des problemes|problemes en cours|maladies chroniques|affections chroniques|elements de soins actifs|elements de sante actifs|problemenlijst|actieve problemen|chronische aandoeningen|actieve zorgelementen|huidige problemen'),
  ...words('antecedent', 'antecedents|antecedents medicaux|antecedents personnels|antecedents notes|atcd|antecedents et problemes|elements de soins|elements de sante|problemes passifs|problemes inactifs|voorgeschiedenis|medische voorgeschiedenis|persoonlijke voorgeschiedenis|antecedenten|persoonlijke antecedenten|zorgelementen|inactieve problemen'),
  ...words('operation', 'antecedents chirurgicaux|chirurgie|operations|interventions|interventions chirurgicales|heelkundige voorgeschiedenis|chirurgische voorgeschiedenis|heelkundige antecedenten|operaties|ingrepen|heelkunde'),
  ...words('famille', 'antecedents familiaux|histoire familiale|familiale voorgeschiedenis|familiale antecedenten|familiaal'),
  ...words('traitement', 'traitement en cours|lopende behandeling|behandeling|huidige behandeling|traitements en cours|traitement|traitements|traitement actuel|traitement chronique|traitement habituel|medication|medicaments|medicaments en cours|medication en cours|medication actuelle|medication chronique|schema de medication|medicatie|huidige medicatie|chronische medicatie|actieve medicatie|medicatieschema|thuismedicatie'),
  ...words('arrete', 'anciens traitements|vroegere behandelingen|traitements arretes|traitements termines|medicaments arretes|medication passee|vroegere medicatie|gestopte medicatie|inactieve medicatie'),
  ...words('vaccin', 'vaccins|vaccinations|vaccination|statut vaccinal|vaccinaties|vaccins|vaccinatie|vaccinatiestatus|inentingen'),
  ...words('labo', 'laboratoire|resultats de laboratoire|resultat de laboratoire|labo|biologie|biologie clinique|analyses|analyses de laboratoire|prise de sang|prises de sang|resultats biologiques|laboresultaten|laboratoriumresultaten|laboratorium|bloedonderzoek|bloedresultaten|klinische biologie'),
  ...words('mesure', 'parametres|parametres mesures|mesures|signes vitaux|biometrie|constantes|metingen|gemeten parameters|vitale parameters|biometrische gegevens|parameters'),
  ...words('visite', 'consultations|consultation|contacts|contact|visites|historique|historique des consultations|consultations precedentes|journal|evolution|raadplegingen|consultaties|contacten|verslagen van contacten|geschiedenis|medisch journaal'),
  ...words('texte', 'documents|documents recus|documents rediges|courriers|courrier|correspondance|lettres|rapports|rapports medicaux|imagerie|radiologie|ordonnances|ordonnances electroniques|prescriptions|remarques|commentaires|notes|notes importantes|habitudes|habitudes de vie|mode de vie|volontes de soins|famille et proches|certificats d incapacite|certificats|depistages|plans de traitement|croissance|documenten|rapporten|zorgwensen|brieven|briefwisseling|verslagen|voorschriften|opmerkingen|gewoonten|levensstijl|beeldvorming|attesten'),
]);

/** Partie d'une consultation, d'après le mot au début de la ligne. */
const PARTS = new Map([
  ...words('motif', 'motif|motifs|motif de consultation|raison|plainte|plaintes|reden|reden van contact|klacht|klachten|aanleiding'),
  ...words('anamnese', 'anamnese|s|subjectif|subjectief|histoire|histoire de la maladie|medecin|arts'),
  ...words('examen_clinique', 'examen|examen clinique|examen physique|o|objectif|objectief|onderzoek|klinisch onderzoek|parametres|tension|mesures|metingen'),
  ...words('diagnostic', 'diagnostic|diagnostics|conclusion|evaluation|a|e|appreciation|avis|diagnose|besluit|conclusie|evaluatie|beoordeling'),
  ...words('prescriptions', 'traitement|traitements|plan|p|conduite a tenir|prescription|prescriptions|therapie|behandeling|beleid|voorschrift|medicatie'),
]);

/** Titres des colonnes d'un tableau. */
const COLUMNS = new Map([
  ...words('date', 'date|datum|le|jour|date de prelevement|afnamedatum'),
  ...words('name', 'analyse|analyses|test|examen|parametre|parameter|medicament|medicaments|produit|nom|vaccin|allergene|allergie|probleme|diagnostic|antecedent|intitule|libelle|description|element de soins|bepaling|onderzoek|geneesmiddel|aandoening|naam|omschrijving|beschrijving|allergeen|probleem|diagnose|titre|titel'),
  ...words('value', 'resultat|resultats|valeur|resultaat|resultaten|waarde'),
  ...words('unit', 'unite|unites|eenheid|eenheden'),
  ...words('range', 'normes|norme|valeurs de reference|valeur de reference|valeurs normales|intervalle de reference|reference|references|ref|referentie|referentiewaarden|referentiewaarde|normaalwaarden|normaal|normen'),
  ...words('dose', 'posologie|dosage|frequence|prise|prises|dose|schema|dosering|inname|innameschema|gebruik'),
  ...words('begin', 'debut|depuis|date de debut|start|begin|startdatum|begindatum|sinds'),
  ...words('end', 'fin|date de fin|jusqu au|stop|einde|einddatum|tot'),
  ...words('lot', 'lot|numero de lot|n de lot|lotnummer'),
  ...words('note', 'remarque|remarques|commentaire|commentaires|etat|statut|reaction|gravite|opmerking|opmerkingen|status|reactie|ernst|flag|alerte|alarme|resultat precedent|resultats precedents|anterieur|vorig resultaat|vorige resultaten|vorig'),
]);

const MONTHS = ['janv|jan', 'fevr|fev|feb|febr', 'mars|maart|mrt', 'avr|apr', 'mai|mei', 'juin|jun|juni', 'juil|jul|juli', 'aout|aug', 'sept|sep', 'oct|okt', 'nov', 'dec'];
const monthOf = (word) => MONTHS.findIndex((list) => list.split('|').some((start) => plain(word).startsWith(start))) + 1;
const DATES = [
  [/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => [m[1], m[2], m[3]]],
  [/\b(\d{1,2})[/.-](\d{1,2})[/.-]((?:19|20)\d{2})\b/, (m) => [m[3], m[2], m[1]]],
  [/\b(\d{1,2})(?:er)?\s+([a-zà-ÿ]{3,9})\.?\s+((?:19|20)\d{2})\b/i, (m) => monthOf(m[2]) && [m[3], monthOf(m[2]), m[1]]],
  [/\b(\d{1,2})[/.](\d{1,2})[/.](\d{2})\b(?![/.\d])/, (m, today) => [Number(m[3]) <= Number(today.slice(2, 4)) ? `20${m[3]}` : `19${m[3]}`, m[2], m[1]]],
];
const LOOSE = [
  [/\b(\d{1,2})[/.]((?:19|20)\d{2})\b/, (m) => `${m[1].padStart(2, '0')}/${m[2]}`],
  [/\b([a-zà-ÿ]{3,9})\.?\s+((?:19|20)\d{2})\b/i, (m) => monthOf(m[1]) && `${String(monthOf(m[1])).padStart(2, '0')}/${m[2]}`],
  [/(?:\b(?:depuis|en|dès|sinds|in|vanaf|année)\s+|^|\()((?:19|20)\d{2})\b(?!\s*(?:mg|ml|ui|g)\b)/i, (m) => m[1]],
  [/\b((?:19|20)\d{2})\)?$/, (m) => m[1]],
];

/** Première date du texte. `iso` seulement pour un jour complet et réel ; `raw` : ce qu'il faut retirer du texte. */
export function findDate(text, today = '2100-01-01') {
  for (const [pattern, read] of DATES) {
    const match = pattern.exec(text);
    const parts = match && read(match, today);
    const iso = parts && isoDay(...parts);
    if (iso) return { iso, text: readDate(iso).text, raw: match[0], index: match.index };
    // Un jour impossible (31/02) n'est pas « février »
    if (match && match[0].length > 9) return null;
  }
  for (const [pattern, read] of LOOSE) {
    const match = pattern.exec(text);
    const found = match && read(match);
    if (found && readDate(found)?.last) return { iso: null, text: found, raw: match[0], index: match.index };
  }
  return null;
}
const AROUND = "(?:\\b(?:depuis|dès|en|le|du|sinds|op|van|vanaf|in|date)\\s*:?\\s*){0,2}";
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Texte sans sa date, ni le petit mot ou la parenthèse qui l'entourait. */
const withoutDate = (text, date) => (date
  ? text.replace(new RegExp(`[([]?\\s*${AROUND}${escape(date.raw)}\\s*[)\\]]?`, 'i'), ' ').replace(/\(\s*\)/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
  : text.trim());

const isAbsence = (text) => /^(neant|aucune?s?|rien|geen|nihil|pas d|sans|negatif|0|non renseigne)/.test(plain(text));

// ---------- Laboratoire

const UNIT = /^(?:%|‰|°C|INR|ratio|index|sec\.?|s|min|mm\/?h|mm\/1h|mmHg|fL|fl|pH|(?:x\s?)?10(?:\^|\*|E)?\s?[0-9³⁶⁹¹²]*\s?\/\s?[a-zµμ]{0,2}[Ll³]|[TG]\/[lL]|\/(?:mm3|mm³|µL|μL|champ)|[mnµμupfk]?(?:g|mol|kat|Eq|osmol|osm|U|UI|IU|IE|L|l|m)(?:\s?\/\s?(?:[0-9,.]+\s?)?[a-zµμA-Z0-9²³,.]+)*)$/;
const VALUE = /^([<>≤≥]\s*)?[-+]?\d[\d\s\u00a0]*(?:[.,]\d+)?$/;
const WORD_VALUE = /^(?:n[ée]gatif|positif|absence|absent|pr[ée]sence|pr[ée]sent|traces?|normal|anormal|negatief|positief|afwezig|aanwezig|spoor|non d[ée]tect[ée]e?|niet gedetecteerd|n[ée]g\.?|pos\.?|\++|-)$/i;
const BETWEEN = /^[([]?\s*(-?\d+(?:[.,]\d+)?)\s*(?:-|–|—|à|tot|\.\.\.?)\s*(-?\d+(?:[.,]\d+)?)\s*[)\]]?$/;
const LIMIT = /^[([]?\s*([<>≤≥])\s*(\d+(?:[.,]\d+)?)\s*[)\]]?$/;
const MARK = /^(?:HH?|LL?|\*{1,3}|\+{1,3}|-{1,3}|↑+|↓+|hoog|laag|haut|bas|!)$/i;

const readRange = (text) => {
  const between = BETWEEN.exec(text);
  if (between) return { low: readNumber(between[1]), high: readNumber(between[2]), text };
  const limit = LIMIT.exec(text);
  if (!limit) return null;
  return /[<≤]/.test(limit[1]) ? { low: null, high: readNumber(limit[2]), text } : { low: readNumber(limit[2]), high: null, text };
};

const TIGHT = /^(.*?[a-zà-ÿA-Z)%].*?)[\s:.]+((?:[<>≤≥]\s*)?[-+]?\d+(?:[.,]\d+)?(?![\d.,]*[-/]\d)|n[ée]gatif|positif|negatief|positief|traces?)\s*(.*)$/;
/** « Glucose 92 mg/dL 70 - 110 » sans colonnes : le nom, la valeur, puis l'unité et les normes dans n'importe quel ordre. */
function cellsOf(text) {
  const cells = text.split('\t').map((cell) => cell.trim()).filter(Boolean);
  if (cells.length > 2) return cells;
  const match = TIGHT.exec(cells.join(' '));
  if (!match) return cells;
  const [, name, value, rest] = match;
  const range = /[([]?\s*(?:-?\d+(?:[.,]\d+)?\s*(?:-|–|à|tot)\s*-?\d+(?:[.,]\d+)?|[<>≤≥]\s*\d+(?:[.,]\d+)?)\s*[)\]]?/.exec(rest);
  const others = (range ? rest.replace(range[0], ' ') : rest).trim().split(/\s+/).filter(Boolean);
  return [name.trim(), value, ...others, ...(range ? [range[0].trim()] : [])];
}

/** Une ligne d'analyse, ou null. Sans unité connue ni norme, un nombre à côté d'un mot n'est pas un résultat. */
export function readAnalysis(text, columns = null) {
  const raw = text.split('\t').map((cell) => cell.trim());
  let name;
  let value;
  let unit = '';
  let range = null;
  let isMarked = false;
  const rest = [];
  if (columns && raw.length === columns.length && columns.includes('name') && columns.includes('value')) {
    const at = (kind) => raw[columns.indexOf(kind)] || '';
    [name, value, unit] = [at('name'), at('value'), at('unit')];
    range = readRange(at('range')) || (at('range') && { low: null, high: null, text: at('range') });
    if (at('note')) rest.push(at('note'));
  } else {
    const cells = cellsOf(text);
    name = cells.shift();
    // « * 9,8 » ou « H 9,8 » : la marque du labo précède parfois la valeur
    const mark = /\s([*!↑↓]+|HH?|LL?)$/.exec(name || '');
    if (mark) { isMarked = true; name = name.slice(0, mark.index); }
    if (MARK.test(cells[0] || '') && cells.length > 1) { isMarked = true; cells.shift(); }
    value = cells.shift();
    const joined = /^(.*\d)\s*([^\d\s].*)$/.exec(value || '');
    if (joined && !VALUE.test(value) && UNIT.test(joined[2])) [value, unit] = [joined[1], joined[2]];
    cells.forEach((cell) => {
      const found = !range && readRange(cell);
      if (found) range = found;
      else if (!unit && UNIT.test(cell)) unit = cell;
      else if (MARK.test(cell)) isMarked = true;
      else rest.push(cell);
    });
  }
  if (!name || !value || !/[a-zà-ÿ]{2}/i.test(name) || name.length > 80) return null;
  const isWord = WORD_VALUE.test(value);
  if (!isWord && !VALUE.test(value)) return null;
  if (!unit && !range && !isWord) return null;
  // « Bisoprolol 2,5 mg 1 co le matin » : une phrase, pas un résultat
  if (!columns && !range && rest.length > 1) return null;
  const number = readNumber(value);
  const flag = flagOf(number, range?.low ?? null, range?.high ?? null) || (isMarked ? 'abnormal' : undefined);
  return {
    name: name.replace(/[\s.:]+$/, ''), value,
    ...(number !== null && { numeric_value: number }), ...(unit && { unit }),
    ...(range?.low != null && { reference_low: range.low }), ...(range?.high != null && { reference_high: range.high }), ...(range && { reference_range: range.text }),
    ...(flag && { flag }), ...(rest.length && { comment: rest.join(', ') }),
  };
}

const LAB_WORDS = /laborato|\blabo\b|biologie clinique|klinische biologie|medisch lab/i;
const LAB_NUMBER = /\b(8[-. ]?\d{5}[-. ]?\d{2}(?:[-. ]?\d{3})?)\b/;
const after = (lines, pattern, limit = 60) => {
  for (const { text } of lines.slice(0, limit)) {
    const found = pattern.exec(text.replace(/\t/g, ' '));
    if (found?.[1]?.trim()) return found[1].trim();
  }
  return '';
};
/** Quel laboratoire, quelle demande, quel jour. Seul ce qui est écrit est repris. */
function readLabHeader(lines, today) {
  const top = lines.slice(0, 60);
  const named = top.find(({ text }) => LAB_WORDS.test(text) && !TITLES.has(plain(text)) && text.length < 90 && !/r[ée]sultat|rapport|verslag|prescri/i.test(text));
  const day = (pattern) => findDate(after(lines, pattern), today)?.iso;
  const code = top.map(({ text }) => LAB_NUMBER.exec(text)?.[1]).find(Boolean) || '';
  return {
    laboratory: named ? named.text.split('\t').find((cell) => LAB_WORDS.test(cell)).trim() : '',
    code: code.replace(/\D/g, ''),
    order: after(lines, /(?:n[°ºo]?\.?\s*(?:de\s+)?(?:la\s+)?(?:demande|dossier|r[ée]f[ée]rence)|num[ée]ro de (?:demande|dossier)|r[ée]f[ée]rence(?:\s+labo(?:ratoire)?)?|aanvraag(?:nummer)?|staalnummer|labonummer)\s*[:.]?\s*([A-Z0-9][\w./-]{2,29})\b/i),
    date: day(/(?:pr[ée]l[eè]v[ée]\w*(?:\s+le)?|date (?:de|du) pr[ée]l[eè]vement|pr[ée]l[eè]vement|afname(?:datum)?|datum afname|staalafname)\s*(?:le)?\s*[:.]?\s*(.{6,40})/i)
      || day(/(?:re[çc]u(?: le)?|date de r[ée]ception|ontvangen|ontvangstdatum|date du rapport|rapport du|date|datum)\s*[:.]?\s*(.{6,40})/i),
  };
}

// ---------- Rangement des lignes

/** Taille du texte courant : celle qui porte le plus de lettres. */
function bodySize(lines) {
  const sizes = new Map();
  lines.forEach(({ text, size }) => { const key = Math.round(size * 2) / 2; sizes.set(key, (sizes.get(key) || 0) + text.length); });
  return [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
}

/** « 3. Allergies (2) : pénicilline » → { kind, inline }. */
function readTitle(text) {
  const match = /^(?:[\dIVX]{1,4}[.)]\s*)?([^:\t]{2,60}?)\s*(?:\(\s*\d+[^)]*\))?\s*(?::\s*(.*))?$/.exec(text);
  const kind = match && TITLES.get(plain(match[1]));
  return kind ? { kind, inline: match[2]?.trim() || '' } : null;
}

const readColumns = (text) => {
  const cells = text.split('\t').map((cell) => COLUMNS.get(plain(cell)) || '');
  return cells.length > 1 && cells.filter(Boolean).length >= Math.max(2, cells.length - 1) ? cells : null;
};

/** Une case vide n'existe pas dans un PDF : chaque case rejoint la colonne la plus proche. */
function align(text, xs, columns, places) {
  const cells = text.split('\t');
  if (cells.length === columns.length || cells.length < 2 || !xs || places?.length !== columns.length || xs.length !== cells.length) return text;
  const row = columns.map(() => []);
  cells.forEach((value, i) => {
    const nearest = places.reduce((best, x, at) => (Math.abs(x - xs[i]) < Math.abs(places[best] - xs[i]) ? at : best), 0);
    row[nearest].push(value);
  });
  return row.map((values) => values.join(' ')).join('\t');
}

const FIELD = /^\s*([^:\t]{1,40}?)\s*(?::|\t)\s*(.*)$/;

/**
 * @param {{ page: number, text: string, size: number }[]} lines  résultat de `readPdfLines`
 * @returns {{ identity: object, entries: object[], isLab: boolean }}
 *   Une entrée : { id, page, kind, text, date?, columns?, parts?, lab? }. `text` est la ligne telle qu'elle est écrite.
 */
export function classify(all, today) {
  const lines = all.filter(({ text }) => text.length <= MAX_LINE);
  const body = bodySize(lines);
  const titles = new Set(lines.filter(({ text, size }) => size >= body && readTitle(text)).map(({ text }) => readTitle(text).kind));
  const rows = lines.filter(({ text }) => readAnalysis(text)).length;
  const isLab = !['allergie', 'chronique', 'antecedent', 'traitement', 'visite', 'vaccin'].some((kind) => titles.has(kind)) && rows >= 3
    && lines.slice(0, 80).some(({ text }) => LAB_WORDS.test(text));
  const header = isLab ? readLabHeader(lines, today) : {};

  const entries = [];
  const identity = [];
  let kind = isLab ? 'labo' : 'identite';
  let columns = null;
  let places = null; // où commence chaque colonne du tableau
  let visit = null;
  let part = 'anamnese';
  let when = isLab ? header.date : null; // date écrite au-dessus d'un groupe de lignes
  let lab = isLab ? header : null;
  let heading = '';
  const add = (entry) => { entries.push({ id: `l${entries.length + 1}`, ...entry }); return entries.at(-1); };
  const open = (next) => { kind = next; columns = null; visit = null; when = null; lab = null; heading = ''; };

  all.forEach(({ page, text: written, size, xs, edge }) => {
    if (written.length > MAX_LINE) { if (visit) (visit.parts[part] ??= []).push(written); else add({ page, kind: 'texte', text: written, heading }); return; }
    if (edge) { identity.push({ page, text: written }); return; }
    const isBig = size >= body * 1.12;
    if (!isLab) {
      const text = written;
      const title = readTitle(text);
      // Dans une consultation, « Traitement : … » est sa conclusion, pas la rubrique des traitements.
      const isPart = visit && !isBig && PARTS.has(plain(FIELD.exec(text)?.[1] ?? text));
      if (title && !isPart && (isBig || !title.inline || !visit)) {
        open(title.kind);
        if (title.kind === 'texte') heading = text.replace(/\s*:.*$/, '');
        if (title.inline && kind !== 'identite') add({ page, kind: isAbsence(title.inline) ? 'texte' : kind, text: title.inline, ...(isAbsence(title.inline) && { heading: text }) });
        return;
      }
      const dated = kind === 'visite' || isBig ? /^(?:consultation|contact|visite|raadpleging|consultatie|bezoek)?\s*(?:du|le|van|op)?\s*(.+)$/i.exec(text)?.[1] : '';
      const date = dated && findDate(dated, today);
      if (date?.iso && date.index <= 12 && (kind === 'visite' || (isBig && /^(?:consultation|contact|visite|raadpleging|consultatie)/i.test(text)))) {
        if (kind !== 'visite') open('visite');
        const time = /\b([01]?\d|2[0-3])\s?[:hu]\s?([0-5]\d)\b/.exec(dated.slice(date.index + date.raw.length));
        const reason = withoutDate(dated.replace(time?.[0] ?? '\u0000', ' '), date).replace(/\t/g, ' ');
        visit = add({ page, kind: 'visite', text, date: date.iso, time: time ? `${time[1].padStart(2, '0')}:${time[2]}:00` : '', parts: reason ? { motif: [reason] } : {} });
        part = 'anamnese';
        return;
      }
      // Un grand titre inconnu ferme la rubrique : ce qui suit n'est plus une allergie ou un traitement.
      if (isBig && size >= body * 1.25 && kind !== 'identite' && !/\d{3}/.test(text)) { open('texte'); heading = text; return; }
    }
    const found = readColumns(written);
    if (found) { columns = found; places = xs; return; }
    const text = columns ? align(written, xs, columns, places) : written;

    if (kind === 'identite') { identity.push({ page, text }); return; }
    // Un schéma n'a que des mots d'orientation : sa légende est déjà dans la consultation.
    if (kind === 'dessin') return;
    if (visit) {
      const field = FIELD.exec(text);
      const next = field && PARTS.get(plain(field[1]));
      if (next) part = next;
      const said = next && !['tension', 'medecin', 'arts'].includes(plain(field[1])) ? field[2] : text;
      if (said.trim()) (visit.parts[part] ??= []).push(said.replace(/\t/g, '  '));
      visit.text += `\n${text}`;
      return;
    }
    // Une date seule au-dessus d'un groupe vaut pour les lignes qui suivent.
    const date = findDate(text, today);
    // Un rapport de laboratoire a déjà donné la sienne dans son en-tête, et une date de naissance n'est jamais celle d'un résultat.
    const isHeading = !(isLab && header.date) && !/\b(?:n[ée]e?|naissance|geboren|geboortedatum)\b/i.test(text);
    if (date?.iso && isHeading && ['labo', 'mesure', 'vaccin'].includes(kind) && !columns && withoutDate(text, date).length < 45 && !readAnalysis(text) && !(kind === 'vaccin' && withoutDate(text, date).length > 2)
      && !(kind === 'mesure' && readMeasures(text).length)) {
      when = date.iso;
      const name = withoutDate(text, date).replace(/^[\s,:-]+/, '');
      if (kind === 'labo') {
        // « Laboratoire du Parc, INAMI 81234567, demande D-42 »
        const place = name.split(',').find((part) => LAB_WORDS.test(part))?.trim();
        const code = (/\bINAMI\s+([\d. -]{8,14})/i.exec(name)?.[1] || LAB_NUMBER.exec(name)?.[1] || '').replace(/\D/g, '');
        const order = /\b(?:demande|aanvraag)\s*:?\s*([\w./-]{2,30})/i.exec(name)?.[1];
        lab = { ...(isLab && header), date: when, ...(place && { laboratory: place }), ...(code && { code }), ...(order && { order }) };
      }
      return;
    }
    if (kind === 'labo') {
      const label = FIELD.exec(text);
      if (!isLab && label && /^(laboratoire|labo|laboratorium)$/.test(plain(label[1])) && !readAnalysis(text)) { lab = { ...lab, laboratory: label[2].trim() }; return; }
      const row = readAnalysis(text, columns);
      add(row ? { page, kind, text, columns, date: when, lab } : { page, kind: 'texte', text, heading: heading || (isLab ? 'Résultat de laboratoire' : 'Laboratoire') });
      return;
    }
    add({ page, kind, text, columns, ...(when && { date: when }), ...(kind === 'texte' && heading && { heading }) });
  });

  // Une ligne qui porte la date de naissance parle du patient, pas d'un traitement ou d'une allergie.
  const person = readIdentity(isLab ? lines.slice(0, 60) : identity, lines, today);
  entries.filter((entry) => ['traitement', 'arrete', 'allergie'].includes(entry.kind) && person.birthDate && findDate(entry.text, today)?.iso === person.birthDate).forEach((entry) => { entry.kind = 'texte'; });

  // Une ligne trop longue se poursuit sur la suivante, qui commence alors en minuscule ou par une parenthèse.
  const joined = [];
  entries.forEach((entry) => {
    const last = joined.at(-1);
    if (last && last.kind === entry.kind && !['visite', 'labo', 'texte', 'mesure'].includes(entry.kind) && !entry.columns && /^[a-zà-ÿ(,]/.test(entry.text) && last.text.length > 45) last.text += ` ${entry.text}`;
    else joined.push(entry);
  });
  return { identity: person, entries: joined, isLab };
}

// ---------- Identité

const NISS = /\b\d{2}[. ]?\d{2}[. ]?\d{2}[-. ]?\d{3}[-. ]?\d{2}\b/g;
function readIdentity(block, lines, today) {
  const field = (pattern) => after(block, new RegExp(`(?:^|\\s{1}|,)(?:${pattern})\\s*:\\s*([^:]{2,60}?)(?=\\s{2,}|\\s+[A-ZÀ-Ý][\\wà-ÿ' ]{2,20}\\s*:|$)`, 'i'), 120);
  const numbers = [...new Set(lines.flatMap(({ text }) => text.match(NISS) || []).map((number) => readNiss(number)?.niss).filter(Boolean))];
  const birthDate = findDate(after(block, /(?:n[ée]e?(?:\(e\))?\s+le|date de naissance|naissance|geboren(?:\s+op)?|geboortedatum|dob)\s*:?\s*(.{6,30})/i, 120), today)?.iso || null;
  const full = field('nom et pr[ée]nom|nom,? pr[ée]noms?|patiente?|pati[ëe]nt|naam en voornaam|naam patient')
    || after(lines, /^dossier (?:m[ée]dical )?(?:de|du patient|van)\s+(.{3,60})$/i, 5);
  const split = full.replace(/\s*[(,]?\s*(?:n[ée]e?|geboren)\b.*$/i, '').trim();
  const family = field('nom(?: de famille)?|naam|familienaam|achternaam') || '';
  const given = field('pr[ée]noms?|voornaam') || '';
  return { numbers, birthDate, family, given, full: split, gender: /\b(femme|f[ée]minin|vrouw|vrouwelijk)\b/i.test(block.map(({ text }) => text).join('\n').slice(0, 3000)) ? 'female' : /\b(homme|masculin|man|mannelijk)\b/i.test(block.map(({ text }) => text).join('\n').slice(0, 3000)) ? 'male' : 'unknown' };
}

// ---------- Fiches

const cell = (entry, name) => {
  const cells = entry.text.split('\t').map((value) => value.trim());
  return entry.columns?.length === cells.length ? cells[entry.columns.indexOf(name)] || '' : '';
};
const oneLine = (text) => text.replace(/\t/g, ', ').replace(/\s+/g, ' ').replace(/^[\s•·*▪–-]+/, '').trim();
const FROM_PDF = "Repris d'un PDF";
const note = (...parts) => [...parts.filter(Boolean), FROM_PDF].join('\n');

const STRENGTH = /^(.*?\d[\d.,/+ ]*\s?(?:mg|g|µg|μg|mcg|ug|ml|ui|ie|iu|%)(?:\s?\/\s?[\d.,]*\s?(?:ml|g|dose|do|h|u|puff))?(?:\s+(?:compr|comp|cp|co|tabl|caps|gél|gel|sir|susp|sol|amp|inj|spray|patch|pomm|crème|creme|filmomh|zalf|druppels|gouttes)[\wà-ÿ.]*)*)[\s,;:–-]*(.*)$/i;
function readMedicine(entry) {
  const dates = [cell(entry, 'begin'), cell(entry, 'end')];
  let text = cell(entry, 'name') || (entry.columns ? '' : entry.text.split('\t')[0]);
  let dose = cell(entry, 'dose') || (entry.columns ? '' : entry.text.split('\t').slice(1).join(', '));
  if (!text) { text = oneLine(entry.text); dose = ''; }
  const until = /\b(?:jusqu['’]au|fin|stopp?[ée]?(?: le)?|arr[êe]t[ée]?e?(?: le)?|tot|gestopt(?: op)?)\s*:?\s*([\d/.-]{4,10}|\d{1,2} [a-zà-ÿ]+\.? \d{4})/i.exec([text, dose].filter(Boolean).join(' '));
  const end = findDate(dates[1] || until?.[1] || '');
  const all = `${text}${dose ? ` ; ${dose}` : ''}`.replace(until?.[0] ?? '\u0000', '');
  const begin = dates[0] ? findDate(dates[0]) : findDate(all);
  const strip = (value) => withoutDate(value.replace(until?.[0] ?? '\u0000', ''), begin && value.includes(begin.raw) ? begin : null);
  text = oneLine(strip(text));
  dose = oneLine(strip(dose));
  const match = STRENGTH.exec(text);
  if (match) { text = match[1].trim(); dose = [match[2], dose].filter(Boolean).join(', '); }
  else if (!dose) { const [name, ...rest] = text.split(/\s*[:;]\s+|,(?!\d)\s*/); text = name; dose = rest.join(', '); }
  return { name: text, dose, begin, end };
}

const VACCINES = [[/covid|comirnaty|spikevax/i, 'COVID'], [/grippe|influenza|griep|influvac|vaxigrip|alpharix|efluelda/i, 'GRIPPE'], [/t[ée]tan|boostrix|tedivax|infanrix|hexyon/i, 'TETANOS'], [/h[ée]patit[ei]s?\s*b|engerix|twinrix/i, 'HEPATITE_B'], [/pneumo|prevenar|vaxneuvance|apexxnar/i, 'PNEUMOCOQUE'], [/hpv|papillom|gardasil|cervarix/i, 'HPV']];

const MEASURES = [
  [/(?:tension|ta|t\.a\.|bloeddruk|rr|bd|pression)\D{0,20}?(\d{2,3})\s?\/\s?(\d{2,3})/i, (m) => ({ systolic_bp: Number(m[1]), diastolic_bp: Number(m[2]) }), ([a, b]) => a >= 60 && a <= 280 && b >= 30 && b <= 180 && a > b],
  [/(?:poids|gewicht)\D{0,12}?(\d{1,3}(?:[.,]\d+)?)\s*(?:kg|\)|$|\t|,|;)/i, (m) => ({ weight: readNumber(m[1]) }), ([a]) => a > 0.4 && a < 400],
  [/(?:taille|lengte|gestalte)\D{0,12}?(\d{2,3}(?:[.,]\d+)?)\s*cm/i, (m) => ({ height: readNumber(m[1]) }), ([a]) => a > 25 && a < 250],
  [/(?:pouls|fc|fr[ée]quence cardiaque|pols|hartslag)\D{0,16}?(\d{2,3})\b/i, (m) => ({ heart_rate: Number(m[1]) }), ([a]) => a >= 25 && a <= 250],
  [/(?:temp[ée]rature|temperatuur|t°)\D{0,8}?(\d{2}(?:[.,]\d)?)/i, (m) => ({ temperature: readNumber(m[1]) }), ([a]) => a >= 30 && a <= 44],
  [/(?:saturation|saturatie|spo2|sat)\D{0,8}?(\d{2,3})\s*%?/i, (m) => ({ oxygen_saturation: Number(m[1]) }), ([a]) => a >= 50 && a <= 100],
];
/** Mesures vraisemblables d'une ligne ; une valeur impossible reste dans le texte. */
function readMeasures(text) {
  return MEASURES.flatMap(([pattern, read, isPlausible]) => {
    const match = pattern.exec(text);
    const values = match && read(match);
    return values && isPlausible(Object.values(values)) ? [values] : [];
  });
}

/**
 * Patient tiré des lignes rangées, de la même forme que les autres lecteurs.
 * Une ligne qui ne tient pas dans une fiche de sa sorte (vaccin sans date, mesure sans jour) devient un texte.
 *
 * @param {object[]} entries  lignes, avec le rangement choisi par le médecin
 * @param {{ name: string, base64: string }} file  le PDF d'origine, joint au dossier
 */
export function toPatient({ identity: found, entries, isLab }, { today, file }) {
  const warnings = [];
  const warn = (message) => { if (!warnings.includes(message)) warnings.push(message); };
  const patient = {
    format: 'PDF', software: '', identity: null, allergies: [], history: [], medications: [], vaccinations: [], labs: [], vitals: [], consultations: [], documents: [], embedded: [],
    warnings, ignored: [], missing: [], counts: { elements: entries.length, taken: 0, text: 0, duplicates: 0, ignored: 0 },
  };
  const [family, ...given] = found.family ? [found.family, ...found.given.split(/\s+/)] : found.full.includes(',') ? found.full.split(/\s*,\s*/) : [found.full];
  patient.identity = {
    family: (found.family || found.full ? family : '').trim(), given: given.filter(Boolean), niss: null, nissRaw: '', localId: '', birthDate: found.birthDate, birthText: found.birthDate ? readDate(found.birthDate).text : '',
    gender: found.gender, deceased: false, address: [], telecom: [], mutuelle: '', numero_mutuelle: '', attending_physician: '', care_wishes: '', allergiesText: '',
  };
  // Plusieurs numéros valables : celui du médecin ou d'un proche s'y trouve aussi. Aucun n'est choisi.
  if (found.numbers.length > 1) warn('Ce PDF contient plusieurs numéros nationaux. Vérifiez de quel patient il parle.');
  finishIdentity(patient.identity, found.numbers.length === 1 ? found.numbers : [], warn);
  // Le numéro écrit est celui d'un autre, souvent d'un parent : il ne dit pas de qui est ce dossier.
  if (patient.identity.mismatch) patient.identity.niss = null;
  patient.numbers = found.numbers;

  const texts = [];
  const keep = (entry) => { patient.counts.text += 1; texts.push(entry); };
  const refOf = (entry, ...more) => hash(['pdf', entry.kind, plain(entry.text), ...more].join('|'));
  const labs = new Map();
  const vitals = new Map();
  const addVitals = (day, time, values, consultation) => {
    const at = isoDateTime(day, time);
    const key = `${at}|${consultation || ''}`;
    if (!vitals.has(key)) vitals.set(key, { ref: hash(`pdf-vitals|${key}`), measured_at: at, ...(consultation && { consultation }), measured_by: FROM_PDF });
    values.forEach((value) => Object.entries(value).forEach(([name, number]) => { vitals.get(key)[name] ??= number; }));
  };

  entries.forEach((entry) => {
    const { kind } = entry;
    if (kind !== 'visite' && entry.text.length > MAX_LINE) { keep(entry); return; }
    const text = oneLine(entry.text);
    const date = findDate(cell(entry, 'date') || cell(entry, 'begin') || text, today);
    const begin = { ...(date?.iso && date.iso <= today && { date_onset: date.iso }) };
    const loose = date && !date.iso && `Date : ${date.text}`;
    const taken = () => { patient.counts.taken += 1; };

    if (kind === 'allergie') {
      const parts = cell(entry, 'name') ? [text] : text.split(/(?:[;]|,(?!\d))\s*(?![^()]*\))/).filter(Boolean);
      const made = parts.flatMap((one, i) => {
        const bare = cell(entry, 'name') || withoutDate(one, findDate(one, today));
        if (!toAllergyList(bare.split(',')[0]).length || isAbsence(bare)) return [];
        const [, name, reaction] = /^([^(:–]+?)\s*(?:[(:–]|\s-\s)\s*(.*?)\)?$/.exec(bare) || [null, bare, ''];
        return [{ ref: refOf(entry, i), type: 'allergie', title: shorten(name.trim()), ...begin, is_active: !/inacti|r[ée]solu|ancien/i.test(one), notes: note(reaction && `Réaction : ${reaction}`, cell(entry, 'note'), loose) }];
      });
      if (!made.length) { if (isAbsence(text)) warn(`Allergies : le PDF dit « ${shorten(text, 60)} ». À confirmer avec le patient.`); keep(entry); return; }
      patient.allergies.push(...made);
      taken();
    } else if (['chronique', 'antecedent', 'operation', 'famille'].includes(kind)) {
      const bare = cell(entry, 'name') || withoutDate(text, date);
      const code = /[([]?\b([A-Z]\d{2}(?:\.\d{1,2})?)\b[)\]]?/.exec(bare);
      const title = oneLine(code ? bare.replace(code[0], ' ') : bare).replace(/[\s,;:]+$/, '');
      if (!/[a-zà-ÿ]{2}/i.test(title) || isAbsence(title)) { keep(entry); return; }
      patient.history.push({
        ref: refOf(entry), title: shorten(title), description: title.length > 160 ? title : '', ...begin, ...(code && { icd10_code: code[1] }),
        type: { chronique: 'maladie_chronique', operation: 'chirurgie', famille: 'antecedent_familial' }[kind] || 'maladie_passee', is_active: kind === 'chronique',
        notes: note(cell(entry, 'note'), loose),
      });
      taken();
    } else if (kind === 'traitement' || kind === 'arrete') {
      const { name, dose, begin: from, end } = readMedicine(entry);
      if (!/[a-zà-ÿ]{2}/i.test(name) || isAbsence(name)) { keep(entry); return; }
      const isOver = kind === 'arrete' || (end?.iso && end.iso < today) || /\b(arr[êe]t[ée]e?|stopp[ée]e?|gestopt)\b/i.test(entry.text);
      patient.medications.push({
        ref: refOf(entry), name: shorten(name, 200), dosage: '', frequency: dose, startDate: from?.iso || '', endDate: end?.iso || '', archived: Boolean(isOver),
        notes: note(from && !from.iso && `Début : ${from.text}`, end && !end.iso && `Fin : ${end.text}`, cell(entry, 'note')),
      });
      taken();
    } else if (kind === 'vaccin') {
      const day = date?.iso || entry.date;
      const lot = cell(entry, 'lot') || /\b(?:lot|n° de lot|lotnummer)\s*[:.]?\s*([\w-]{3,20})/i.exec(text)?.[1];
      const name = (cell(entry, 'name') || withoutDate(text.replace(/[,;(]?\s*\b(?:lot|n° de lot|lotnummer)\s*[:.]?\s*[\w-]{3,20}\)?/i, ''), date)).trim();
      if (!day || day > today || !/[a-zà-ÿ]{2}/i.test(name)) { if (name && !isAbsence(name)) warn(`Vaccin sans date complète : ${shorten(name, 60)}. Gardé en texte.`); keep(entry); return; }
      patient.vaccinations.push({ ref: refOf(entry, day), vaccine_name: shorten(name), vaccine_type: VACCINES.find(([pattern]) => pattern.test(name))?.[1] || 'AUTRE', vaccination_date: day, ...(lot && { lot_number: lot }), notes: note(cell(entry, 'note')) });
      taken();
    } else if (kind === 'labo') {
      const row = readAnalysis(entry.text, entry.columns);
      const day = findDate(cell(entry, 'date'), today)?.iso || entry.date;
      if (!row || !day || day > today) { if (row) warn('Des analyses n\'ont pas de date dans le PDF : elles sont gardées en texte.'); keep(entry); return; }
      const key = `${day}|${plain(entry.lab?.laboratory)}|${entry.lab?.order || ''}`;
      if (!labs.has(key)) labs.set(key, { day, lab: entry.lab || {}, results: [] });
      labs.get(key).results.push(row);
      taken();
    } else if (kind === 'mesure') {
      const day = date?.iso || entry.date;
      const values = readMeasures(entry.text);
      if (!day || day > today || !values.length) { keep(entry); return; }
      addVitals(day, '', values);
      taken();
    } else if (kind === 'visite' && (entry.date || date?.iso) && (entry.date || date.iso) <= today) {
      const day = entry.date || date.iso;
      const ref = refOf(entry);
      const parts = entry.parts || { anamnese: [withoutDate(text, date)] };
      const reason = (parts.motif || []).join(' ; ');
      patient.consultations.push({
        ref, date_consultation: isoDateTime(day, entry.time), motif: shorten(reason, 300) || "Contact repris d'un PDF",
        anamnese: [reason.length > 300 && reason, ...(parts.anamnese || []), FROM_PDF].filter(Boolean).join('\n'),
        ...Object.fromEntries(['examen_clinique', 'diagnostic', 'prescriptions'].map((name) => [name, (parts[name] || []).join('\n')])),
      });
      const measured = entry.text.split('\n').filter((line) => line.length <= MAX_LINE).flatMap(readMeasures);
      if (measured.length) addVitals(day, entry.time, measured, ref);
      taken();
    } else keep(entry);
  });

  patient.vitals.push(...vitals.values());
  labs.forEach(({ day, lab, results }, key) => {
    const at = isoDateTime(day, '');
    patient.labs.push({
      ref: hash(`pdf-labo|${key}|${results.length}`), laboratory_name: lab.laboratory || 'Laboratoire non précisé', ...(lab.code && { laboratory_code: lab.code }), ...(lab.order && { order_number: lab.order }),
      sample_date: at, result_date: at, status: 'complete', results, has_abnormal: results.some((r) => r.flag && r.flag !== 'normal'), has_critical: false, notes: FROM_PDF,
    });
  });
  if (texts.length) {
    const sections = [];
    texts.forEach((entry) => {
      const title = entry.heading || KINDS[entry.kind];
      if (sections.at(-1)?.title !== title) sections.push({ title, lines: [] });
      sections.at(-1).lines.push(entry.text.replace(/\t/g, '  '));
    });
    patient.documents.push({
      ref: hash(`pdf-texte|${texts.map(({ text }) => text).join('|')}`), title: 'Texte du PDF, non rangé', document_type: 'autre', is_confidential: false,
      description: shorten(texts.map(({ text }) => oneLine(text)).join(' ; '), 300),
      file: { name: 'texte-du-pdf.txt', mime: 'text/plain', text: sections.map(({ title, lines }) => `${title}\n${lines.join('\n')}`).join('\n\n') },
    });
  }
  if (file) {
    patient.documents.push({
      ref: hash(['pdf', file.base64.length, file.base64.slice(0, 500), file.base64.slice(-500)].join('|')), title: shorten(file.name.replace(/\.pdf$/i, ''), 150) || 'Dossier reçu',
      document_type: isLab ? 'resultat_labo' : 'compte_rendu', is_confidential: false, ...(isLab && patient.labs[0] && { document_date: patient.labs[0].sample_date.slice(0, 10) }),
      file: { name: `${fileName(file.name.replace(/\.pdf$/i, ''))}.pdf`, mime: 'application/pdf', base64: file.base64 },
    });
  }
  if (!patient.medications.some((m) => !m.archived)) patient.missing.push('medications');
  if (!patient.allergies.length) patient.missing.push('allergies');
  ['allergies', 'history', 'medications', 'vaccinations', 'labs', 'consultations', 'documents'].forEach((name) => distinctRefs(patient[name]));
  return patient;
}
