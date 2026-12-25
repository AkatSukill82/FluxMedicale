import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SSIN_SYSTEM } from '../../src/components/patients/patientFields.js';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** Le secrétariat crée et corrige la partie administrative d'un dossier, sans mandat et sans rien voir de médical. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const ELM = { cabinet_id: 'elm', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const boss = person('boss', 'admin', OAK);
const desk = person('desk', 'user', OAK);
const elmDoctor = person('elmDoctor', 'editor', ELM);
const elmDesk = person('elmDesk', 'user', ELM);
const visitor = person('visitor', 'user');
const PEOPLE = [anne, ben, boss, desk, elmDoctor, elmDesk, visitor];
// Numéros inventés, valables pour le calcul.
const [NISS, OTHER_NISS, THIRD_NISS] = ['80050200142', '85073003328', '90010100123'].map((n) => `${n.slice(0, 9)}${String(97 - (Number(n.slice(0, 9)) % 97)).padStart(2, '0')}`);
const ssin = (value) => [{ system: SSIN_SYSTEM, value }];
const MEDICAL = {
  allergies: 'Pénicilline', antecedents_medicaux: 'Secret', medicaments_actuels: 'Secret', notes_importantes: 'Secret', groupe_sanguin: 'O+', care_wishes: 'Secret', bim: true,
  gdpr_consent: { has_consented: true }, therapeutic_link: { active: true }, objections: [{ subject: 'Secret' }],
};
const patient = (author, id, fields) => ({
  id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z',
  name: [{ use: 'maiden', family: 'Leroy', given: ['Anne'] }, { use: 'official', family: 'Dubois', given: ['Anne', 'Marie'] }], birthDate: '1980-05-02', gender: 'female',
  telecom: [{ system: 'phone', value: '0470 00 00 10', use: 'mobile' }, { system: 'phone', value: '02 000 00 10', use: 'work' }, { system: 'phone', value: '081 00 00 99', use: 'old' }],
  address: [{ line: ['Rue des Tilleuls 14'], postalCode: '5000', city: 'Namur', country: 'BE' }, { line: ['Digue 1'], postalCode: '8400', city: 'Oostende', country: 'BE' }],
  identifier: [{ system: 'autre', value: 'X1' }, ...ssin(NISS)], cabinet_id: 'oak', statut: 'Actif', ...MEDICAL, ...fields,
});
const NEW = { family: 'Lambert', given: 'Zoé', birthDate: '2020-01-31', gender: 'female' };
const start = (t, data) => {
  const clock = stopClock(t, '2026-12-28T09:00:00Z');
  const app = setUp({
    User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }],
    Patient: [
      patient(anne, 'p'), patient(ben, 'closed', { cabinet_id: '', partage_medecin_id: 'ben', identifier: ssin(OTHER_NISS) }),
      patient(elmDoctor, 'far', { cabinet_id: 'elm', identifier: ssin(THIRD_NISS) }),
    ],
    ...data,
  }, desk);
  const as = async (who, body) => { app.signIn(who); return call('secretariat', body); };
  const create = (fields, { ref = 'essai-1', who = desk, ...body } = {}) => as(who, { action: 'create_patient', ref, fields: { ...NEW, ...fields }, ...body });
  const update = (fields, { id = 'p', who = desk, ...body } = {}) => as(who, { action: 'update_patient', patient_id: id, fields, ...body });
  return { ...app, clock, as, create, update, find: (id) => app.tables.Patient.find((p) => p.id === id) };
};
const lists = (tables) => JSON.stringify([tables.AuditLog, tables.DataAccessLog]);

test('le secrétariat crée un dossier partagé, sans mandat de facturation', async (t) => {
  const { create, tables, database } = start(t);
  const { status, data } = await create({
    langue: 'nl', mobile: '0470 00 00 11', phone: '081/00.00.12', email: 'zoe@example.be', street: 'Rue Neuve 2', postalCode: '1000', city: 'Bruxelles', mutuelle: 'Mutualité inventée', numero_mutuelle: '123-4',
    niss: '20.01.31-002.29',
  });
  assert.equal(status, 400, 'un numéro national faux est refusé');
  assert.equal(tables.Patient.length, 3);
  assert.match(data.error, /numéro national/);

  const made = await create({
    langue: 'nl', mobile: '0470 00 00 11', phone: '081/00.00.12', email: 'zoe@example.be', street: 'Rue Neuve 2', postalCode: '1000', city: 'Bruxelles', mutuelle: 'Mutualité inventée', numero_mutuelle: '123-4',
  });
  assert.equal(made.status, 200);
  const [zoe] = tables.Patient;
  const { id, created_date: _, updated_date: __, ...content } = zoe;
  assert.deepEqual(content, {
    name: [{ use: 'official', family: 'Lambert', given: ['Zoé'] }], birthDate: '2020-01-31', gender: 'female', langue: 'nl', mutuelle: 'Mutualité inventée', numero_mutuelle: '123-4', statut: 'Actif',
    telecom: [{ system: 'phone', use: 'mobile', value: '0470 00 00 11' }, { use: 'home', system: 'phone', value: '081/00.00.12' }, { use: 'home', system: 'email', value: 'zoe@example.be' }],
    address: [{ line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }], cabinet_id: 'oak', creation_ref: 'essai-1',
  });
  assert.equal(made.data.patient.id, id);
  for (const doctor of [anne, ben, boss]) assert.equal((await database.entity('Patient', doctor).get(id)).id, id, `${doctor.id} l’ouvre`);
  assert.deepEqual(tables.AuditLog.map(({ action, target_id: target, user_email: who, details }) => [action, target, who, JSON.parse(details)]), [
    ['SERVER_PATIENT_BY_SECRETARIAT', id, desk.email, { champs: ['name', 'birthDate', 'gender', 'address', 'telecom', 'langue', 'mutuelle', 'numero_mutuelle'] }],
  ]);
  assert.deepEqual(tables.DataAccessLog.map((l) => [l.action, l.patient_id, l.user_email, l.cabinet_id]), [['CREATE', id, desk.email, 'oak']]);
});

test('une secrétaire partie n’ouvre plus les dossiers qu’elle a créés', async (t) => {
  const { create, tables, database } = start(t);
  const { data } = await create({});
  assert.equal((await database.entity('Patient', desk).get(data.patient.id)).id, data.patient.id);
  assert.deepEqual([tables.Patient[0].created_by, tables.Patient[0].created_by_id], [undefined, undefined], 'elle n’en est pas l’auteur');
  const account = tables.User.find(({ id }) => id === 'desk');
  Object.assign(account, { cabinet_id: '', cabinet_membre: '' });
  assert.deepEqual(await database.entity('Patient', account).list(), []);
  Object.assign(account, ELM);
  assert.deepEqual((await database.entity('Patient', account).list()).map(({ id }) => id), ['far'], 'ni depuis un autre cabinet');
});

test('un champ médical ou réservé glissé dans la demande n’est jamais écrit', async (t) => {
  const { create, update, find, tables } = start(t);
  const before = JSON.stringify(tables.Patient);
  const slipped = [
    ...Object.entries(MEDICAL).map(([name, value]) => ({ [name]: value })), { allergies: '' }, { attending_physician: 'Dr X' }, { trusted_name: 'Luc' }, { cabinet_id: 'elm' }, { partage_medecin_id: 'desk' }, { created_by_id: 'desk' }, { created_by: desk.email }, { statut: 'Décédé' }, { id: 'x' },
    { name: [{ family: 'X' }] }, { identifier: ssin(NISS) }, { telecom: [] }, { address: [{ line: ['X'] }] }, { toString: 'x' }, { 'gdpr_consent.revoked': 'x' },
  ];
  for (const fields of slipped) {
    assert.equal((await create(fields)).status, 400, `créer ${JSON.stringify(fields)}`);
    assert.equal((await update({ city: 'Jambes', ...fields })).status, 400, `corriger ${JSON.stringify(fields)}`);
  }
  assert.equal(JSON.stringify(tables.Patient), before);
  assert.equal((tables.AuditLog || []).length, 0);

  // À côté des cases, ils sont simplement ignorés.
  const { data } = await create({}, { allergies: 'Aucune', cabinet_id: 'elm', statut: 'Décédé', bim: true });
  assert.deepEqual([find(data.patient.id).allergies, find(data.patient.id).bim, find(data.patient.id).cabinet_id, find(data.patient.id).statut], [undefined, undefined, 'oak', 'Actif']);
  await update({ city: 'Jambes' }, { allergies: 'Aucune', cabinet_id: 'elm' });
  assert.deepEqual([find('p').allergies, find('p').cabinet_id, find('p').address[0].city], ['Pénicilline', 'oak', 'Jambes']);
});

test('chaque case est vérifiée : type, longueur, valeurs admises', async (t) => {
  const { create, update, tables } = start(t);
  const before = JSON.stringify(tables.Patient);
  const wrong = [
    { family: '' }, { family: '  ' }, { family: 'x'.repeat(101) }, { family: ['Lambert'] }, { family: { $ne: null } }, { family: 12 }, { family: null }, { given: { a: 1 } }, { given: 'Zoé\nAllergie : pénicilline' },
    { birthDate: '' }, { birthDate: '31/01/2020' }, { birthDate: '2020-02-31' }, { birthDate: '2026-12-29' }, { birthDate: '0020-01-31' }, { gender: 'F' }, { gender: 'constructor' }, { langue: 'de' },
    { niss: '123' }, { niss: `${NISS}0` }, { niss: 'abc' }, { mobile: '0470' }, { mobile: 'x'.repeat(20) }, { phone: '<b>081000012</b>' }, { email: 'zoe@' }, { email: `${'a'.repeat(250)}@example.be` },
    { postalCode: '50', city: 'Namur' }, { country: 'Belgique' }, { street: 'x'.repeat(201) }, { mutuelle: 'x'.repeat(101) }, { numero_mutuelle: 'x'.repeat(51) },
  ];
  for (const fields of wrong) {
    const made = await create(fields);
    assert.equal(made.status, 400, `créer ${JSON.stringify(fields).slice(0, 80)}`);
    assert.ok(made.data.error && !JSON.stringify(made.data).includes('Lambert'), 'la raison, sans donnée personnelle');
    assert.equal((await update(fields)).status, 400, `corriger ${JSON.stringify(fields).slice(0, 80)}`);
  }
  for (const fields of [undefined, null, 'x', [], [NEW]]) assert.equal((await call('secretariat', { action: 'create_patient', ref: 'r', fields })).status, 400, String(fields));
  for (const ref of ['', { $ne: null }, 'a b']) assert.equal((await create({}, { ref })).status, 400, 'sans référence, pas de création');
  assert.equal(JSON.stringify(tables.Patient), before);
  assert.equal((await create({ postalCode: 'L-1234', city: 'Luxembourg', country: 'LU' })).status, 200, 'à l’étranger, le code postal est libre');
});

test('seulement son cabinet, seulement un dossier partagé, et la même réponse que pour un dossier qui n’existe pas', async (t) => {
  const { update, as, tables, database } = start(t, {
    Patient: [patient(anne, 'p'), patient(ben, 'closed', { cabinet_id: '', partage_medecin_id: 'ben' }), patient(elmDoctor, 'far', { cabinet_id: 'elm' }), patient(ben, 'old', { cabinet_id: undefined }), patient(ben, 'own', { cabinet_id: 'ben' })],
  });
  const before = JSON.stringify(tables.Patient);
  const missing = await update({ city: 'Jambes' }, { id: 'inconnu' });
  assert.deepEqual([missing.status, missing.data], [404, { error: 'Dossier introuvable' }]);
  for (const id of ['closed', 'far', 'old', 'own', '', null, { $ne: null }]) assert.deepEqual(await update({ city: 'Jambes' }, { id }), missing, String(JSON.stringify(id)));
  assert.deepEqual(await update({ city: 'Jambes' }, { who: elmDesk }), missing);
  for (const who of [anne, boss, visitor, null]) {
    const { status } = await as(who, { action: 'update_patient', patient_id: 'p', fields: { city: 'Jambes' } });
    assert.ok([401, 403].includes(status), `${who?.id} : ${status}`);
  }
  assert.equal(JSON.stringify(tables.Patient), before);
  // Sans passer par le serveur, les règles refusent toujours.
  await refused(database.entity('Patient', desk).update('p', { mutuelle: 'X' }));
  await refused(database.entity('Patient', desk).create({ name: [{ family: 'X' }], birthDate: '2020-01-01', cabinet_id: 'oak' }));
});

test('un rôle ou un cabinet changé compte aussitôt', async (t) => {
  const { create, update, tables } = start(t);
  const account = tables.User.find(({ id }) => id === 'desk');
  account.role = 'editor';
  for (const attempt of [create({}), update({ city: 'Jambes' })]) assert.equal((await attempt).status, 403, 'un médecin écrit lui-même ses dossiers');
  Object.assign(account, { role: 'user', cabinet_membre: '' });
  for (const attempt of [create({}), update({ city: 'Jambes' })]) assert.equal((await attempt).status, 403, 'retirée du cabinet');
  Object.assign(account, ELM);
  assert.equal((await update({ city: 'Jambes' })).status, 404);
  await create({});
  assert.equal(tables.Patient[0].cabinet_id, 'elm', 'son cabinet du moment');
});

test('corriger ne change que la case demandée, et garde le reste du dossier', async (t) => {
  const { update, find, tables } = start(t);
  const { address, telecom, name, ...before } = structuredClone(find('p'));
  const { status, data } = await update({ family: 'Dupont', mobile: '0471 11 11 11', street: 'Rue Neuve 2', postalCode: '1000', city: 'Bruxelles' });
  assert.equal(status, 200);
  const { address: newAddress, telecom: newTelecom, name: newName, updated_date: _, ...after } = find('p');
  assert.deepEqual(newName, [name[0], { use: 'official', family: 'Dupont', given: ['Anne', 'Marie'] }]);
  assert.deepEqual(newTelecom, [{ ...telecom[0], value: '0471 11 11 11' }, telecom[1], telecom[2]]);
  assert.deepEqual(newAddress, [{ line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }, address[1]]);
  assert.deepEqual(after, before);
  assert.deepEqual(data.patient.name, newName);

  await update({ niss: '' });
  assert.deepEqual(find('p').identifier, [{ system: 'autre', value: 'X1' }]);
  assert.deepEqual(tables.AuditLog.map(({ action, details }) => [action, JSON.parse(details).champs]).reverse(), [
    ['SERVER_PATIENT_CORRECTED_BY_SECRETARIAT', ['name', 'address', 'telecom']], ['SERVER_PATIENT_CORRECTED_BY_SECRETARIAT', ['identifier']],
  ]);
  const count = tables.AuditLog.length;
  await update({ family: 'Dupont' });
  assert.equal(tables.AuditLog.length, count, 'rien n’a changé : rien à noter');
  assert.deepEqual(tables.DataAccessLog.map((l) => [l.action, l.patient_id]), [['UPDATE', 'p'], ['UPDATE', 'p']]);
  for (const text of ['Dupont', 'Dubois', '0471', 'Neuve', NISS]) assert.ok(!lists(tables).includes(text), `« ${text} » n’est pas au journal`);
});

test('aucune réponse ne contient un champ médical', async (t) => {
  const { create, update } = start(t);
  const answers = [await update({ city: 'Jambes' }), await update({ city: 'Jambes' }), await create({ niss: NISS }), await create({}, { ref: 'r2' })];
  for (const { status, data } of answers) {
    assert.equal(status, 200);
    for (const field of [...Object.keys(MEDICAL), 'partage_medecin_id', 'last_contact_at']) assert.equal(field in data.patient, false, field);
    assert.ok(!/Secret|Pénicilline/.test(JSON.stringify(data)));
  }
});

test('un numéro national déjà partagé dans le cabinet rend ce dossier, écrit de n’importe quelle façon', async (t) => {
  for (const written of [NISS, `${NISS.slice(0, 2)}.${NISS.slice(2, 4)}.${NISS.slice(4, 6)}-${NISS.slice(6, 9)}.${NISS.slice(9)}`]) {
    const { create, tables } = start(t, { Patient: [patient(anne, 'p', { identifier: ssin(written) })] });
    const { data } = await create({ niss: NISS });
    assert.deepEqual([data.existing, data.patient.id, tables.Patient.length], [true, 'p', 1]);
    assert.deepEqual(tables.Patient[0].name[1].family, 'Dubois', 'le dossier trouvé ne change pas');
    assert.equal((tables.Notification || []).length, 0);
    t.mock.timers.reset();
  }
});

test('un dossier qu’elle ne voit pas : rien ne le lui dit, et seul son médecin est prévenu', async (t) => {
  const { create, tables, signIn, database } = start(t);
  const plain = await create({ niss: '' }, { ref: 'temoin' });
  const hidden = await create({ niss: OTHER_NISS }, { ref: 'cache' });
  assert.equal(hidden.status, 200);
  assert.deepEqual(Object.keys(hidden.data), Object.keys(plain.data), 'même réponse que sans doublon');
  assert.equal(tables.Patient.length, 5);
  const [note, ...others] = tables.Notification;
  assert.equal(others.length, 0);
  assert.deepEqual([note.recipient_email, note.patient_id, note.link], [ben.email, hidden.data.patient.id, `Patients?patient=${hidden.data.patient.id}`]);
  assert.match(note.message, /Zoé Lambert/);
  assert.equal((await database.entity('Notification', desk).list()).length, 0, 'elle ne lit pas ce message');
  assert.ok(!/closed|OTHER|partage/.test(lists(tables)), 'le journal n’en dit rien non plus');

  // Dossier d'un autre cabinet : personne n'apprend où le patient se soigne, ni ici ni là-bas.
  await create({ niss: THIRD_NISS }, { ref: 'ailleurs' });
  assert.equal(tables.Notification.length, 1);
  await create({ niss: OTHER_NISS }, { ref: 'cache' });
  assert.deepEqual([tables.Notification.length, tables.Patient.length], [1, 6], 'une demande rejouée ne prévient pas deux fois');

  // Le médecin peut alors noter le refus dans le nouveau dossier, qui sort de la vue du secrétariat.
  signIn(ben);
  assert.equal((await call('cabinet', { action: 'share_patient', patient_id: hidden.data.patient.id, shared: false })).data.shared, false);
  assert.equal(tables.Patient.find(({ id }) => id === hidden.data.patient.id).partage_medecin_id, 'ben');
  await assert.rejects(database.entity('Patient', desk).get(hidden.data.patient.id), { status: 404 });
});

test('un médecin parti ne reçoit rien sur un patient de son ancien cabinet', async (t) => {
  const { create, tables } = start(t);
  Object.assign(tables.User.find(({ id }) => id === 'ben'), ELM);
  await create({ niss: OTHER_NISS });
  assert.equal((tables.Notification || []).length, 0);
});

test('corriger un numéro national : jamais celui d’un autre dossier partagé, et le médecin gardien est prévenu', async (t) => {
  const { update, find, tables } = start(t);
  tables.Patient.push(patient(anne, 'q', { identifier: [] }));
  const taken = await update({ niss: NISS }, { id: 'q' });
  assert.deepEqual([taken.status, taken.data], [409, { error: 'Ce numéro national se trouve déjà dans un autre dossier.' }]);
  assert.deepEqual(find('q').identifier, []);
  assert.deepEqual(await update({ niss: OTHER_NISS }, { id: 'q' }).then(({ status, data }) => [status, Object.keys(data)]), [200, ['patient']]);
  assert.deepEqual(tables.Notification.map((n) => n.recipient_email), [ben.email]);
  await update({ niss: THIRD_NISS }, { id: 'q' });
  assert.equal(tables.Notification.length, 1);
});

test('une création rejouée ne fait qu’un dossier, et une correction dans la même fenêtre compte', async (t) => {
  const { create, find, tables, clock } = start(t);
  const { data: { patient: made } } = await create({});
  for (let i = 0; i < 3; i += 1) assert.deepEqual((await create({})).data, { patient: { ...made } });
  assert.equal(tables.Patient.length, 4);
  assert.equal(tables.AuditLog.length, 1);
  await create({ family: 'Lambermont' });
  assert.deepEqual([tables.Patient.length, find(made.id).name[0].family], [4, 'Lambermont']);
  clock.setTime('2026-12-28T10:00:00Z');
  await create({ family: 'Lambert' });
  assert.equal(find(made.id).name[0].family, 'Lambermont', 'une vieille demande ne revient pas sur une fiche corrigée');
  // La référence d'un autre cabinet ne rend rien.
  await create({}, { who: elmDesk });
  assert.deepEqual([tables.Patient.length, tables.Patient[0].cabinet_id], [5, 'elm']);
});

test('deux demandes en même temps : un seul dossier', async (t) => {
  const { create, tables } = start(t);
  const twins = await Promise.all([create({}), create({})]);
  assert.equal(tables.Patient.length, 4);
  assert.equal(twins[0].data.patient.id, twins[1].data.patient.id);
  const niss = `900202003${String(97 - (900202003 % 97)).padStart(2, '0')}`;
  await Promise.all([create({ niss }, { ref: 'poste-1' }), create({ niss }, { ref: 'poste-2' })]);
  assert.equal(tables.Patient.length, 5, 'deux postes, le même numéro national');
});
