import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

const person = (id, role, fields = {}) => ({ id, email: `${id}@test.be`, full_name: `Dr ${id}`, role, ...fields });
const IN_OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const anne = person('anne', 'editor', IN_OAK);
const ben = person('ben', 'editor', IN_OAK);
const desk = person('desk', 'user', IN_OAK);
const elm = person('elm', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const deskElm = person('deskElm', 'user', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const admin = person('admin', 'admin');
const PEOPLE = [anne, ben, desk, elm, deskElm, admin];

const by = (author, id, fields) => ({
  id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z',
  name: [{ family: 'Test', given: ['Patient'] }], birthDate: '1980-02-03', gender: 'female', ...fields,
});
const patients = [
  by(anne, 'shared', { cabinet_id: 'oak' }),
  by(anne, 'hidden', { cabinet_id: '' }),
  by(anne, 'undated', { cabinet_id: 'oak', birthDate: '' }),
  by(elm, 'elsewhere', { cabinet_id: 'elm' }),
];

const NOON = '2026-12-24T11:00:00.000Z';
const at = (hours) => new Date(Date.parse(NOON) + hours * 3_600_000).toISOString();
const BIRTH = '1980-02-03';
const REF = 'essai-1234567890-abcdef';
const ANSWERS = { motif: 'Mal au dos', allergies: 'Latex' };

/** Base, horloge arrêtée à midi, attentes notées au lieu d'être subies. */
function world(t, user = desk) {
  const clock = stopClock(t, NOON);
  const waits = [];
  t.mock.method(globalThis, 'setTimeout', (done, ms) => { waits.push(ms); queueMicrotask(done); });
  const base = setUp({ User: PEOPLE, Patient: patients, Cabinet: [{ id: 'oak', nom: 'Cabinet du Chêne' }] }, user);
  const as = async (who, body) => {
    base.signIn(who);
    return call('questionnaire', body);
  };
  return {
    ...base, clock, waits, as,
    visitor: (body) => as(null, body),
    prepare: async (fields = {}, who = desk) => {
      const { status, data } = await as(who, { action: 'create', patient_id: 'shared', kind: 'avant_visite', ...fields });
      assert.equal(status, 200, JSON.stringify(data));
      return data;
    },
    records: () => base.tables.VisitQuestionnaire,
  };
}
const open = (code, birth_date = BIRTH) => ({ action: 'open', code, birth_date });
const submit = (code, fields = {}) => ({ action: 'submit', code, birth_date: BIRTH, ref: REF, language: 'nl', answers: ANSWERS, ...fields });
const REFUSAL = { status: 403, data: { error: 'Code ou date de naissance refusés' } };

test('le secrétariat prépare un code, le patient répond, le médecin lit', async (t) => {
  const w = world(t);
  const { id, code, expires_at } = await w.prepare();
  assert.match(code, /^\d{8}$/);
  assert.equal(expires_at, at(2));

  const opened = await w.visitor(open(code));
  assert.deepEqual(opened, { status: 200, data: { kind: 'avant_visite', practice: 'Cabinet du Chêne' } }, 'rien du patient');

  w.clock.setTime(at(0.5));
  assert.deepEqual(await w.visitor(submit(code)), { status: 200, data: { success: true } });
  const [record] = w.records();
  assert.deepEqual(record.answers, [{ id: 'motif', value: 'Mal au dos' }, { id: 'allergies', value: 'Latex' }]);
  assert.deepEqual([record.status, record.language, record.submitted_at], ['rempli', 'nl', at(0.5)]);

  for (const doctor of [anne, ben]) {
    const [read] = await w.database.entity('VisitQuestionnaire', doctor).filter({ patient_id: 'shared', status: 'rempli' });
    assert.equal(read.answers[0].value, 'Mal au dos', doctor.id);
  }
  for (const outsider of [desk, elm, deskElm]) {
    assert.deepEqual(await w.database.entity('VisitQuestionnaire', outsider).list(), [], outsider.id);
  }
  const { data } = await w.as(desk, { action: 'status', patient_ids: ['shared'] });
  assert.deepEqual(data.questionnaires, [{ id, patient_id: 'shared', status: 'rempli', expires_at, submitted_at: at(0.5), blocked: false }]);
  assert.ok(!JSON.stringify(data).includes('dos'));
});

test('le code n’est écrit nulle part, et son empreinte ne se lit pas', async (t) => {
  const w = world(t);
  const { code } = await w.prepare();
  assert.ok(!JSON.stringify(w.tables).includes(code));
  assert.match(w.records()[0].code_hash, /^[0-9a-f]{64}$/);
  for (const reader of [admin, anne]) {
    const [read] = await w.database.entity('VisitQuestionnaire', reader).list();
    assert.deepEqual([read.code_hash, read.submission_ref], [undefined, undefined], reader.id);
  }
});

test('code faux, date fausse, expiré, déjà utilisé ou annulé : exactement le même refus', async (t) => {
  const w = world(t);
  const { code } = await w.prepare();
  const other = String((Number(code) + 1) % 100_000_000).padStart(8, '0');
  const tries = [
    open(other), open(code, '1980-02-04'), open(''), open(code, ''), open(Number(code)), open({ $ne: '' }), open(code, { $ne: '' }),
    submit(other), submit(code, { birth_date: '1980-02-04' }), submit(code, { ref: '' }), submit(code, { ref: { $ne: '' } }),
  ];
  for (const body of tries) assert.deepEqual(await w.visitor(body), REFUSAL, JSON.stringify(body));

  assert.equal((await w.visitor(submit(code))).status, 200);
  assert.deepEqual(await w.visitor(open(code)), REFUSAL, 'déjà utilisé');

  const cancelled = await w.prepare();
  assert.equal((await w.as(desk, { action: 'cancel', id: cancelled.id })).status, 200);
  assert.deepEqual(await w.visitor(open(cancelled.code)), REFUSAL, 'annulé');

  const replaced = await w.prepare();
  const late = await w.prepare({ kind: 'sport' });
  assert.deepEqual(await w.visitor(open(replaced.code)), REFUSAL, 'remplacé par un nouveau code');
  w.clock.setTime(at(2.01));
  assert.deepEqual(await w.visitor(open(late.code)), REFUSAL, 'expiré');
  assert.ok(w.waits.length > 12 && w.waits.every((ms) => ms === 800), `chaque refus attend autant : ${w.waits}`);
});

test('cinq dates fausses bloquent le code, même envoyées ensemble', async (t) => {
  const w = world(t);
  const { code } = await w.prepare();
  for (let i = 1; i <= 4; i += 1) await w.visitor(open(code, `1980-02-1${i}`));
  assert.equal((await w.visitor(open(code))).status, 200, 'la bonne date remet le compte à zéro');

  await Promise.all(Array.from({ length: 28 }, (_, i) => w.visitor(open(code, `1981-02-${String(i + 1).padStart(2, '0')}`))));
  assert.equal(w.records()[0].attempts, 5, 'jamais plus de cinq essais');
  assert.deepEqual(await w.visitor(open(code)), REFUSAL);
  assert.deepEqual(await w.visitor(submit(code)), REFUSAL);
  assert.equal((await w.as(desk, { action: 'status', patient_ids: ['shared'] })).data.questionnaires[0].blocked, true);
});

test('double envoi : enregistré une fois, confirmé deux fois', async (t) => {
  const w = world(t);
  const { code } = await w.prepare();
  const together = await Promise.all([w.visitor(submit(code)), w.visitor(submit(code))]);
  assert.deepEqual(together.map(({ status }) => status), [200, 200]);
  const written = structuredClone(w.records()[0].answers);

  assert.equal((await w.visitor(submit(code, { answers: { motif: 'Autre texte' } }))).status, 200, 'même référence : confirmé');
  assert.deepEqual(await w.visitor(submit(code, { ref: 'autre-1234567890-abcdef' })), REFUSAL);
  assert.equal(w.records().length, 1);
  assert.deepEqual(w.records()[0].answers, written, 'le premier envoi reste');
});

test('seules les réponses attendues, en texte simple et de taille limitée', async (t) => {
  const w = world(t);
  const { code } = await w.prepare();
  const wrong = [
    { motif: 'x', diagnostic: 'x' }, { motif: 'x'.repeat(1001) }, { motif: 'x', depuis: 'x'.repeat(201) }, { motif: ['x'] }, { motif: { $set: 1 } },
    { allergies: 'Latex' }, { motif: '  \u0000 ' }, {}, [], null, 'x', JSON.parse('{"motif":"x","__proto__":"x"}'),
  ];
  for (const answers of wrong) assert.equal((await w.visitor(submit(code, { answers }))).status, 400, JSON.stringify(answers));
  assert.equal((await w.visitor(submit(code, { language: 'de' }))).status, 400);
  assert.equal((await w.visitor(submit(code, { answers: { motif: 'x'.repeat(50_000) } }))).status, 401);
  assert.equal(w.records()[0].status, 'en_attente');

  await w.visitor(submit(code, { answers: { motif: ' Toux\r\nsèche\u202e\u0007\tdepuis <b>hier</b> ' }, cabinet_id: 'elm', patient_id: 'elsewhere' }));
  const [record] = w.records();
  assert.equal(record.answers[0].value, 'Toux\nsèche depuis <b>hier</b>');
  assert.deepEqual([record.patient_id, record.cabinet_id], ['shared', 'oak']);
});

test('un choix proposé, ou rien', async (t) => {
  const w = world(t);
  const { code } = await w.prepare({ kind: 'premiere_visite' });
  assert.equal((await w.visitor(submit(code, { answers: { tabac: 'peut-être' } }))).status, 400);
  assert.equal((await w.visitor(submit(code, { answers: { tabac: 'avant' } }))).status, 200);
});

test('commencé à temps, un questionnaire peut encore être envoyé pendant une heure', async (t) => {
  const w = world(t);
  const { code } = await w.prepare();
  w.clock.setTime(at(1.9));
  assert.equal((await w.visitor(open(code))).status, 200);
  w.clock.setTime(at(2.9));
  assert.equal((await w.visitor(submit(code))).status, 200);
});

test('préparer : seulement pour un dossier qu’on peut ouvrir', async (t) => {
  const w = world(t);
  const create = (who, fields) => w.as(who, { action: 'create', patient_id: 'shared', kind: 'sport', ...fields });
  for (const [who, patient_id] of [[elm, 'shared'], [deskElm, 'shared'], [desk, 'elsewhere'], [desk, 'hidden'], [ben, 'hidden'], [desk, 'absent'], [desk, { $ne: '' }], [desk, undefined]]) {
    assert.equal((await create(who, { patient_id })).status, 404, `${who.id} ${patient_id}`);
  }
  assert.equal((await create(desk, { kind: 'constructor' })).status, 400);
  const undated = await create(desk, { patient_id: 'undated' });
  assert.equal(undated.status, 409);
  assert.match(undated.data.error, /date de naissance/);
  assert.equal(w.records().length, 0);
  assert.equal((await w.as(null, { action: 'create', patient_id: 'shared', kind: 'sport' })).status, 401);

  // Dossier que le patient ne partage pas : les réponses restent au médecin qui le garde.
  const { code } = await w.prepare({ patient_id: 'hidden' }, anne);
  assert.equal((await w.visitor(open(code))).data.practice, 'Dr anne');
  assert.deepEqual([(await w.database.entity('VisitQuestionnaire', anne).list()).length, (await w.database.entity('VisitQuestionnaire', ben).list()).length], [1, 0]);
});

test('annuler et suivre : pas depuis un autre cabinet, ni après la réponse', async (t) => {
  const w = world(t);
  const { id, code } = await w.prepare();
  assert.equal((await w.as(deskElm, { action: 'cancel', id })).status, 404);
  assert.deepEqual((await w.as(deskElm, { action: 'status', patient_ids: ['shared', 'elsewhere'] })).data.questionnaires, []);
  assert.equal((await w.as(null, { action: 'status', patient_ids: ['shared'] })).status, 401);
  await w.visitor(submit(code));
  const refusal = await w.as(desk, { action: 'cancel', id });
  assert.equal(refusal.status, 409);
  assert.equal(w.records()[0].status, 'rempli');
  assert.deepEqual(w.tables.AuditLog.map(({ action, user_email }) => [action, user_email]), [['QUESTIONNAIRE_CREATED', desk.email]]);
});

test('personne n’écrit ni ne corrige une réponse depuis l’application', async (t) => {
  const w = world(t);
  const { id, code } = await w.prepare();
  await w.visitor(submit(code));
  for (const doctor of [anne, admin]) await refused(w.database.entity('VisitQuestionnaire', doctor).update(id, { answers: [] }));
  await refused(w.database.entity('VisitQuestionnaire', anne).create({ patient_id: 'shared', kind: 'sport', status: 'rempli', expires_at: NOON }));
  await refused(w.database.entity('VisitQuestionnaire', anne).delete(id));
});

test('chaque heure, ce qui n’a jamais été rempli est effacé, et les codes utilisés aussi', async (t) => {
  const w = world(t);
  const answered = await w.prepare();
  await w.visitor(submit(answered.code));
  const forgotten = await w.prepare({ kind: 'sport' });
  const started = await w.prepare({ patient_id: 'elsewhere' }, elm);
  await w.visitor(open(started.code));
  const sweep = async () => {
    w.signIn(admin);
    assert.equal((await call('notificationScheduler', {})).status, 200);
    return w.records().map(({ id }) => id);
  };
  assert.equal((await sweep()).length, 3, 'encore valables');
  w.clock.setTime(at(2.1));
  assert.ok(!(await sweep()).includes(forgotten.id));
  assert.ok(w.records().some(({ id }) => id === started.id), 'le patient est encore en train de répondre');
  w.clock.setTime(at(3.1));
  assert.deepEqual(await sweep(), [answered.id]);
  assert.deepEqual([w.records()[0].code_hash, w.records()[0].submission_ref, w.records()[0].answers.length], ['', '', 2]);
});
