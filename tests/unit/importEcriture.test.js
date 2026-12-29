import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toKmehr } from '../../src/components/dossier/smf.js';
import { buildPlan, classify, indexPatients, summarize } from '../../src/components/import/matching.js';
import { completion, mergeResults, remainingPlan, runImport } from '../../src/components/import/importRun.js';
import { newReport, parseImport, readPatients } from '../../src/components/import/parse/index.js';
import { openSources } from '../../src/components/import/parse/source.js';
import { SSIN_SYSTEM } from '../../src/components/import/parse/values.js';
import { TODAY, file, fixture, item, life, message, nissOf, patientFolder, text, transaction } from './importFixtures.js';

const user = { email: 'medecin@exemple.invalid' };
const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

/** Faux serveur en mémoire. `trouble(entité, action, données)` peut lever une erreur avant ou après l'écriture. */
function server({ trouble = () => {} } = {}) {
  const tables = {};
  const table = (name) => { tables[name] ??= []; return tables[name]; };
  const stats = { now: 0, peak: 0, writes: 0, audits: [], uploads: 0 };
  let next = 0;
  const call = async (name, action, data, run) => {
    stats.now += 1;
    stats.peak = Math.max(stats.peak, stats.now);
    await new Promise((resolve) => { setImmediate(resolve); });
    try {
      const after = trouble(name, action, data);
      const result = run();
      if (after instanceof Error) throw after; // écrit, mais la réponse se perd
      return result;
    } finally { stats.now -= 1; }
  };
  const save = (name, record) => {
    stats.writes += 1;
    next += 1;
    const saved = { ...structuredClone(record), id: `${name}-${next}` };
    table(name).push(saved);
    return saved;
  };
  const matches = (record, query) => Object.entries(query).every(([key, value]) => (value?.$in ? value.$in.includes(record[key]) : record[key] === value));
  const entities = new Proxy({}, {
    get: (_, name) => ({
      create: (data) => call(name, 'create', data, () => save(name, data)),
      bulkCreate: (list) => call(name, 'bulkCreate', list, () => list.map((data) => save(name, data))),
      update: (id, data) => call(name, 'update', data, () => { stats.writes += 1; return Object.assign(table(name).find((r) => r.id === id), structuredClone(data)); }),
      get: (id) => call(name, 'get', id, () => structuredClone(table(name).find((r) => r.id === id))),
      filter: (query) => call(name, 'filter', query, () => structuredClone(table(name).filter((r) => matches(r, query)))),
    }),
  });
  const upload = (content) => call('File', 'upload', content, () => { stats.uploads += 1; return `prive/${stats.uploads}`; });
  return { tables, table, stats, api: { entities, upload, audit: async (entries) => { stats.audits.push(...entries); } } };
}

const noWait = () => Promise.resolve();

/** Lit, propose un plan et écrit, comme l'écran. `births` : dates de naissance ajoutées par le médecin. */
async function importInto(fake, files, { births = {}, choices, known: completeKnown, ...options } = {}) {
  const sources = await openSources(files);
  const entries = [];
  for await (const patient of readPatients(sources, newReport(), { today: TODAY })) entries.push(summarize(patient));
  entries.forEach((entry) => { entry.birthDate ??= births[entry.family]; });
  const rows = classify(entries, indexPatients(fake.table('Patient')));
  const plan = buildPlan(rows, { choices, completeKnown });
  const result = await runImport({ sources, plan, api: fake.api, user, sessionId: 'S1', today: TODAY, wait: noWait, ...options });
  return { rows, plan, result, sources };
}

const content = (fake) => Object.fromEntries(Object.entries(fake.tables).map(([name, list]) => [name, list.length]));
const NISS = nissOf('010203', 995);
const small = (n, more = '') => patientFolder({ niss: nissOf('010203', n), family: `Nom${n}`, local: String(n) },
  transaction('clinicalsummary', item('problem', `${text('Asthme')}${life('active')}`, 'H1') + item('medication', `${text('Produit X')}${life('active')}`, 'M1') + more)
  + transaction('contactreport', item('transactionreason', text('Contrôle')), { id: 'T1', date: '2023-01-01' }));
const many = (count) => file(message(Array.from({ length: count }, (_, n) => small(n + 1)).join('')));

test('un dossier SMF devient les fiches que lit l\'app', async () => {
  const fake = server();
  const { result } = await importInto(fake, [fixture('fictif-smf.xml')], { births: { "D'Hondt": '1920-05-01' } });
  assert.deepEqual([result.created.length, result.failed, result.fatal], [2, [], null]);

  const [elodie, jorg] = ['Noël-Lefèvre', "D'Hondt"].map((family) => fake.table('Patient').find((p) => p.name[0].family === family));
  assert.deepEqual(elodie.identifier, [{ system: SSIN_SYSTEM, value: '01020399517' }]);
  assert.deepEqual(elodie.name, [{ use: 'official', family: 'Noël-Lefèvre', given: ['Élodie', 'Zoé'] }]);
  assert.deepEqual([elodie.birthDate, elodie.gender, elodie.statut], ['1901-02-03', 'female', 'Actif']);
  assert.deepEqual([jorg.birthDate, jorg.statut, jorg.identifier], ['1920-05-01', 'Décédé', undefined]);
  // Ni consentement ni lien thérapeutique inventés
  for (const patient of [elodie, jorg]) assert.ok(!('gdpr_consent' in patient) && !('therapeutic_link' in patient) && !('cabinet_id' in patient));

  const medications = JSON.parse(elodie.medicaments_actuels);
  assert.deepEqual(Object.keys(medications[0]).sort(), ['archived', 'dosage', 'endDate', 'frequency', 'id', 'interactionCategory', 'isCustom', 'name', 'notes', 'startDate']);

  const allergies = fake.table('MedicalHistory').filter((h) => h.type === 'allergie');
  assert.deepEqual(allergies.map((a) => [a.title, a.is_active, a.patient_id === elodie.id]), [['Pénicilline : œdème', true, true], ['ICPC-2 A92', true, true]]);
  const [consultation] = fake.table('Consultation');
  assert.deepEqual([consultation.medecin_email, consultation.statut], [user.email, 'Completee']);
  assert.equal(fake.table('VitalSigns')[0].consultation_id, consultation.id);
  assert.ok(!('consultation' in fake.table('VitalSigns')[0]));
  assert.ok(fake.table('PatientDocument').every((d) => d.file_uri.startsWith('prive/') && d.file_name && d.document_type));
  assert.ok(Object.values(fake.tables).flat().every((record) => record.import_ref && !record.import_ref.endsWith('~') && !('ref' in record)));
  assert.deepEqual(fake.stats.audits.map((a) => [a.action, a.target_entity]), [['PATIENT_IMPORTED', 'Patient'], ['PATIENT_IMPORTED', 'Patient']]);
});

test('jamais plus de 3 écritures à la fois', async () => {
  const fake = server();
  const { result } = await importInto(fake, [many(30)]);
  assert.equal(result.created.length, 30);
  assert.ok(fake.stats.peak <= 3 && fake.stats.peak > 1, `${fake.stats.peak} à la fois`);
});

test('relancer le même fichier ne crée rien', async () => {
  const fake = server();
  await importInto(fake, [many(5), fixture('officiel-smf.xml'), fixture('fictif-fhir.json')]);
  const before = content(fake);
  const again = await importInto(fake, [many(5), fixture('officiel-smf.xml'), fixture('fictif-fhir.json')]);
  assert.ok(again.rows.every((row) => row.status === 'done'));
  assert.equal(again.plan.size, 0);
  // Même en demandant de compléter les dossiers connus
  const { result } = await importInto(fake, [many(5), fixture('officiel-smf.xml'), fixture('fictif-fhir.json')], { known: true });
  assert.deepEqual([content(fake), result.created.length, result.failed], [before, 0, []]);
});

test('limite de débit (429) : nouvel essai, sans perte ni doublon', async () => {
  let calls = 0;
  const fake = server({ trouble: () => { calls += 1; if (calls % 4 === 0) throw httpError(429); } });
  const { result } = await importInto(fake, [many(12)]);
  assert.deepEqual([result.created.length, result.failed], [12, []]);
  assert.deepEqual(content(fake), { Patient: 12, MedicalHistory: 12, Consultation: 12, PatientDocument: 12 });
});

test('réponse perdue après écriture : rien n\'est créé deux fois', async () => {
  let calls = 0;
  const fake = server({ trouble: (name, action) => { calls += 1; return ['create', 'bulkCreate'].includes(action) && calls % 3 === 0 ? httpError(502) : undefined; } });
  const { result } = await importInto(fake, [many(12)]);
  assert.deepEqual([result.created.length, result.failed], [12, []]);
  assert.deepEqual(content(fake), { Patient: 12, MedicalHistory: 12, Consultation: 12, PatientDocument: 12 });
});

test('coupure en plein dossier : la reprise termine sans doublon', async () => {
  let broken = true;
  const fake = server({ trouble: (name, action) => { if (broken && name === 'Consultation' && action === 'create') throw httpError(400); } });
  const first = await importInto(fake, [many(3)]);
  assert.equal(first.result.failed.length, 3);
  assert.ok(fake.table('Patient').every((p) => p.import_ref.endsWith('~')));
  broken = false;
  const second = await importInto(fake, [many(3)]);
  assert.ok(second.rows.every((row) => row.status === 'resume'));
  assert.deepEqual(content(fake), { Patient: 3, MedicalHistory: 3, Consultation: 3, PatientDocument: 3 });
  assert.ok(fake.table('Patient').every((p) => !p.import_ref.endsWith('~')));
});

test('arrêt demandé, puis suite avec ce qui reste', async () => {
  const fake = server();
  const controller = new AbortController();
  const first = await importInto(fake, [many(20)], { signal: controller.signal, onProgress: ({ done }) => { if (done >= 5) controller.abort(); } });
  assert.equal(first.result.stopped, true);
  const created = fake.table('Patient').length;
  assert.ok(created >= 5 && created < 20, `${created} créés`);
  assert.ok(fake.table('Patient').every((p) => !p.import_ref.endsWith('~')), 'les dossiers commencés sont terminés');

  const rest = remainingPlan(first.plan, first.result);
  assert.equal(rest.size, 20 - created);
  const result = await runImport({ sources: first.sources, plan: rest, api: fake.api, user, today: TODAY, wait: noWait });
  assert.deepEqual([result.created.length, fake.table('Patient').length], [20 - created, 20]);
  const all = mergeResults(first.result, result);
  assert.deepEqual([all.created.length, all.finished.length, all.done, all.total, all.written.history], [20, 20, 20, 20, 20]);
});

test('arrêt entre deux fichiers du même patient, ou création sans réponse : la suite ne crée pas de doublon', async () => {
  const twice = [many(4), file(message(Array.from({ length: 4 }, (_, n) => small(n + 1, item('vaccine', '', 'V1'))).join('')), 'b.xml')];
  const fake = server();
  const controller = new AbortController();
  const first = await importInto(fake, twice, { signal: controller.signal, onProgress: ({ done }) => { if (done >= 4) controller.abort(); } });
  assert.equal(first.result.finished.length < 4, true);
  const again = await runImport({ sources: first.sources, plan: remainingPlan(first.plan, first.result), api: fake.api, user, today: TODAY, wait: noWait });
  assert.deepEqual([fake.table('Patient').length, again.failed, mergeResults(first.result, again).created.length], [4, [], 4]);
  assert.ok(fake.table('Patient').every((p) => !p.import_ref.endsWith('~')));

  // Tout répond 502, même la vérification, alors que le serveur a bien écrit
  let down = true;
  const lost = server({ trouble: (name, action) => { if (!down) return undefined; if (action === 'create') return httpError(502); throw httpError(502); } });
  const one = await importInto(lost, [many(1)]);
  assert.deepEqual([one.result.failed.length, one.result.failed[0].patientId, lost.table('Patient').length], [1, undefined, 1]);
  down = false;
  const next = await runImport({ sources: one.sources, plan: remainingPlan(one.plan, one.result), api: lost.api, user, today: TODAY, wait: noWait });
  assert.deepEqual([next.failed, lost.table('Patient').length], [[], 1]);
});

test('un échec pas encore réessayé reste dans le bilan', () => {
  const result = (more) => ({ total: 2, created: [], completed: [], finished: [], failed: [], started: {}, review: [], ignored: [], written: {}, unchanged: 0, differences: 0, done: 0, ...more });
  const all = mergeResults(result({ failed: [{ ref: 'a' }, { ref: 'b' }] }), result({ finished: ['a'] }));
  assert.deepEqual(all.failed, [{ ref: 'b' }]);
});

test('échecs : expliqués, et réessayés sur le même dossier', async () => {
  let broken = true;
  const fake = server({ trouble: (name, action, data) => { if (broken && name === 'MedicalHistory' && [data].flat().some((h) => h.title === 'Rare')) throw httpError(422); } });
  const files = [file(message(small(1) + small(2, item('problem', `${text('Rare')}${life('inactive')}`, 'H9')) + small(3)))];
  const { plan, result, sources } = await importInto(fake, files);
  assert.deepEqual(result.failed.map((f) => [f.name, f.partial]), [['Nom2 Ann', true]]);
  assert.match(result.failed[0].message, /refusé une donnée/);
  // Le dossier en échec existe déjà : il compte comme créé, pas comme terminé
  assert.deepEqual([result.created.length, result.finished.length], [3, 2]);
  broken = false;
  const retry = await runImport({ sources, plan: remainingPlan(plan, result), api: fake.api, user, today: TODAY, wait: noWait });
  assert.deepEqual([retry.failed, retry.total, fake.table('Patient').length], [[], 1, 3]);
  const all = mergeResults(result, retry);
  assert.deepEqual([all.created.length, all.completed.length, all.finished.length, all.failed], [3, 0, 3, []]);
  assert.ok(fake.table('Patient').every((p) => !p.import_ref.endsWith('~')));
});

test('session finie : tout s\'arrête, sans essayer les patients suivants', async () => {
  const fake = server({ trouble: (name, action) => { if (action === 'create' && fake.table('Patient').length >= 2) throw httpError(401); } });
  const { result } = await importInto(fake, [many(50)]);
  assert.match(result.fatal, /session est finie/);
  assert.ok(result.failed.length <= 6);
});

test('un dossier connu n\'est jamais écrasé, seuls les champs vides sont remplis', async () => {
  const fake = server();
  const before = {
    name: [{ use: 'official', family: 'Noel', given: ['Elodie'] }], birthDate: '1901-02-03', gender: 'female', identifier: [{ system: SSIN_SYSTEM, value: '01020399517' }],
    telecom: [{ system: 'phone', value: '0499 00 00 00', use: 'mobile' }], medicaments_actuels: JSON.stringify([{ id: 'med-1', name: 'Encodé à la main', archived: false }]),
    gdpr_consent: { consent_given: false }, statut: 'Actif',
  };
  const saved = await fake.api.entities.Patient.create(before);
  await fake.api.entities.MedicalHistory.create({ patient_id: saved.id, type: 'maladie_chronique', title: 'hypertension arterielle' });
  const { rows, result } = await importInto(fake, [fixture('fictif-smf.xml')], { known: true });
  assert.equal(rows[0].status, 'known');
  assert.deepEqual([result.completed.length, result.created.length], [1, 0]);

  const after = fake.table('Patient').find((p) => p.id === saved.id);
  for (const key of ['name', 'birthDate', 'telecom', 'medicaments_actuels', 'gdpr_consent', 'identifier']) assert.deepEqual(after[key], before[key], key);
  assert.equal(after.address[0].city, 'Liège');
  // L'antécédent déjà encodé n'est pas doublé ; les traitements non repris restent lisibles
  assert.equal(fake.table('MedicalHistory').filter((h) => /hypertension/i.test(h.title)).length, 1);
  const document = fake.table('PatientDocument').find((d) => d.title.includes('différentes de la fiche'));
  assert.match(document.description, /Autre contact : 040000001 ; Traitement en cours : MEDICAMENT FICTIF A 10MG/);
});

test('compléter : un numéro écrit autrement n\'est pas une différence', () => {
  const identity = { given: ['Ann'], family: 'Essai', niss: NISS, gender: 'female', telecom: [{ system: 'phone', value: '+32470000000', use: 'mobile' }], address: [], mutuelle: '', numero_mutuelle: '', attending_physician: '', care_wishes: 'Refus X', allergiesText: 'Latex' };
  const { updates, differences } = completion({ telecom: [{ system: 'phone', value: '0470/00.00.00' }], gender: 'unknown', allergies: 'Aucune' }, { identity, medications: [] });
  assert.deepEqual(differences, ['Allergies : Latex']);
  assert.deepEqual(updates, { care_wishes: 'Refus X', gender: 'female', identifier: [{ system: SSIN_SYSTEM, value: NISS }] });
});

test('rapprochement : même NISS, homonyme, sans NISS, bloqué, répété', async () => {
  const app = (id, family, birthDate, niss) => ({ id, name: [{ use: 'official', family, given: ['Ann'] }], birthDate, identifier: niss ? [{ system: SSIN_SYSTEM, value: niss }] : [] });
  const [a, b, c] = [1, 2, 3].map((n) => nissOf('010203', n));
  const { patients } = await parseImport([file(message([
    patientFolder({ niss: a, family: 'Nouveau' }), patientFolder({ niss: b, family: 'Marié' }), patientFolder({ niss: c, family: 'Homonyme' }),
    patientFolder({ family: 'HÔMONYME', local: '4' }), patientFolder({ family: 'Sans', local: '5' }), patientFolder({ family: 'Flou', local: '6', birth: '<year>1950</year>' }),
    patientFolder({ niss: a, family: 'Nouveau' }), patientFolder({ family: 'Jumeau', local: '8' }), patientFolder({ family: 'Jumeau', local: '9' }),
  ].join('')))], { today: TODAY });
  const index = indexPatients([app('P2', 'Autre nom', '1901-02-03', b), app('P3', 'Homonyme', '1901-02-03', nissOf('010203', 500))]);
  const rows = classify(patients.map(summarize), index);
  assert.deepEqual(rows.map((r) => [r.status, r.matchId, r.choices]), [
    ['new', undefined, undefined],
    ['known', 'P2', undefined],
    ['check', 'P3', ['skip', 'create']], // autre NISS : jamais « c'est le même patient »
    ['check', 'P3', ['skip', 'complete', 'create']],
    ['check', undefined, ['create', 'skip']],
    ['blocked', undefined, undefined],
    ['repeated', undefined, undefined],
    ['check', undefined, ['create', 'skip']],
    ['check', undefined, ['create', 'skip']],
  ]);
});

test('homonyme : rien sans décision du médecin, puis complété ou créé selon son choix', async () => {
  const fake = server();
  const saved = await fake.api.entities.Patient.create({ name: [{ use: 'official', family: 'Essai', given: ['Ann'] }], birthDate: '1901-02-03', gender: 'female' });
  const files = [file(message(patientFolder({ local: '7' }, transaction('clinicalsummary', item('problem', `${text('Asthme')}${life('active')}`)))))];
  const { rows, plan } = await importInto(fake, files);
  assert.deepEqual([rows[0].status, plan.size, fake.table('MedicalHistory').length], ['check', 0, 0]);
  await importInto(fake, files, { choices: { [rows[0].ref]: 'complete' } });
  assert.deepEqual([fake.table('Patient').length, fake.table('MedicalHistory')[0].patient_id], [1, saved.id]);
});

test('le même patient dans deux fichiers donne un seul dossier', async () => {
  const fake = server();
  const other = file(message(patientFolder({ niss: '01020399517', family: 'Noël-Lefèvre', given: 'Élodie' }, transaction('sumehr', item('problem', `${text('Migraine')}${life('active')}`)))), 'autre.xml');
  const { result } = await importInto(fake, [fixture('fictif-smf.xml'), other]);
  assert.deepEqual([result.created.length, result.completed.length, result.total], [1, 0, 1]);
  assert.equal(fake.table('Patient').length, 1);
  assert.ok(fake.table('MedicalHistory').some((h) => h.title === 'Migraine'));
  assert.ok(!fake.table('Patient')[0].import_ref.endsWith('~'));
});

test('pièce jointe refusée : le reste du dossier est repris et le manque est dit', async () => {
  const fake = server({ trouble: (name) => { if (name === 'File') throw httpError(413); } });
  const { result } = await importInto(fake, [fixture('officiel-smf.xml')]);
  assert.equal(result.created.length, 1);
  assert.match(result.failed[0].message, /Résultat de laboratoire.*trop lourd/);
  assert.equal(fake.table('Consultation').length, 3);
  assert.ok(fake.table('Patient')[0].import_ref.endsWith('~'));
});

test('les fiches écrites respectent les schémas de l\'app', async () => {
  const fake = server();
  await importInto(fake, ['fictif-smf.xml', 'officiel-smf.xml', 'officiel-pmf.xml', 'officiel-sumehr.xml', 'fictif-fhir.json'].map((name) => fixture(name)), { births: { "D'Hondt": '1920-05-01' } });
  const check = (value, schema, path) => {
    if (schema.enum) assert.ok(schema.enum.includes(value), `${path} : ${value}`);
    if (schema.type === 'object' && schema.properties) {
      Object.entries(value).forEach(([key, inner]) => { assert.ok(schema.properties[key], `${path}.${key} inconnu`); check(inner, schema.properties[key], `${path}.${key}`); });
      (schema.required || []).forEach((key) => assert.ok(value[key] !== undefined, `${path}.${key} manque`));
    } else if (schema.type === 'array') value.forEach((inner, i) => check(inner, schema.items || {}, `${path}[${i}]`));
    else if (['string', 'number', 'boolean'].includes(schema.type)) assert.equal(typeof value, schema.type, path);
  };
  assert.ok(Object.keys(fake.tables).length >= 6, Object.keys(fake.tables).join());
  for (const [name, records] of Object.entries(fake.tables)) {
    const schema = JSON.parse(readFileSync(new URL(`../../base44/entities/${name}.jsonc`, import.meta.url), 'utf8'));
    records.forEach(({ id, ...record }) => check(record, schema, `${name} ${id}`));
  }
});

test('une liste CSV crée des dossiers simples, allergies en texte', async () => {
  const fake = server();
  await importInto(fake, [file(`Nom;Prénom;Date de naissance;NISS;Allergies\nDupont;Ann;03/02/1901;${NISS};Pénicilline`, 'liste.csv')]);
  assert.equal(fake.table('Patient')[0].allergies, 'Pénicilline');
  assert.equal(fake.table('Patient')[0].birthDate, '1901-02-03');
});

test('un labo reçu est toujours à lire, même si le fichier dit qu’il est lu', async () => {
  const report = { id: 'l1', laboratory_name: 'Labo', order_number: 'A1', sample_date: '2023-01-01T07:00:00.000Z', result_date: '2023-01-02T07:00:00.000Z', read_at: '2023-01-03T07:00:00.000Z', status: 'validated', results: [{ name: 'TSH', value: '2', unit: 'mU/L' }] };
  const patient = { id: 'p', name: [{ family: 'Exemple', given: ['Ana'] }], birthDate: '1970-01-01', gender: 'female' };
  const xml = toKmehr({ patient, records: { LabResult: [report] }, medications: [], doctor: { full_name: 'Médecin Essai' }, now: new Date(2023, 1, 1) });
  const read = async (options) => { const fake = server(); await importInto(fake, [new File([xml], 'labo.xml')], options); return fake.table('LabResult').map((lab) => lab.read_at); };
  assert.deepEqual(await read(), [report.read_at], 'reprise d’un dossier');
  assert.deepEqual(await read({ origin: { source: 'fichier' } }), [undefined], 'résultat reçu');
});
