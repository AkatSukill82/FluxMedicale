import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHILDREN, ERASED, lastContact, linksOf, purgeTraces } from '../../base44/shared/retention.ts';
import { call, refused, setUp, stopClock } from '../support/server.js';

// Fin de conservation : au moins 30 ans, au plus 50 ans après le dernier contact (loi du 22 avril 2019, art. 35).

const NOW = '2026-12-28T10:00:00.000Z';
const IMPORTED = '2026-10-01T09:00:00.000Z';
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const desk = person('desk', 'user', OAK);
const eva = person('eva', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const solo = person('solo', 'editor');
const owner = person('owner', 'admin');
/** Fiche reprise d'un autre logiciel en 2026. */
const old = (id, fields) => ({ id, created_by: anne.email, created_by_id: 'anne', created_date: IMPORTED, cabinet_id: 'oak', import_ref: `ref-${id}`, ...fields });
const patient = (id, fields) => old(id, { name: [{ family: 'Secret', given: ['Zoé'] }], birthDate: '1930-05-01', ...fields });
const visit = (patient_id, day, fields) => old(`c-${patient_id}-${day}`, { patient_id, date_consultation: `${day}T09:00:00.000Z`, statut: 'Completee', diagnostic: 'texte médical', ...fields });

const PATIENTS = [patient('p30'), patient('p50'), patient('recent'), patient('elm', { cabinet_id: 'elm', created_by: eva.email, created_by_id: 'eva' }), patient('hidden', { cabinet_id: '', partage_medecin_id: 'ben' })];
const VISITS = [visit('p30', '1990-01-10'), visit('p30', '1996-12-28'), visit('p50', '1970-03-02'), visit('recent', '1990-01-01'), visit('recent', '1996-12-29'), visit('elm', '1980-01-01', { cabinet_id: 'elm' }), visit('hidden', '1980-01-01', { cabinet_id: 'ben' })];

function world(t, data = {}, who = anne) {
  const clock = stopClock(t, NOW);
  const s = setUp({ User: [anne, ben, desk, eva, solo, owner], Cabinet: [{ id: 'oak', nom: 'Chêne' }], Patient: PATIENTS, Consultation: VISITS, ...data }, who);
  const as = (user, body) => { s.signIn(user); return call('retention', body); };
  return { ...s, clock, as, list: async (user) => (await as(user, { action: 'list' })).data.records?.map((r) => [r.id, r.state]), erase: (user, id, more) => as(user, { action: 'erase', patient_id: id, confirm: true, ...more }) };
}

test('dernier contact : calculé d’après les fiches réelles, une date douteuse ne raccourcit rien', () => {
  const day = '2026-12-28';
  const visits = (...days) => days.map((d) => ({ entity: 'Consultation', record: { created_date: IMPORTED, import_ref: 'r', date_consultation: d } }));
  const p = { created_date: IMPORTED, import_ref: 'r', birthDate: '1930-05-01' };
  const cases = [
    ['le plus récent', p, visits('1980-01-01', '1992-04-03', '1975-01-01'), '1992-04-03'],
    ['sans fiche : arrivée dans FluxMed', p, [], '2026-10-01'],
    ['date future', p, visits('1980-01-01', '2046-01-01'), '2026-10-01'],
    ['avant la naissance', p, visits('1980-01-01', '1912-01-01'), '2026-10-01'],
    ['illisible', p, visits('1980-01-01', '1980-13-45'), '2026-10-01'],
    ['absente', p, visits('1980-01-01', undefined), '2026-10-01'],
    ['encodé dans FluxMed', p, [...visits('1980-01-01'), { entity: 'Allergy', record: { created_date: '2026-11-02T10:00:00Z' } }], '2026-11-02'],
    ['un antécédent n’est pas une visite', p, [...visits('1980-01-01'), { entity: 'MedicalHistory', record: { created_date: IMPORTED, import_ref: 'r', date_onset: '2020-01-01' } }], '1980-01-01'],
    ['table inconnue de la reprise', p, [...visits('1980-01-01'), { entity: 'Screening', record: { created_date: IMPORTED, import_ref: 'r' } }], '2026-10-01'],
    ['noté sur la fiche', { ...p, last_contact_at: '1999-02-03' }, visits('1980-01-01'), '1999-02-03'],
    ['noté dans le futur', { ...p, last_contact_at: '2060-01-01' }, visits('1980-01-01'), '2026-10-01'],
    ['dossier créé dans FluxMed', { ...p, import_ref: undefined }, visits('1980-01-01'), '2026-10-01'],
  ];
  for (const [label, who, records, expected] of cases) assert.equal(lastContact(who, records, day), expected, label);
});

test('la liste : plus de 30 ans, plus de 50 ans, et seulement pour qui tient le dossier', async (t) => {
  const w = world(t);
  assert.deepEqual(await w.list(anne), [['p30', 'peut'], ['p50', 'doit']]);
  assert.deepEqual(await w.list(ben), [['p30', 'peut'], ['p50', 'doit'], ['hidden', 'peut']], 'celui qu’il garde pour un patient qui refuse le partage');
  assert.deepEqual(await w.list(eva), [['elm', 'peut']]);
  assert.deepEqual([await w.list(solo), await w.list(owner)], [[], []]);
  assert.equal((await w.as(desk, { action: 'list' })).status, 403);
  // Un jour de plus sans contact suffit ; un rendez-vous, une ordonnance ou une facture repousse.
  for (const [entity, record] of [['RendezVous', { date: '2027-02-01' }], ['Prescription', {}], ['Invoice', {}], ['Vaccination', { vaccination_date: '2001-01-01', import_ref: 'x' }]]) {
    w.tables[entity].push({ id: 'n', patient_id: 'p30', created_date: NOW, ...record });
    assert.deepEqual(await w.list(anne), [['p50', 'doit']], entity);
    w.tables[entity].length = 0;
  }
});

test('beaucoup de dossiers : lus page par page, aucun oublié', async (t) => {
  const many = Array.from({ length: 450 }, (_, i) => patient(`m${i}`));
  const w = world(t, { Patient: many, Consultation: many.map(({ id }, i) => visit(id, i % 150 ? '2020-01-01' : '1980-01-01')) });
  const { entitiesFor } = w.database;
  // Chaque page prend plus que le temps permis.
  let time = Date.parse(NOW);
  w.database.entitiesFor = (user, service) => new Proxy({}, { get: (_, name) => {
    const entity = entitiesFor(user, service)[name];
    return name !== 'Patient' ? entity : { ...entity, filter: (...args) => { w.clock.setTime(time += 20_000); return entity.filter(...args); } };
  } });
  const seen = [];
  let calls = 0;
  for (let after = 0; after !== null;) {
    const { data } = await w.as(anne, { action: 'list', after });
    seen.push(...data.records.map((r) => r.id));
    after = data.next;
    assert.ok((calls += 1) < 10);
  }
  assert.deepEqual([seen.sort(), calls], [['m0', 'm150', 'm300'], 3]);
});

test('le serveur refuse avant 30 ans, sans confirmation, ou à qui ne tient pas le dossier', async (t) => {
  const w = world(t);
  const refusal = await w.erase(anne, 'recent');
  assert.equal(refusal.status, 409);
  assert.match(refusal.data.error, /jusqu'au 29\/12\/2026/);
  for (const confirm of [undefined, 'oui', 1, { $ne: null }]) assert.equal((await w.erase(anne, 'p30', { confirm })).status, 400);
  for (const who of [eva, solo, owner]) assert.equal((await w.erase(who, 'p30')).status, 404, who.id);
  assert.equal((await w.erase(desk, 'p30')).status, 403);
  assert.equal((await w.erase(anne, 'hidden')).status, 404, 'gardé par un autre médecin');
  for (const id of [{ $ne: null }, ['p30'], '', null]) assert.equal((await w.erase(anne, id)).status, 404);
  w.tables.User.find((u) => u.id === 'anne').cabinet_membre = '';
  assert.equal((await w.erase(anne, 'p30')).status, 404, 'médecin parti, même auteur de la fiche');
  w.tables.User.find((u) => u.id === 'ben').acces_dossiers = '';
  assert.equal((await w.erase(ben, 'p30')).data.code, 'acces_ferme');
  assert.deepEqual([w.tables.Patient.length, w.tables.Consultation.length, w.tables.PatientErasure.length], [5, 7, 0]);
  for (const who of [anne, owner, ben]) await refused(w.database.entity('Patient', { ...who, ...OAK, role: 'admin' }).delete('p30'));
});

test('une facture récente bloque, une date de facture trafiquée aussi', async (t) => {
  for (const fields of [{ invoice_date: '2020-05-05', import_ref: 'x' }, { invoice_date: '1980-01-01' }]) {
    const w = world(t, { Invoice: [{ id: 'i', patient_id: 'p30', cabinet_id: 'oak', created_date: NOW, ...fields }] });
    assert.equal((await w.erase(anne, 'p30')).status, 409);
    assert.equal(w.tables.Invoice.length, 1);
    t.mock.timers.reset();
  }
});

test('effacer : toutes les fiches du patient, aucune d’un autre, et une ligne sans nom au journal', async (t) => {
  const link = (entity, id, target) => ({ ...old(`${entity}-${id}`, { cabinet_id: 'oak' }), [linksOf(entity)[0]]: target, invoice_date: '1981-01-01', sample_date: '1981-01-01', vaccination_date: '1981-01-01', measured_at: '1981-01-01', document_date: '1981-01-01' });
  const data = {};
  // Seules les tables qu'une reprise remplit : ailleurs, une fiche encodée en 2026 repousserait la date.
  const written = ['Consultation', 'LabResult', 'MedicalHistory', 'PatientDocument', 'Vaccination', 'VitalSigns', 'Notification', 'PatientRightsRequest', 'FollowUpTask', 'PatientReminder', 'PaymentReminder', 'PatientMerge', 'Invoice'];
  for (const entity of written) data[entity] = [link(entity, 'a', 'p30'), link(entity, 'b', 'p50')];
  data.Consultation = [...VISITS];
  data.PatientDocument[0].file_uri = 'prive/scan-1';
  data.LabResult[0].pdf_url = 'https://example.com/labo.pdf';
  data.FamilyLink = [old('f1', { patient_id: 'p50', related_patient_id: 'p30', related_name: 'Zoé Secret' }), old('f2', { patient_id: 'p50', related_patient_id: 'recent' })];
  data.InvoiceLine = [{ id: 'l1', invoice_id: 'Invoice-a' }, { id: 'l2', invoice_id: 'Invoice-b' }];
  data.DataAccessLog = [
    { id: 'd1', patient_id: 'p30', user_email: 'x', action: 'VIEW', timestamp: '2012-01-01T00:00:00.000Z', justification: 'ancien' },
    { id: 'd2', patient_id: 'p30', user_email: 'x', action: 'VIEW', timestamp: '2026-11-01T00:00:00.000Z', justification: 'Zoé Secret' },
    { id: 'd3', patient_id: 'p50', user_email: 'x', action: 'VIEW', timestamp: '2012-01-01T00:00:00.000Z', justification: 'reste' },
  ];
  const w = world(t, data);
  const { data: answer, status } = await w.erase(anne, 'p30');
  assert.deepEqual([status, answer], [200, { done: true, files: 2 }]);

  for (const entity of written) assert.ok(!w.tables[entity].some((r) => r[linksOf(entity)[0]] === 'p30'), entity);
  for (const entity of written) assert.ok(w.tables[entity].some((r) => r[linksOf(entity)[0]] === 'p50'), `${entity} de l’autre patient`);
  assert.deepEqual([w.tables.FamilyLink.map((r) => r.id), w.tables.InvoiceLine.map((r) => r.id)], [['f2'], ['l2']]);
  assert.deepEqual(w.tables.Patient.map((p) => p.id), ['p50', 'recent', 'elm', 'hidden']);
  assert.deepEqual(w.tables.DataAccessLog.map((l) => [l.id, l.justification]), [['d2', ''], ['d3', 'reste']]);
  assert.deepEqual(w.tables.FileToErase.map((f) => f.adresse).sort(), ['https://example.com/labo.pdf', 'prive/scan-1']);
  assert.equal(w.tables.PatientErasure.length, 0);
  const trace = w.tables.AuditLog.find((l) => l.action === 'PATIENT_ERASED');
  assert.deepEqual([trace.user_email, JSON.parse(trace.details).dernier_contact], [anne.email, '1996']);
  assert.doesNotMatch(JSON.stringify(w.tables.AuditLog), /Secret|Zoé|médical/);
});

test('coupé au milieu : l’effacement se voit, et se termine sans recalculer le délai', async (t) => {
  t.mock.method(console, 'error', () => {});
  const labs = Array.from({ length: 230 }, (_, i) => old(`lab${i}`, { patient_id: 'p30', sample_date: '1985-01-01' }));
  const w = world(t, { LabResult: labs });
  const { entitiesFor } = w.database;
  let left = 2;
  w.database.entitiesFor = (user, service) => new Proxy({}, { get: (_, name) => {
    const entity = entitiesFor(user, service)[name];
    return name !== 'LabResult' ? entity : { ...entity, deleteMany: async (query) => { if ((left -= 1) < 0) throw new Error('coupure'); return entity.deleteMany(query); } };
  } });
  assert.equal((await w.erase(anne, 'p30')).status, 500);
  assert.equal(w.tables.LabResult.length, 30);
  w.database.entitiesFor = entitiesFor;
  assert.deepEqual((await w.list(ben))[0], ['p30', 'commence'], 'un collègue le voit aussi');
  assert.deepEqual((await w.erase(ben, 'p30')).data, { done: true, files: 0 });
  assert.deepEqual([w.tables.LabResult.length, w.tables.Consultation.filter((c) => c.patient_id === 'p30').length], [0, 0]);
  assert.equal(JSON.parse(w.tables.AuditLog.find((l) => l.action === 'PATIENT_ERASED').details).fiches, 233);
});

test('le patient revient pendant un effacement coupé : ce qui reste est gardé', async (t) => {
  const w = world(t, { PatientErasure: [{ id: 'er', patient_id: 'p30', medecin_id: 'anne', dernier_contact: '1996-12-28', etape: 3, fiches: 4, fichiers: 0, created_date: '2026-12-20T10:00:00.000Z' }] });
  w.tables.Consultation.push({ id: 'back', patient_id: 'p30', cabinet_id: 'oak', created_date: '2026-12-27T10:00:00.000Z', date_consultation: '2026-12-27T10:00:00.000Z' });
  assert.equal((await w.erase(anne, 'p30')).status, 409);
  assert.equal(w.tables.Consultation.filter((c) => c.patient_id === 'p30').length, 3);
  assert.equal((await w.erase(anne, 'p30')).status, 409, 'et le délai est recalculé');
});

test('un collègue ne vieillit pas un dossier : la marque de reprise ne s’écrit qu’à la création', async (t) => {
  const w = world(t, { VitalSigns: [{ id: 'v', patient_id: 'young', cabinet_id: 'oak', created_by_id: 'ben', created_by: ben.email, created_date: NOW, measured_at: NOW }] });
  w.tables.Patient.push(patient('young', { import_ref: undefined, created_date: NOW }));
  const mine = (entity) => w.database.entity(entity, w.tables.User.find((u) => u.id === 'ben'));
  await refused(mine('VitalSigns').update('v', { import_ref: 'x', measured_at: '1990-01-01T00:00:00.000Z' }));
  await mine('Patient').update('young', { import_ref: 'x', last_contact_at: '1990-01-01' });
  assert.equal((await w.erase(ben, 'young')).status, 409);
  w.tables.VitalSigns.length = 0;
  assert.equal((await w.erase(ben, 'young')).status, 409, 'la fiche du patient seule ne prouve rien');
});

test('un fichier encore utilisé par un autre dossier n’est pas à effacer', async (t) => {
  const file = (id, patient_id, file_uri) => old(id, { patient_id, file_uri, document_date: '1985-01-01' });
  const w = world(t, { PatientDocument: [file('d1', 'p30', 'prive/a'), file('d2', 'p30', 'prive/b'), file('d3', 'recent', 'prive/b')] });
  assert.deepEqual((await w.erase(anne, 'p30')).data, { done: true, files: 1 });
  assert.deepEqual(w.tables.FileToErase.map((f) => f.adresse), ['prive/a']);
  assert.ok(w.tables.Notification.some((n) => n.recipient_email === owner.email && /effacer dans Base44/.test(n.title)), 'l’éditeur est prévenu');
});

test('trop long pour un seul appel : reprend où il en était', async (t) => {
  const labs = Array.from({ length: 250 }, (_, i) => old(`lab${i}`, { patient_id: 'p30', sample_date: '1985-01-01' }));
  const w = world(t, { LabResult: labs });
  const { entitiesFor } = w.database;
  let time = Date.parse(NOW);
  w.database.entitiesFor = (user, service) => new Proxy({}, { get: (_, name) => {
    const entity = entitiesFor(user, service)[name];
    return name !== 'LabResult' ? entity : { ...entity, deleteMany: (query) => { w.clock.setTime(time += 20_000); return entity.deleteMany(query); } };
  } });
  let calls = 0;
  for (let done = false; !done;) {
    ({ done } = (await w.erase(anne, 'p30')).data);
    assert.ok((calls += 1) < 8);
  }
  assert.ok(calls >= 3);
  assert.ok(!w.tables.Patient.some((p) => p.id === 'p30'));
});

test('personne ne commence un effacement en écrivant lui-même la marque', async (t) => {
  const w = world(t);
  for (const who of [anne, { ...anne, role: 'admin' }]) await refused(w.database.entity('PatientErasure', who).create({ patient_id: 'recent', medecin_id: 'anne', dernier_contact: '1970-01-01', etape: 0 }));
  assert.equal((await w.erase(anne, 'recent')).status, 409);
});

test('les médecins sont prévenus au plus une fois par mois', async (t) => {
  const w = world(t, { Consultation: VISITS.filter((v) => v.patient_id !== 'elm').concat(visit('elm', '2020-01-01')) });
  const pass = async (count) => { w.signIn(owner); for (let i = 0; i < count; i += 1) assert.equal((await call('notificationScheduler', {})).status, 200); };
  const warned = () => w.tables.Notification.filter((n) => /fin de conservation/.test(n.title)).map((n) => n.recipient_email).sort();
  await pass(6);
  assert.deepEqual(warned(), [anne.email, ben.email]);
  assert.doesNotMatch(JSON.stringify(w.tables.Notification), /Secret/);
  w.clock.setTime(Date.parse(NOW) + 29 * 86_400_000);
  await pass(6);
  assert.equal(warned().length, 2);
  w.clock.setTime(Date.parse(NOW) + 31 * 86_400_000);
  await pass(6);
  assert.equal(warned().length, 4);
});

test('toute table liée à un patient s’efface avec lui, une nouvelle aussi', () => {
  const { schemas } = setUp().database;
  const linked = Object.values(schemas).filter(({ properties }) => Object.keys(properties).some((field) => /patient_id$/.test(field))).map(({ name }) => name);
  assert.deepEqual(linked.filter((name) => !ERASED.includes(name) && !['DataAccessLog', 'PatientErasure'].includes(name)), [], 'ajoutez-la dans shared/retention.ts');
  assert.deepEqual(ERASED.filter((name) => linksOf(name).some((field) => !schemas[name].properties[field])), []);
  assert.deepEqual(Object.entries(CHILDREN).filter(([, { entity, field }]) => !schemas[entity].properties[field]), []);
  const orphans = Object.values(schemas).filter(({ properties }) => ['invoice_id', 'thread_id', 'session_id'].some((field) => field in properties) && !Object.keys(properties).some((field) => /patient_id$/.test(field))).map(({ name }) => name);
  assert.deepEqual(orphans.filter((name) => !Object.values(CHILDREN).some(({ entity }) => entity === name)), []);
});

test('dix ans après, les traces d’un dossier effacé s’effacent ; celles d’un dossier vivant restent', async (t) => {
  stopClock(t, '2040-06-01T10:00:00Z');
  const log = (id, target, timestamp, action = 'VIEW') => ({ id, target_id: target, patient_id: target, action, timestamp });
  const { tables, database } = setUp({
    AuditLog: [log('a1', 'gone', '2028-01-01T00:00:00Z', 'PATIENT_ERASED'), log('a2', 'gone', '2027-01-01T00:00:00Z'), log('a3', 'here', '2027-01-01T00:00:00Z'), log('a4', 'late', '2035-01-01T00:00:00Z', 'PATIENT_ERASED'), log('a5', 'late', '2034-01-01T00:00:00Z')],
    DataAccessLog: [log('d1', 'gone', '2029-01-01T00:00:00Z'), log('d2', 'here', '2029-01-01T00:00:00Z'), log('d3', 'late', '2033-01-01T00:00:00Z')],
  });
  await purgeTraces(database.entitiesFor(null, true));
  assert.deepEqual([tables.AuditLog, tables.DataAccessLog].map((rows) => rows.map(({ id }) => id)), [['a3', 'a4', 'a5'], ['d2', 'd3']]);
});
