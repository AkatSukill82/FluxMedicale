/**
 * Fichiers FHIR R4 (JSON, NDJSON et XML) vers des dossiers de patients.
 *
 * Tous les fichiers choisis forment un seul export : souvent un fichier par type d'élément
 * (Patient.ndjson, Observation.ndjson…), parfois un par patient. Une première lecture note à qui
 * appartient chaque élément, sans rien garder d'autre ; la suivante rassemble les dossiers par
 * petits groupes. Un export de plusieurs centaines de mégaoctets ne tient ainsi jamais en mémoire.
 *
 * Rien n'est téléchargé : une référence se cherche dans les fichiers, ou reste sans réponse.
 */
import { plainError } from '../../../lib/plainError.js';
import { readRecord } from './fhir.js';
import { isObject, keysOf, list, referenceKeys, str, typeText } from './fhirText.js';
import { textChunks } from './text.js';
import { addIgnored, plain, readNiss } from './values.js';
import { ImportError, createXmlReader } from './xml.js';

export const FHIR_LIMITS = {
  json: 100 * 1024 * 1024, // un fichier JSON d'une pièce, ou une ligne de NDJSON
  depth: 100,
  batch: 64 * 1024 * 1024, // dossiers rassemblés en une fois
};

const NAMESPACE = /\sxmlns(?::[\w.-]+)?\s*=\s*["']http:\/\/hl7\.org\/fhir["']/;
export const isFhirXml = (start) => NAMESPACE.test(start.match(/<(?![?!])[^>]*>/)?.[0] || '');

const later = () => new Promise((resolve) => { setTimeout(resolve); });

// Ce qui ne va pas dans un dossier médical, avec la raison dite au médecin
const BILLING = "donnée d'argent, sans place dans le dossier médical";
const TRACE = "trace du fonctionnement de l'ancien logiciel";
const DROPPED = new Map([
  ...['Claim', 'ClaimResponse', 'ExplanationOfBenefit', 'Invoice', 'Account', 'ChargeItem', 'PaymentNotice', 'PaymentReconciliation', 'CoverageEligibilityRequest', 'CoverageEligibilityResponse', 'EnrollmentRequest', 'EnrollmentResponse', 'Contract']
    .map((type) => [type, ['Facturation', BILLING]]),
  ...['Provenance', 'AuditEvent', 'MessageHeader', 'OperationOutcome', 'Subscription', 'Linkage'].map((type) => [type, ['Historique technique', TRACE]]),
  ...['StructureDefinition', 'ValueSet', 'CodeSystem', 'ConceptMap', 'NamingSystem', 'CapabilityStatement', 'SearchParameter', 'OperationDefinition', 'ImplementationGuide', 'Questionnaire', 'PlanDefinition',
    'ActivityDefinition', 'Measure', 'Library', 'Schedule', 'Slot', 'Group', 'Person', 'ResearchStudy', 'MedicationKnowledge'].map((type) => [type, ['Réglage ou liste du logiciel', 'ne concerne pas un patient']]),
]);
// Cités par les dossiers pour nommer un prestataire, un lieu ou un produit
const DIRECTORY = ['Practitioner', 'PractitionerRole', 'Organization', 'Location', 'Medication', 'Substance', 'HealthcareService', 'Endpoint', 'Device'];

// Lecture

function checkDepth(value, left) {
  if (!left) throw new ImportError('Le fichier dépasse les limites de sécurité (trop de niveaux).', 'limit');
  for (const key in value) if (typeof value[key] === 'object' && value[key] !== null) checkDepth(value[key], left - 1);
}

/** Éléments d'un Bundle, d'un tableau ou d'un résultat d'opération, imbriqués ou non. */
function* unpack(value, entry = {}) {
  if (Array.isArray(value)) for (const item of value) yield* unpack(item);
  else if (isObject(value) && typeof value.resourceType === 'string') {
    if (value.resourceType === 'Bundle') {
      yield { page: list(value.link).some((link) => str(link?.relation) === 'next') ? 'next' : str(value.type) === 'searchset' && 'last' };
      for (const item of list(value.entry)) {
        if (str(item?.request?.method) === 'DELETE') yield { deleted: referenceKeys(item.request.url), modified: item.response?.lastModified };
        else if (item?.resource) yield* unpack(item.resource, { fullUrl: item.fullUrl, modified: item.response?.lastModified });
      }
    } else if (value.resourceType === 'Parameters') for (const parameter of list(value.parameter)) yield* unpack(parameter?.resource);
    else yield { resource: value, fullUrl: entry.fullUrl, modified: value.meta?.lastUpdated || entry.modified };
  }
}

const toHtml = (part) => (typeof part === 'string' ? part.replace(/&/g, '&amp;').replace(/</g, '&lt;') : `<${part.name}>${part.parts.map(toHtml).join('')}</${part.name}>`);

/** Élément XML vers la forme JSON du même contenu. Un champ répété devient un tableau. */
function fromXml(node, isResource) {
  const value = Object.create(null);
  if (isResource) value.resourceType = node.name;
  if (node.attrs.url) value.url = node.attrs.url;
  const add = (name, item) => { value[name] = name in value ? [...list(value[name]), item] : item; };
  node.parts.filter((part) => typeof part !== 'string').forEach((part) => {
    if (part.name === 'div') add('div', toHtml(part));
    else if (part.name === 'contained' || part.name === 'resource') part.parts.filter((inner) => typeof inner !== 'string').forEach((inner) => add(part.name, fromXml(inner, true)));
    else {
      if (part.attrs.value !== undefined) add(part.name, part.attrs.value);
      if (part.parts.length) add(part.attrs.value === undefined ? part.name : `_${part.name}`, fromXml(part));
    }
  });
  return value;
}

/** Morceaux d'un fichier XML : un élément du Bundle à la fois. */
async function* readXml(source, options) {
  const root = source.about.start.match(/<(?![?!])(?:[\w.-]+:)?([\w.-]+)/)[1];
  let ready = [];
  let line = 0;
  const add = (value) => { ready.push({ line, value, size: 4000 }); line += 1; };
  const reader = createXmlReader({
    records: [root === 'Bundle' ? 'entry' : root],
    onRecord(node, parent) {
      if (root === 'Bundle' && parent === 'Bundle') add({ resourceType: 'Bundle', entry: [fromXml(node)] });
      else if (parent === null) add(fromXml(node, true));
    },
  });
  for await (const chunk of textChunks(source, source.about.encoding, options)) {
    let failure = null;
    try { reader.feed(chunk); } catch (error) { failure = error; }
    yield ready;
    ready = [];
    if (failure) throw failure;
  }
  reader.end();
}

const parseLine = (text) => { try { return JSON.parse(text); } catch { return undefined; } };

/**
 * Morceaux d'un fichier JSON : le fichier entier, ou une ligne à la fois pour le NDJSON.
 * @param wants  (n° de la ligne) → faux pour la passer sans la lire
 */
async function* readJson(source, { limits, wants, onDamage, ...options }) {
  let parts = [];
  let size = 0;
  let line = 0;
  let byLine = null; // la première ligne le dit : complète à elle seule, ou début d'un seul grand texte
  let ready = [];
  const add = (text) => {
    parts.push(text);
    size += text.length;
    if (size > limits.json) throw new ImportError("Ce fichier JSON est trop grand pour être lu en une fois. Refaites l'export en plusieurs fichiers, ou au format NDJSON.", 'limit');
  };
  const flush = () => { const text = parts.join('').trim(); parts = []; size = 0; return text; };
  const addLine = (text, known) => {
    if (!text) return;
    if (wants(line)) {
      const value = known ?? parseLine(text);
      if (value === undefined) onDamage();
      ready.push({ line, value, size: text.length });
    }
    line += 1;
  };
  for await (const chunk of textChunks(source, source.about.encoding, options)) {
    let from = 0;
    for (let end = chunk.indexOf('\n'); end >= 0 && byLine !== false; end = chunk.indexOf('\n', from)) {
      add(chunk.slice(from, end));
      from = end + 1;
      const text = flush();
      const first = byLine === null && text ? parseLine(text) : undefined;
      if (byLine === null && text) byLine = first !== undefined;
      if (byLine === false) add(`${text}\n`);
      else addLine(text, first);
    }
    add(chunk.slice(from));
    yield ready;
    ready = [];
  }
  const text = flush();
  if (byLine) addLine(text);
  else {
    const value = parseLine(text);
    // Un NDJSON dont la première ligne est abîmée ressemble à un texte illisible
    const rows = value === undefined ? text.split('\n').map((row) => row.trim()).filter(Boolean) : [];
    if (value !== undefined) ready.push({ line: 0, value, size: text.length });
    else if (rows.some((row) => typeof parseLine(row)?.resourceType === 'string')) rows.forEach((row) => addLine(row));
    else throw new ImportError('Ce fichier JSON est abîmé ou incomplet.', 'malformed');
  }
  yield ready;
}

const readParts = (source, options) => (source.about.start.replace(/^\uFEFF/, '').trimStart().startsWith('<') ? readXml(source, options) : readJson(source, options));

// À qui appartient chaque élément

const isDate = (value) => /^\d{4}-\d\d-\d\d/.test(str(value));

/** Deux fiches décrivent-elles la même personne ? Un numéro interne ne suffit pas entre deux logiciels. */
function samePerson(a, b, sharesId) {
  if (a.niss && b.niss) return a.niss === b.niss;
  const [birth, family] = ['birthDate', 'family'].map((name) => (a[name] && b[name] ? a[name] === b[name] : null));
  // Deux versions de la même fiche : un nom ou une date a pu être corrigé, pas les deux
  if (sharesId && a.file === b.file) return !(a.url && b.url && a.url !== b.url) && !(birth === false && family === false);
  return birth ?? (Boolean(sharesId) && (sharesId === 'uuid' || family !== false));
}

/** Première lecture : les patients, l'annuaire, et le propriétaire de chaque élément. */
async function indexFiles(sources, { signal, onBytes, limits }) {
  const index = { problems: [], ignored: [], software: [], files: [], people: [], shared: new Map(), loose: new Map(), deleted: new Map() };
  const patients = [];
  const links = [];
  const linkIds = new Map();
  const binaries = [];
  const cites = new Map(); // fichier joint → liens des éléments qui le citent
  const pages = { next: 0, last: 0 };
  let errors = 0;
  let total = 0;
  let recognized = 0;

  const linkOf = (file, references) => {
    const keys = references.map((reference) => referenceKeys(reference, 'Patient')).filter((one) => one.length);
    if (!keys.length) return -1;
    const name = JSON.stringify([file, keys]);
    if (!linkIds.has(name)) { linkIds.set(name, links.length); links.push({ file, keys, types: new Map(), size: 0 }); }
    return linkIds.get(name);
  };
  const patientReferences = (r) => [r.subject, r.patient, r.beneficiary, r.for, r.individual, ...list(r.participant).map((p) => p?.actor)].flatMap(list).filter((reference) => isObject(reference));
  const attachments = (r) => [...list(r.content).map((content) => content?.attachment || content), ...list(r.presentedForm), ...list(r.payload).map((payload) => payload?.contentAttachment)];

  const share = (resource, keys, file) => {
    if (!DIRECTORY.includes(resource.resourceType)) index.loose.set(resource, typeText(resource.resourceType));
    else addIgnored(index.ignored, 'Annuaire (prestataires, lieux, produits)', 'cité dans les dossiers, sans fiche à part');
    keys.forEach((key) => {
      index.shared.set(`${file}|${key}`, resource);
      // Le même numéro dans deux fichiers peut désigner deux choses : il ne vaut alors que dans son fichier
      index.shared.set(key, index.shared.has(key) && JSON.stringify(index.shared.get(key)) !== JSON.stringify(resource) ? null : resource);
    });
  };

  function addPatient(resource, keys, url, file, n) {
    const numbers = list(resource.identifier).filter((id) => /\/NamingSystem\/ssin$/.test(str(id?.system))).map((id) => readNiss(str(id.value), str(resource.birthDate))?.niss);
    patients.push({
      file, n, keys, url: /^https?:/.test(str(url)) ? str(url) : '', niss: numbers.find(Boolean), birthDate: isDate(resource.birthDate) ? str(resource.birthDate).slice(0, 10) : '',
      family: plain(list(resource.name).map((name) => str(list(name?.family)[0]) || str(name?.text)).find(Boolean)), person: patients.length,
    });
  }

  for (const [file, source] of sources.entries()) {
    const owners = []; // numéro du lien de chaque élément ; -1 : aucun ; -2 : fiche d'un patient ; -3 : fichier joint
    const entry = { source, owners, starts: [] };
    index.files.push(entry);
    let damaged = 0;
    let found = 0;
    let isFhir = false;
    const add = ({ resource, fullUrl, modified, deleted, page }, size) => {
      if (page) { pages[page] += 1; return; }
      if (page !== undefined) return;
      if (deleted) { deleted.forEach((key) => index.deleted.set(key, Date.parse(modified) || Infinity)); return; }
      found += 1;
      const type = resource.resourceType;
      const keys = keysOf(resource, fullUrl);
      const n = owners.length;
      if (type === 'Patient') { owners.push(-2); addPatient(resource, keys, fullUrl, file, n); return; }
      if (type === 'OperationOutcome') errors += 1;
      if (type === 'MessageHeader') index.software.push(str(resource.source?.software) || str(resource.source?.name));
      // Patient écrit dans l'élément lui-même : il n'a de numéro que là
      const references = patientReferences(resource);
      const inside = references.map((reference) => str(reference.reference)).find((reference) => reference.startsWith('#'));
      const own = inside && !DROPPED.has(type) && list(resource.contained).find((item) => item?.resourceType === 'Patient' && `#${str(item.id)}` === inside);
      const key = `#${file}.${n}`;
      const link = linkOf(file, own ? [{ reference: key }] : references);
      if (own) addPatient(own, [key, ...keysOf({ ...own, id: '' })], '', file, -1 - n);
      if (type === 'Binary') { owners.push(-3); binaries.push({ file, n, keys, link: linkOf(file, list(resource.securityContext)), size }); return; }
      owners.push(link);
      if (link >= 0) {
        const label = DROPPED.get(type)?.[0] || typeText(type);
        links[link].types.set(label, (links[link].types.get(label) || 0) + 1);
        if (!DROPPED.has(type)) links[link].size += size;
        attachments(resource).filter((attachment) => str(attachment?.url)).flatMap((attachment) => referenceKeys(str(attachment.url))).forEach((cited) => [`${file}|${cited}`, cited].forEach((name) => cites.set(name, (cites.get(name) || new Set()).add(link))));
      } else if (DROPPED.has(type)) addIgnored(index.ignored, ...DROPPED.get(type));
      else share(resource, keys, file);
    };
    try {
      let paused = Date.now();
      for await (const parts of readParts(source, { signal, onBytes, limits, wants: () => true, onDamage: () => { damaged += 1; } })) {
        parts.forEach(({ line, value, size }) => {
          entry.starts[line] = owners.length;
          if (value === undefined) return;
          checkDepth(value, limits.depth);
          const items = [...unpack(value)];
          isFhir ||= items.length > 0;
          items.forEach((item) => add(item, size / items.length));
        });
        if (Date.now() - paused > 40) { await later(); paused = Date.now(); }
      }
      if (!isFhir) throw new ImportError("Ce fichier JSON n'est pas au format FHIR.", 'format');
      recognized += 1;
    } catch (error) {
      if (!(error instanceof ImportError)) throw error;
      if (error.code === 'format' && sources.length > 1) addIgnored(index.ignored, `Fichier ${source.name.match(/\.(\w{1,8})$/)?.[1]?.toLowerCase() || 'sans extension'}`, 'format non reconnu');
      else index.problems.push({ file: source.name, code: error.code, message: found ? `${error.message} Les ${found} premiers éléments ont été lus, la suite ne l'est pas.` : error.message });
    }
    if (damaged) index.problems.push({ file: source.name, message: damaged === 1 ? "1 ligne abîmée n'a pas été lue." : `${damaged} lignes abîmées n'ont pas été lues.` });
    total += found;
  }

  // Une personne peut avoir plusieurs fiches : même NISS, ou même numéro sans rien qui s'oppose
  const root = (n) => { let at = n; while (patients[at].person !== at) at = patients[at].person; return at; };
  const byKey = new Map();
  patients.forEach((patient, n) => {
    const keys = patient.niss ? [...patient.keys, `niss|${patient.niss}`] : patient.keys;
    keys.forEach((key) => {
      if (!byKey.has(key)) byKey.set(key, []);
      const known = byKey.get(key);
      const sharesId = !key.includes('?') && (/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(key) ? 'uuid' : 'id');
      const same = known.find((other) => samePerson(patients[other], patient, sharesId));
      if (same !== undefined) patients[Math.max(root(same), root(n))].person = Math.min(root(same), root(n));
      known.push(n);
    });
  });

  const addresses = []; // dossier → adresses complètes de ses fiches
  const numbers = new Map(); // fiche → numéro du dossier, dans l'ordre des fichiers
  const people = new Map(); // clé → dossiers possibles
  patients.forEach((patient, n) => {
    const first = root(n);
    if (!numbers.has(first)) { numbers.set(first, index.people.length); index.people.push({ files: new Set(), size: 0 }); addresses.push(new Set()); }
    patient.number = numbers.get(first);
    index.people[patient.number].files.add(patient.file);
    if (patient.url) addresses[patient.number].add(patient.url);
    patient.keys.flatMap((key) => [key, `${patient.file}|${key}`]).forEach((key) => people.set(key, (people.get(key) || new Set()).add(patient.number)));
  });
  /** Dossier désigné, cherché d'abord dans le même fichier. Deux dossiers possibles : aucun. */
  const ownerOf = ({ file, keys }) => {
    for (const [url, key] of keys.flatMap((all) => all.map((one) => [all[0], one]))) {
      const found = people.get(`${file}|${key}`) || people.get(key);
      if (found?.size > 1) return -1;
      const [number] = found || [];
      // Même numéro, mais sur un autre serveur : ce n'est pas la même personne
      const isElsewhere = found && key !== url && !key.includes('?') && /^https?:/.test(url) && addresses[number].size > 0 && !addresses[number].has(url);
      if (found && !isElsewhere) return number;
    }
    return -1;
  };
  links.forEach((link) => { link.owner = ownerOf(link); });

  let lost = 0;
  const lose = (label, count) => { lost += count; addIgnored(index.ignored, label, "le patient n'est pas dans l'export", count); };
  links.forEach((link) => {
    if (link.owner < 0) link.types.forEach((count, label) => lose(label, count));
    else { index.people[link.owner].files.add(link.file); index.people[link.owner].size += link.size; }
  });
  index.files.forEach(({ owners }) => owners.forEach((owner, n) => { if (owner >= 0) owners[n] = links[owner].owner; }));
  patients.filter(({ n }) => n >= 0).forEach(({ file, n, number }) => { index.files[file].owners[n] = number; });
  binaries.forEach(({ file, n, keys, link, size }) => {
    const cited = keys.map((key) => cites.get(`${file}|${key}`) || cites.get(key)).find(Boolean) || [link];
    const owners = new Set([...cited].map((id) => links[id]?.owner ?? -1));
    const owner = owners.size === 1 ? [...owners][0] : -1;
    index.files[file].owners[n] = owner;
    if (owner < 0) lose(typeText('Binary'), 1);
    else { index.people[owner].files.add(file); index.people[owner].size += size; }
  });
  index.contained = new Map(patients.filter(({ n }) => n < 0).map(({ file, n, number }) => [`${file}.${-1 - n}`, number]));

  if (pages.next && !pages.last) index.problems.push({ file: '', message: "L'export n'est pas complet : il annonce une page suivante qui n'est pas dans les fichiers choisis." });
  if (!index.people.length && recognized) {
    index.problems.push({
      file: sources.length === 1 ? sources[0].name : '', code: 'empty',
      message: errors && errors === total ? "Ce fichier contient un message d'erreur de l'ancien logiciel, pas des dossiers. Refaites l'export." : 'Ce fichier ne contient aucun dossier de patient.',
    });
    index.loose.clear();
    index.ignored = [];
  } else if (lost) index.lost = lost;
  return index;
}

/** Dossiers à rassembler ensemble, dans l'ordre des fichiers. */
function groups(people, limit) {
  const result = [];
  let size = Infinity;
  people.forEach((person, number) => {
    if (size + person.size > limit) { result.push([]); size = 0; }
    result.at(-1).push(number);
    size += person.size;
  });
  return result;
}

/**
 * Patients de tous les fichiers FHIR choisis, un par un.
 * @param sources  fichiers déjà reconnus ; ce que la première lecture apprend reste sur le premier
 */
export async function* readFhir(sources, report, { signal, onBytes, today, limits: chosen }) {
  const limits = { ...FHIR_LIMITS, ...chosen };
  // La première lecture compte pour moitié dans l'avancement
  const isKnown = Boolean(sources[0].about.fhir);
  const index = sources[0].about.fhir ??= await indexFiles(sources, { signal, onBytes: (count) => onBytes(count / 2), limits });
  report.problems.push(...index.problems);
  index.ignored.forEach((entry) => addIgnored(report.ignored, entry.label, entry.reason, entry.count));

  const used = new Set();
  const software = [...new Set(index.software.filter(Boolean))].join(', ');
  const batches = groups(index.people, limits.batch).map((people) => ({ people, files: [...new Set(people.flatMap((number) => [...index.people[number].files]))].sort((a, b) => a - b) }));
  const sizeOf = (files) => files.reduce((sum, file) => sum + sources[file].size, 0);
  const planned = batches.reduce((sum, batch) => sum + sizeOf(batch.files), 0) || 1;
  const all = sizeOf([...sources.keys()]);

  for (const batch of batches) {
    const records = new Map(batch.people.map((number) => [number, { patients: [], resources: [], dropped: [], file: '' }]));
    for (const file of batch.files) {
      const { source, owners, starts } = index.files[file];
      const wants = (line) => {
        const end = starts[line + 1] ?? owners.length;
        for (let n = starts[line]; n < end; n += 1) if (records.has(owners[n]) || records.has(index.contained.get(`${file}.${n}`))) return true;
        return false;
      };
      let paused = Date.now();
      try {
        for await (const parts of readParts(source, { signal, onBytes: (count) => onBytes((count * all) / planned / (isKnown ? 1 : 2)), limits, wants, onDamage() {} })) {
          parts.forEach(({ line, value }) => {
            let n = starts[line];
            for (const { resource, fullUrl, modified } of unpack(value)) {
              if (!resource) continue;
              const record = records.get(owners[n]);
              const holder = records.get(index.contained.get(`${file}.${n}`));
              n += 1;
              if (holder) {
                holder.patients.push(...list(resource.contained).filter((item) => item?.resourceType === 'Patient').map((patient) => ({ resource: { ...patient, id: '' }, modified })));
                holder.file ||= source.name;
              }
              if (!record) continue;
              if (resource.resourceType === 'Patient') { record.patients.push({ resource, modified }); record.file ||= source.name; }
              else if (DROPPED.has(resource.resourceType)) record.dropped.push(DROPPED.get(resource.resourceType));
              else record.resources.push({ resource, modified, file, keys: keysOf(resource, fullUrl) });
            }
          });
          if (Date.now() - paused > 40) { await later(); paused = Date.now(); }
        }
      } catch (error) {
        // Déjà dit à la première lecture : ce qui précède l'erreur est gardé
        if (!(error instanceof ImportError)) throw error;
      }
    }
    let paused = Date.now();
    for (const [number, record] of records) {
      records.delete(number);
      if (!record.patients.length) continue;
      /** Élément partagé entre dossiers : dans le même fichier d'abord. */
      const findShared = (keys, file) => {
        const found = keys.flatMap((key) => [`${file}|${key}`, key]).map((key) => index.shared.get(key)).find(Boolean);
        if (index.loose.has(found)) used.add(found);
        return found;
      };
      let patient = null;
      try { patient = readRecord({ ...record, deleted: index.deleted, findShared }, today); } catch (error) {
        report.problems.push({ file: record.file, message: `Le dossier n° ${number + 1} n'a pas pu être lu. ${plainError(error)}` });
      }
      if (patient) yield Object.assign(patient, { file: record.file, software });
      signal?.throwIfAborted();
      if (Date.now() - paused > 40) { await later(); paused = Date.now(); }
    }
  }

  const orphans = [...index.loose].filter(([resource]) => !used.has(resource));
  orphans.forEach(([, label]) => addIgnored(report.ignored, label, "le patient n'est pas indiqué"));
  const lost = (index.lost || 0) + orphans.length;
  if (lost) report.problems.push({ file: '', message: lost === 1 ? "1 élément ne désigne aucun patient de l'export : il n'est pas repris." : `${lost} éléments ne désignent aucun patient de l'export : ils ne sont pas repris.` });
}
