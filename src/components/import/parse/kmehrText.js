/** Mise en texte lisible des éléments KMEHR : ce qui n'a pas de champ dans l'app reste lisible. */
import { FIELD_LABELS, label } from './codes.js';
import { deepText, elements, kid, kids, textOf } from './xml.js';
import { readDate } from './values.js';

const join = (parts, separator = ', ') => parts.filter(Boolean).join(separator);
const attr = (node, name) => node?.attrs[name]?.trim() || '';

/** Code brut d'un élément pour une table donnée. */
export const codeOf = (node, scheme) => {
  const code = kids(node, 'cd').find((cd) => attr(cd, 'S') === scheme);
  return code ? textOf(code) : '';
};

/** Nom de la table, ou du logiciel qui a créé un code local. */
const schemeName = (cd) => {
  const scheme = attr(cd, 'S');
  if (scheme === 'ICD') return `CIM-${attr(cd, 'SV') || '10'}`;
  if (scheme === 'ICPC') return `ICPC-${attr(cd, 'SV') || '2'}`;
  if (scheme === 'CD-DRUG-CNK') return 'CNK';
  if (scheme === 'CD-CLINICAL') return 'Code clinique';
  return scheme === 'LOCAL' ? attr(cd, 'SL') : scheme.replace(/^CD-/, '');
};

/** { scheme, code, name, raw } : `name` est un texte lisible, `raw` le code et sa table. */
export const readCode = (cd) => {
  const scheme = attr(cd, 'S');
  const code = textOf(cd);
  return { scheme, code, name: attr(cd, 'DN') || label(scheme, code) || '', raw: join([schemeName(cd), code], ' ') };
};
export const codeText = (cd) => {
  const { scheme, name, code, raw } = readCode(cd);
  if (scheme === 'CD-FED-COUNTRY') return code.toUpperCase();
  if (['CD-UNIT', 'CD-DRUG-ROUTE', 'CD-DRUG-PRESENTATION'].includes(scheme)) return name || code;
  if (!code) return name;
  return label(attr(cd, 'S'), code) || (name ? `${name} (${raw})` : raw);
};

/** Date KMEHR : année, mois, jour ou texte, avec l'heure si elle est donnée. */
export function readMoment(node) {
  if (!node) return null;
  const raw = ['date', 'yearmonth', 'year'].map((name) => textOf(kid(node, name))).find(Boolean);
  const time = textOf(kid(node, 'time'));
  const free = deepText(kid(node, 'text'));
  const date = readDate(raw || (elements(node).length ? '' : textOf(node)));
  if (!date && !free && !time) return null;
  return { iso: date?.iso || null, last: date?.last || null, time, text: join([date?.text, free, !date && time], ' ') };
}

const dayAndTime = (moment) => join([moment?.text, moment?.time && moment.time !== '00:00:00' && moment.iso && `à ${moment.time.slice(0, 5)}`], ' ');

const amount = (low, high) => (low && high && low !== high ? `${low} à ${high}` : high || low);

export const addressLine = (address) => join([
  join([textOf(kid(address, 'street')), textOf(kid(address, 'housenumber')), textOf(kid(address, 'postboxnumber')) && `bte ${textOf(kid(address, 'postboxnumber'))}`], ' '),
  textOf(kid(address, 'text')),
]);

/** Personne ou prestataire : nom, qualités, coordonnées. */
export function partyText(node) {
  const name = join([...kids(node, 'firstname').map(textOf), textOf(kid(node, 'familyname'))], ' ') || textOf(kid(node, 'name'));
  const roles = kids(node, 'cd').map(codeText);
  const ids = kids(node, 'id').filter((id) => attr(id, 'S') === 'ID-HCPARTY').map((id) => `INAMI ${textOf(id)}`);
  const birth = readMoment(kid(node, 'birthdate'));
  const addresses = kids(node, 'address').map((a) => join([addressLine(a), join([textOf(kid(a, 'zip')), textOf(kid(a, 'city'))], ' ')]));
  const phones = kids(node, 'telecom').map((t) => textOf(kid(t, 'telecomnumber')));
  const known = ['id', 'cd', 'firstname', 'familyname', 'name', 'birthdate', 'sex', 'address', 'telecom', 'recorddatetime'];
  const others = elements(node).filter((child) => !known.includes(child.name)).map(fieldText);
  return join([
    join([name, roles.length && `(${roles.join(', ')})`], ' '), ...ids, birth && `né(e) le ${birth.text}`, ...addresses, ...phones, ...others,
  ]);
}
/** Numéro INAMI d'un prestataire ou d'un laboratoire, tel qu'il est écrit dans le fichier. */
export const partyNumber = (node) => textOf(kids(node, 'id').find((id) => attr(id, 'S') === 'ID-HCPARTY'));
export const partyName = (node) => join([...kids(node, 'firstname').map(textOf), textOf(kid(node, 'familyname'))], ' ') || textOf(kid(node, 'name'));

/** Produit médicamenteux : { name, codes } */
export function readProduct(node) {
  const names = ['intendedname', 'deliveredname', 'name', 'tradename'].map((n) => deepText(kid(node, n))).filter(Boolean);
  const codes = elements(node).filter((c) => /cd$/.test(c.name)).map(codeText);
  const known = /cd$|^(intendedname|deliveredname|name|tradename)$/;
  const others = [
    textOf(node),
    ...elements(node).filter((c) => !known.test(c.name)).map((c) => (c.name === 'text' || c.name === 'magistraltext' ? deepText(c) : fieldText(c))),
  ].filter(Boolean);
  const [name = others.shift() || '', ...rest] = [...new Set(names)];
  return { name, codes, others: [...rest.map((n) => `Délivré : ${n}`), ...others] };
}
const PRODUCTS = ['medicinalproduct', 'substanceproduct', 'compoundprescription', 'medication'];

/** Contenu d'un élément, rangé par nature. Chaque valeur lisible se retrouve dans une des listes. */
export function readContents(item) {
  const found = { texts: [], codes: [], products: [], values: [], parties: [], moment: null, links: [] };
  const read = (node) => {
    const unit = unitOf(node) || textOf(kid(node, 'unit'));
    const dated = kids(node, 'date').length + kids(node, 'time').length + kids(node, 'year').length + kids(node, 'yearmonth').length > 0;
    if (dated) {
      const moment = readMoment({ name: 'content', attrs: {}, parts: elements(node).filter((c) => c.name !== 'text') });
      if (found.moment) found.values.push({ text: dayAndTime(moment) });
      else found.moment = moment;
    }
    const own = textOf(node);
    if (own) found.texts.push(own);
    elements(node).forEach((child) => {
      const { name } = child;
      if (name === 'text') found.texts.push(deepText(child));
      else if (name === 'cd') found.codes.push(readCode(child));
      else if (name === 'decimal' || name === 'unsignedInt') found.values.push({ number: textOf(child), unit, text: join([textOf(child), unit], ' ') });
      else if (name === 'boolean') found.values.push({ text: textOf(child) === 'true' ? 'oui' : 'non' });
      else if (PRODUCTS.includes(name)) found.products.push(readProduct(child));
      else if (name === 'hcparty' || name === 'person') found.parties.push(child);
      else if (name === 'lnk') found.links.push(child);
      else if (!['id', 'unit', 'date', 'time', 'year', 'yearmonth', 'confidentiality'].includes(name)) found.values.push({ text: fieldText(child) });
    });
  };
  kids(item, 'content').forEach(read);
  kids(item, 'text').forEach((text) => found.texts.push(deepText(text)));
  found.texts = found.texts.filter(Boolean);
  found.codes = found.codes.filter((code) => code.code || code.name);
  found.values = found.values.filter((value) => value.text);
  return found;
}

/** Lecture générique d'un champ : « Libellé : contenu », avec tout ce qu'il contient. */
export function fieldText(node) {
  const name = FIELD_LABELS[node.name] || node.name;
  const inside = elements(node);
  if (!inside.length) {
    const own = textOf(node);
    const value = { true: 'oui', false: 'non' }[own] || own;
    return value ? `${name} : ${readableDate(value)}` : '';
  }
  if (['date', 'year', 'yearmonth'].some((part) => kids(node, part).length)) return `${name} : ${dayAndTime(readMoment(node))}`;
  if (['hcparty', 'person'].includes(node.name)) return partyText(node);
  const unit = unitOf(node) || textOf(kid(node, 'unit'));
  const parts = inside.map((child) => {
    if (child.name === 'cd') return codeText(child);
    if (child.name === 'id' || child.name === 'unit') return '';
    if (child.name === 'text') return deepText(child);
    if (child.name === 'hcparty' || child.name === 'person') return partyText(child);
    if (child.name === 'decimal') return join([textOf(child), unit], ' ');
    return fieldText(child);
  });
  if (unit && !kid(node, 'decimal')) parts.push(unit);
  const text = join([textOf(node), ...parts]).trim();
  return text ? `${name} : ${text}` : '';
}
const readableDate = (value) => (/^\d{4}-\d\d-\d\d(T|$)/.test(value) ? readDate(value).text : value);

const unitOf = (node) => elements(kid(node, 'unit')).map((cd) => (cd.name === 'cd' ? readCode(cd).name || textOf(cd) : textOf(cd))).join(' ');
const measure = (node) => join([textOf(kid(node, 'decimal')), unitOf(node)], ' ');

/** Posologie d'un médicament : { dosage, frequency }, tels que les affiche la liste des traitements. */
export function readPosology(item) {
  const posology = kid(item, 'posology');
  const takes = kid(posology, 'takes');
  const dose = amount(textOf(kid(posology, 'low')), textOf(kid(posology, 'high')));
  const times = amount(textOf(kid(takes, 'low')), textOf(kid(takes, 'high')));
  const periods = kids(kid(item, 'frequency'), 'periodicity').flatMap((p) => kids(p, 'cd')).map(codeText);
  // « 5 jours sur 7 » : deux quantités, numérateur et dénominateur
  const [on, outOf] = ['nominator', 'denominator'].map((name) => measure(kid(item, 'frequency', name, 'quantity')));
  const ratio = on && outOf && `${on} sur ${outOf}`;
  const otherFrequency = [ratio, ...elements(kid(item, 'frequency'))
    .filter((c) => c.name !== 'periodicity' && !(ratio && ['nominator', 'denominator'].includes(c.name))).map(fieldText)];

  const schedule = [];
  let step = [];
  elements(kid(item, 'regimen')).forEach((part) => {
    if (part.name === 'daynumber') step.push(`jour ${textOf(part)}`);
    else if (part.name === 'date') step.push(readDate(textOf(part))?.text);
    else if (part.name === 'weekday') step.push(join([...kids(part, 'cd').map(codeText), kid(part, 'weeknumber') && `semaine ${textOf(kid(part, 'weeknumber'))}`], ' '));
    else if (part.name === 'daytime') step.push(textOf(kid(part, 'time')).slice(0, 5) || kids(kid(part, 'dayperiod'), 'cd').map(codeText).join(' '));
    else if (part.name === 'quantity') {
      schedule.push(join([join(step, ' '), measure(part)], ' : '));
      step = [];
    } else step.push(fieldText(part));
  });

  const duration = kid(item, 'duration');
  return {
    dosage: join([dose, unitOf(posology)], ' '),
    frequency: join([
      deepText(kid(posology, 'text')),
      join([times && `${times} prise(s)`, ...periods], ' '),
      ...otherFrequency,
      ...kids(item, 'dayperiod').flatMap((p) => kids(p, 'cd')).map(codeText),
      schedule.join(' ; '),
      duration && `pendant ${measure(duration)}`,
    ]),
  };
}
export const POSOLOGY_FIELDS = ['posology', 'frequency', 'dayperiod', 'regimen', 'duration'];
export { dayAndTime, join };
