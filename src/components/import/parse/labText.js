/**
 * Résultats de laboratoire en texte, tels que les labos belges les envoient encore : HealthOne et Medidoc.
 *
 * Ces deux formats n'ont pas de description publique. Une ligne qui n'est pas reconnue est donc gardée telle
 * quelle dans la remarque : rien n'est deviné, rien n'est perdu. Le message d'origine reste joint au résultat.
 */
import { flagOf, readNumber } from '../../lab/labData.js';
import { finishIdentity, lines } from './kmehr.js';
import { frenchDay, hash, isoDateTime, isoDay, plain, readNiss } from './values.js';
import { ImportError } from './xml.js';

const MAX_TEXT = 20 * 1024 * 1024;
const UNKNOWN_LAB = 'Laboratoire non précisé';
const squeeze = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/** Format d'un résultat en texte d'après son début, ou null. */
export function labKind(start) {
  if (/^\s*(A1\\|\d{5,}\s+S1)/.test(start)) return 'HealthOne';
  return /^#A(?!\/)/m.test(start) && /^#R[a-z]\s*$/im.test(start) ? 'Medidoc' : null;
}

/** Page de code 850, celle des vieux logiciels DOS, à partir de l'octet 128. */
const DOS = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0';
const WINDOWS = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 128 }, (_, i) => 128 + i));

/** « Ren‚ » vient d'un texte DOS lu comme du Windows : les accents sont remis. */
export function restoreAccents(text) {
  const isDos = /[a-z][‚Šˆ…‡‰‹“—][a-z]|[a-z][‚‰](?![\w])/i.test(text) && !/[a-z][éèêëàâçîïôûù]/i.test(text);
  return isDos ? text.replace(/[\u0080-\uffff]/g, (char) => DOS[WINDOWS.indexOf(char)] ?? char) : text;
}

/** jjmmaaaa, jj/mm/aaaa ou aaaammjj. Avec une année sur deux chiffres, le siècle n'est sûr que pour un examen. */
function readDay(raw, { isExam = false } = {}) {
  const text = squeeze(raw);
  const digits = text.replace(/[/.\-\s]/g, '');
  if (/^\d{8}$/.test(digits)) return isoDay(digits.slice(4), digits.slice(2, 4), digits.slice(0, 2)) || isoDay(digits.slice(0, 4), digits.slice(4, 6), digits.slice(6));
  return isExam && /^\d{6}$/.test(digits) ? isoDay(`20${digits.slice(4)}`, digits.slice(2, 4), digits.slice(0, 2)) : null;
}

/** « 4,65 - 5,50 », « <5 » ou « > 60 » ; tout autre texte reste un texte. */
export function readNorms(raw) {
  const text = squeeze(raw).replace(/^[([]\s*|\s*[)\]]$/g, '');
  const number = '([+-]?\\d[\\d ]*(?:[.,]\\d+)?)';
  const between = text.match(new RegExp(`^${number}\\s*(?:-|–|à|tot|\\.\\.)\\s*${number}$`));
  const [low, high] = between ? [readNumber(between[1]), readNumber(between[2])] : [
    readNumber(text.match(new RegExp(`^[>≥]=?\\s*${number}$`))?.[1]), readNumber(text.match(new RegExp(`^[<≤]=?\\s*${number}$`))?.[1]),
  ];
  if ((low === null && high === null) || (low !== null && high !== null && low > high)) return { low: null, high: null, text };
  return { low, high, text };
}

/** « 1.250 » : mille deux cent cinquante ou un virgule vingt-cinq ? On ne tranche pas. */
const isAmbiguous = (text) => /^[1-9]\d{0,2}\.\d{3}$/.test(text);

/** Le signe imprimé par le laboratoire l'emporte ; sinon, la valeur est comparée à ses propres normes. */
function judge(value, { low, high }, mark) {
  const number = isAmbiguous(value) ? null : readNumber(value);
  const limit = value.match(/^([<>])=?\s*(.+)$/);
  const bound = limit && !isAmbiguous(limit[2]) ? readNumber(limit[2]) : null;
  let computed = flagOf(number, low, high);
  if (bound !== null && limit[1] === '<' && low !== null && bound <= low) computed = 'low';
  if (bound !== null && limit[1] === '>' && high !== null && bound >= high) computed = 'high';
  if (!mark) return { number, flag: computed };
  if (/^N$/i.test(mark)) return { number, flag: computed ?? 'normal' };
  const said = /^(\++|H+|>+)$/i.test(mark) ? 'high' : /^(-+|L+|<+)$/i.test(mark) ? 'low' : 'abnormal';
  if (said === 'abnormal') return { number, flag: ['low', 'high'].includes(computed) ? computed : 'abnormal' };
  return { number, flag: ['low', 'high'].includes(computed) && computed !== said ? 'abnormal' : said };
}

function toResult({ code, name, norms, unit, mark, value }) {
  const limits = readNorms(norms);
  const { number, flag } = judge(value, limits, mark);
  return {
    name, value,
    ...(code && { code }), ...(unit && { unit }), ...(number !== null && { numeric_value: number }),
    ...(limits.low !== null && { reference_low: limits.low }), ...(limits.high !== null && { reference_high: limits.high }),
    ...(limits.text && { reference_range: limits.text }), ...(flag && { flag }),
    ...(mark && !/^(N|\+|-|H|L|\*)$/i.test(mark) && { comment: `Signe du laboratoire : ${mark}` }),
  };
}

const newPatient = (format) => ({
  format, software: '', identity: null, allergies: [], history: [], medications: [], vaccinations: [], labs: [], vitals: [], consultations: [], documents: [],
  warnings: [], ignored: [], missing: ['medications', 'allergies'], counts: { elements: 0, taken: 0, text: 0, duplicates: 0, ignored: 0 },
});
const genderOf = (letter, codes) => codes[squeeze(letter).toUpperCase()] || 'unknown';

function toIdentity({ family, given, birth, gender, numbers = [], street, postalCode, city }, warn) {
  const written = numbers.map((number) => number.replace(/\D/g, '')).filter((digits) => /^\d{10,11}$/.test(digits));
  let birthDate = readDay(birth);
  const niss = written.map((number) => readNiss(number, birthDate)).find(Boolean);
  // Année sur deux chiffres ou absente : le numéro national donne la date entière
  birthDate ||= niss?.birthDate || null;
  const identity = {
    family: squeeze(family), given: squeeze(given) ? [squeeze(given)] : [], niss: null, nissRaw: '', localId: '',
    birthDate, birthText: birthDate ? frenchDay(birthDate) : squeeze(birth), gender, deceased: false,
    address: street || city ? [{ line: street ? [squeeze(street)] : [], city: squeeze(city), postalCode: squeeze(postalCode) }] : [],
    telecom: [], mutuelle: '', numero_mutuelle: '', attending_physician: '', care_wishes: '', allergiesText: '',
  };
  finishIdentity(identity, niss ? [niss.niss] : [], warn);
  if (!niss && written.some((digits) => digits.length === 11)) warn('Le numéro national écrit dans ce message n\'est pas valable. Il n\'a pas été repris.');
  return identity;
}

/** Ajoute un protocole au patient. Sans date, il ne peut pas être un résultat daté : son texte reste un document. */
function addProtocol(patient, { laboratory, code, order, day, time, isPartial, results, text, raw }, today) {
  const name = squeeze(laboratory) || UNKNOWN_LAB;
  const notes = text.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '');
  patient.counts.elements += results.length + (notes ? 1 : 0);
  patient.counts.taken += results.length;
  patient.counts.text += notes ? 1 : 0;
  const ref = hash(['labo', plain(name), order, day, JSON.stringify(results), notes].join('|'));
  if (day && day > today) patient.warnings.push(`La date du résultat (${frenchDay(day)}) est dans le futur.`);
  if (!results.length && !notes) { patient.warnings.push('Ce message ne contient aucun résultat.'); return; }
  if (!day) {
    patient.warnings.push("La date du résultat est absente ou illisible. Il est gardé comme document.");
    patient.documents.push({ ref, title: `Résultat de laboratoire, ${name}`, document_type: 'resultat_labo', is_confidential: false, description: squeeze(notes).slice(0, 300), file: { name: 'resultat-de-laboratoire.txt', mime: 'text/plain', text: raw } });
    return;
  }
  const clock = squeeze(time).match(/^([01]\d|2[0-3]):?([0-5]\d)/);
  const at = isoDateTime(day, clock && `${clock[1]}:${clock[2]}`);
  patient.labs.push({
    ref, laboratory_name: name, ...(code && { laboratory_code: code }), ...(order && { order_number: order }),
    sample_date: at, result_date: at, status: isPartial ? 'partial' : 'complete', results,
    has_abnormal: results.some((result) => result.flag && result.flag !== 'normal'), has_critical: false, notes, raw_message: raw,
  });
}

/** Les protocoles d'une même personne se suivent dans un seul fichier. */
function gather(patients, patient) {
  const { niss, family, given, birthDate, birthText } = patient.identity;
  const key = [niss, plain([family, ...given].join(' ')), birthDate || birthText].join('|');
  const known = patients.get(key);
  if (!known) { patients.set(key, patient); return; }
  known.labs.push(...patient.labs);
  known.documents.push(...patient.documents);
  known.warnings = [...new Set([...known.warnings, ...patient.warnings])];
  Object.keys(known.counts).forEach((name) => { known.counts[name] += patient.counts[name]; });
}

const ROLES = { A1: 'laboratory', S1: 'laboratory', A2: 'patient', S2: 'patient', A3: 'address', S3: 'address', S4: 'more', A4: 'request', S5: 'request', A5: 'number', L1: 'result', R1: 'result', L2: 'text', L5: 'text' };

function splitHealthOne(line) {
  // Quatre chiffres précèdent le numéro de la demande dans cette variante
  const numbered = line.match(/^\s*\d{4}(\d+)\s+([A-Z]\d)(.*)$/);
  const [type, protocol, ...fields] = numbered ? [numbered[2], numbered[1], ...numbered[3].split('\\')] : line.trimStart().split('\\');
  return { type, protocol: squeeze(protocol), fields: fields.map((field) => field.trimEnd()) };
}

function readHealthOne(text, today) {
  const protocols = [];
  let current = null;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    if (!raw.trim() || /^\s*END\s*$/i.test(raw)) continue;
    const { type, protocol, fields } = splitHealthOne(raw);
    const role = ROLES[type];
    if (role === 'laboratory') {
      current = { order: protocol, laboratory: fields[0], person: { numbers: [] }, results: [], notes: [], empty: [], unread: [], raw: [], isMixed: false };
      protocols.push(current);
    }
    if (!current) continue;
    current.raw.push(raw);
    if (role === 'laboratory') continue;
    // Une ligne d'un autre protocole peut concerner une autre personne : elle n'entre pas dans les valeurs
    if (role && protocol !== current.order) { current.isMixed = true; current.unread.push(raw); continue; }
    const { person, results, notes } = current;
    if (role === 'patient') Object.assign(person, { family: fields[0], given: fields[1], gender: fields[2], birth: fields[3] });
    else if (role === 'address') Object.assign(person, { street: fields[0], postalCode: fields[1], city: fields[2] });
    else if (role === 'more') Object.assign(person, { birth: person.birth || fields[0], gender: person.gender || fields[1] });
    else if (role === 'request') Object.assign(current, { day: readDay(fields[1], { isExam: true }), time: fields[2], isPartial: /p/i.test(fields[3] || '') });
    else if (role === 'number') person.numbers.push(...fields);
    else if (role === 'text') {
      if (type === 'L2' && notes.length && current.textCode !== fields[0]) notes.push('');
      current.textCode = fields[0];
      notes.push(fields[5] || fields.slice(1).filter(Boolean).join(' '));
    } else if (role === 'result') {
      const [code, name, ...rest] = fields.map(squeeze);
      const last = results.at(-1);
      if (!name && last && last.code === code) {
        const more = rest.filter(Boolean).join(' ');
        if (more) last.value = last.value ? `${last.value}\n${more}` : more;
        continue;
      }
      const [norms, unit, mark, value] = type === 'R1' ? [rest[0] && rest[1] ? `${rest[0]} - ${rest[1]}` : rest[0] ? `>${rest[0]}` : rest[1] ? `<${rest[1]}` : '', rest[2], '', rest[3]] : rest;
      results.push({ code, name: name || code || 'Analyse sans nom', norms, unit, mark, value: value || '' });
    } else current.unread.push(raw);
  }

  const patients = new Map();
  protocols.forEach(({ person, results, notes, unread, raw, isMixed, ...protocol }) => {
    const patient = newPatient('HealthOne');
    const warn = (message) => patient.warnings.push(message);
    patient.identity = toIdentity({ ...person, gender: genderOf(person.gender, { M: 'male', F: 'female', V: 'female' }) }, warn);
    if (isMixed) warn('Des lignes de ce message portent un autre numéro de demande. Elles ne sont pas dans les valeurs, comparez avec le message d\'origine.');
    const empty = results.filter((result) => !result.value).map((result) => result.name);
    addProtocol(patient, {
      ...protocol, raw: raw.join('\n'), results: results.filter((result) => result.value).map(toResult),
      text: lines([notes.join('\n'), empty.length && `Sans valeur dans le message : ${empty.join(', ')}`, unread.length && `Lignes non reconnues :\n${unread.join('\n')}`]),
    }, today);
    gather(patients, patient);
  });
  return [...patients.values()];
}

function readMedidoc(text, today) {
  const all = text.split(/\r\n|\r|\n/).map((line) => line.trimEnd());
  const first = all.findIndex((line) => /^#A(?!\/)/.test(line));
  const header = all.slice(0, first);
  const digits = (header[0] || '').replace(/\D/g, '');
  const isNumbered = digits.length >= 8 && digits.length <= 11;
  const patients = new Map();
  const starts = all.flatMap((line, i) => (/^#A(?!\/)/.test(line) ? [i] : []));
  starts.forEach((start, n) => {
    const block = all.slice(start, starts[n + 1] ?? all.length);
    const until = block.findIndex((line) => /^#R[a-z]\s*$/i.test(line));
    const about = until < 0 ? block : block.slice(0, until);
    const patient = newPatient('Medidoc');
    const warn = (message) => patient.warnings.push(message);
    // Deux ordres existent : la naissance juste après le nom, ou après l'adresse et le numéro national
    const isShort = /^\d{6,8}$/.test(squeeze(about[2]));
    const [birth, sex, request, order, state] = about.slice(isShort ? 2 : 5).map(squeeze);
    const place = squeeze(isShort ? about[8] : about[3]).match(/^(\d{4,5})\s+(.+)$/);
    patient.identity = toIdentity({
      family: about[1]?.slice(0, 24), given: about[1]?.slice(24), birth, gender: genderOf(sex, { X: 'female', Y: 'male', F: 'female', V: 'female', M: 'male' }),
      numbers: [about[0].slice(2), ...(isShort ? [] : [about[4] || ''])], street: isShort ? about[7] : about[2], postalCode: place?.[1], city: place?.[2],
    }, warn);

    const parts = [];
    let isOpen = false;
    (until < 0 ? [] : block.slice(until)).forEach((line) => {
      if (/^#R[a-z]\s*$/i.test(line)) { isOpen = true; parts.push([]); }
      else if (/^#R\/|^#A\/|^#\//.test(line)) isOpen = false;
      else if (isOpen) parts.at(-1).push(line);
      else if (line.trim()) parts.push([line]);
    });
    addProtocol(patient, {
      laboratory: isNumbered ? header[1] : '', code: isNumbered ? digits : '', order: squeeze(order), day: readDay(request, { isExam: true }),
      isPartial: /^P/i.test(state || ''), results: [], text: parts.map((part) => part.join('\n')).join('\n\n'), raw: [...header, ...block].join('\n'),
    }, today);
    gather(patients, patient);
  });
  return [...patients.values()];
}

/** Lecteur au même modèle que ceux du KMEHR et du CSV : ces fichiers sont courts, ils sont lus d'un bloc. */
export function labTextReader(kind, today) {
  let text = '';
  let ready = [];
  return {
    feed(chunk) {
      text += chunk;
      if (text.length > MAX_TEXT) throw new ImportError('Ce fichier de laboratoire est trop grand pour être lu.', 'format');
    },
    take: () => { const done = ready; ready = []; return done; },
    end() {
      const written = restoreAccents(text.replace(/^\uFEFF/, ''));
      text = '';
      ready = (kind === 'HealthOne' ? readHealthOne : readMedidoc)(written, today);
      if (!ready.length) throw new ImportError('Ce fichier ne contient aucun résultat de laboratoire.', 'empty');
    },
    header: { format: kind, software: '' },
  };
}
