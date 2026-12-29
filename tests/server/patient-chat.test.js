import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

const person = (id, role, fields = {}) => ({ id, email: `${id}@test.be`, full_name: `Dr ${id}`, role, ...fields });
const IN_OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const anne = person('anne', 'editor', IN_OAK);
const ben = person('ben', 'editor', IN_OAK);
const desk = person('desk', 'user', IN_OAK);
const elm = person('elm', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const boss = person('boss', 'admin', IN_OAK);

const NOON = '2026-12-24T11:00:00.000Z';
const BIRTH = '1980-02-03';
const patient = (id, fields) => ({ id, created_by: anne.email, created_by_id: anne.id, created_date: '2026-01-01T00:00:00.000Z', birthDate: BIRTH, cabinet_id: 'oak', ...fields });
const ref = (n) => `essai-reference-${n}`;

/** Base, horloge arrêtée à midi, attentes notées au lieu d'être subies. */
function world(t, { patients = [patient('p')], config = { patient_messages_enabled: true }, ...tables } = {}) {
  const clock = stopClock(t, NOON);
  const waits = [];
  t.mock.method(globalThis, 'setTimeout', (done, ms) => { waits.push(ms); queueMicrotask(done); });
  const base = setUp({ User: [anne, ben, desk, elm, boss], Patient: patients, Cabinet: [{ id: 'oak', nom: 'Cabinet du Chêne' }], CabinetConfig: [{ id: 'cfg', ...config }], ...tables }, anne);
  const as = async (who, body) => { base.signIn(who); return call('patientChat', body); };
  return {
    ...base, clock, waits, as,
    visitor: (body) => as(null, body),
    start: async (who = anne, patient_id = 'p') => {
      const { status, data } = await as(who, { action: 'start', patient_id, agreed: true });
      assert.equal(status, 200, JSON.stringify(data));
      return data.code;
    },
    chat: () => base.tables.PatientChat[0],
    messages: () => base.tables.PatientChatMessage || [],
  };
}
const open = (code, birth_date = BIRTH) => ({ action: 'open', code, birth_date, language: 'nl' });
const send = (code, text, n = 1) => ({ action: 'send', code, birth_date: BIRTH, text, ref: ref(n), language: 'nl' });
const write = (text, n = 1, patient_id = 'p') => ({ action: 'write', patient_id, text, ref: ref(n) });

test('le médecin ouvre, écrit, le patient lit et répond ; seul le médecin est prévenu, une fois', async (t) => {
  const w = world(t);
  const code = await w.start();
  assert.match(code, /^[\w-]{43}$/);
  assert.ok(!JSON.stringify(w.tables).includes(code), 'le lien n’est gardé nulle part');
  assert.deepEqual((await w.as(anne, write('Bonjour <b>vous</b>\u202E'))).data, { success: true });

  const { data: page } = await w.visitor(open(code));
  assert.deepEqual([page.practice, page.doctor, page.messages.map((m) => [m.from, m.name, m.text])], ['Cabinet du Chêne', 'Dr anne', [['medecin', 'Dr anne', 'Bonjour <b>vous</b>']]]);
  assert.doesNotMatch(JSON.stringify(page), /test\.be|patient_id|cabinet_id/, 'ni e-mail ni identifiant');
  assert.equal(w.messages()[0].read_at, NOON, 'lu par le patient');

  for (const n of [1, 2, 2]) assert.equal((await w.visitor(send(code, `Merci ${n}`, n))).status, 200);
  assert.deepEqual(w.messages().filter((m) => m.from === 'patient').map((m) => [m.text, m.cabinet_id]).sort(), [['Merci 1', 'oak'], ['Merci 2', 'oak']], 'un envoi répété ne compte qu’une fois');
  assert.deepEqual([w.chat().unread, w.chat().last_from, w.chat().language], [true, 'patient', 'nl']);
  assert.deepEqual(w.tables.Notification.map((n) => [n.recipient_email, n.link]), [[anne.email, '/Patients?patient=p&tab=messages']]);
  assert.doesNotMatch(JSON.stringify(w.tables.Notification), /Merci/, 'l’avis ne dit rien du message');

  await w.as(ben, { action: 'read', patient_id: 'p' });
  assert.equal(w.chat().unread, false);
});

test('un mauvais lien, une mauvaise date, un lien échu ou fermé : le même refus, aussi lent', async (t) => {
  const w = world(t);
  const code = await w.start();
  const refusal = { status: 403, data: { error: 'Lien ou date de naissance refusés' } };
  const same = async (body) => { const { status, data } = await w.visitor(body); assert.deepEqual({ status, data }, refusal); };
  await same(open('A'.repeat(43)));
  await same(open('court'));
  await same(open(code, '1980-02-04'));
  await same({ ...open(code), birth_date: { $ne: '' } });
  await same({ ...open(code), code: { $ne: '' } });
  assert.equal(w.waits.filter((ms) => ms > 0).length, 5);

  w.clock.setTime(new Date(Date.parse(NOON) + 181 * 86_400_000).toISOString());
  await same(open(code));
  w.clock.setTime(NOON);
  assert.equal((await w.visitor(open(code))).status, 200);
  await w.as(anne, { action: 'close', patient_id: 'p' });
  await same(open(code));
  await same(send(code, 'Encore là ?'));
  assert.equal(w.messages().length, 0);
});

test('cinq dates fausses bloquent le lien, même envoyées ensemble ; un nouveau lien remplace l’ancien', async (t) => {
  const w = world(t);
  const code = await w.start();
  w.signIn(null);
  await Promise.all(Array.from({ length: 12 }, (_, i) => call('patientChat', open(code, `1980-03-${String(i + 1).padStart(2, '0')}`))));
  assert.equal(w.chat().attempts, 5);
  assert.equal((await w.visitor(open(code))).status, 403, 'même avec la bonne date');
  assert.equal((await w.as(anne, write('Bonjour'))).status, 409, 'le médecin apprend que le patient ne lirait pas');
  assert.equal((w.tables.PatientChatMessage || []).length, 0);

  const fresh = await w.start(ben);
  assert.deepEqual([w.tables.PatientChat.length, (await w.visitor(open(fresh))).status, (await w.visitor(open(code))).status], [1, 200, 403]);
});

test('l’accord, la date de naissance et le choix du patient sont exigés', async (t) => {
  const w = world(t, { patients: [
    patient('p'), patient('undated', { birthDate: '' }), patient('limited', { processing_restricted: true }), patient('against', { objections: [{ subject: 'Messages en ligne' }] }),
    patient('dead', { statut: 'Décédé' }), patient('elsewhere', { cabinet_id: 'elm', created_by: elm.email, created_by_id: elm.id }),
  ] });
  assert.equal((await w.as(anne, { action: 'start', patient_id: 'p' })).status, 400);
  for (const [id, status] of [['undated', 409], ['limited', 409], ['against', 409], ['dead', 409], ['elsewhere', 404]]) assert.equal((await w.as(anne, { action: 'start', patient_id: id, agreed: true })).status, status, id);

  const code = await w.start();
  w.tables.Patient[0].objections = [{ subject: 'Messages en ligne' }];
  assert.equal((await w.visitor(open(code))).status, 403, 'l’opposition ferme aussitôt la page');
  assert.equal((await w.as(anne, write('Bonjour'))).status, 409);
});

test('éteint par défaut : ni le patient ni le médecin ne passent', async (t) => {
  const w = world(t, { config: {} });
  assert.equal((await w.as(anne, { action: 'start', patient_id: 'p', agreed: true })).status, 409);
  assert.equal((await w.visitor(open('A'.repeat(43)))).status, 503);
});

test('ni le secrétariat ni un autre cabinet ne lit ou n’écrit', async (t) => {
  const w = world(t);
  const code = await w.start();
  await w.visitor(send(code, 'Privé'));
  for (const who of [desk, elm]) {
    for (const body of [{ action: 'start', agreed: true }, { action: 'write', text: 'x', ref: ref(9) }, { action: 'read' }, { action: 'close' }]) assert.ok([403, 404].includes((await w.as(who, { patient_id: 'p', ...body })).status), who.id);
    for (const entity of ['PatientChat', 'PatientChatMessage']) assert.deepEqual(await w.database.entity(entity, who).list(), [], `${who.id} ${entity}`);
  }
  assert.equal((await w.as(null, write('x'))).status, 401);
  const [read] = await w.database.entity('PatientChatMessage', ben).filter({ patient_id: 'p' });
  assert.deepEqual([read.text, 'ref' in read], ['Privé', false]);
  assert.equal('link_hash' in (await w.database.entity('PatientChat', ben).list())[0], false);
  for (const doctor of [anne, boss]) await refused(w.database.entity('PatientChatMessage', doctor).update(read.id, { text: 'changé' }));
  await refused(w.database.entity('PatientChatMessage', anne).create({ chat_id: 'c', patient_id: 'p', from: 'patient', text: 'faux', sent_at: NOON, cabinet_id: 'oak' }));
  await refused(w.database.entity('PatientChat', boss).update(w.chat().id, { patient_id: 'autre' }));
});

test('le patient est limité : longueur, nombre par jour, texte vide', async (t) => {
  const w = world(t);
  const code = await w.start();
  assert.equal((await w.visitor(send(code, ' \u200b '))).status, 400);
  assert.equal((await w.visitor(send(code, 'a'.repeat(1001)))).status, 400);
  assert.equal((await w.visitor({ ...send(code, 'ok'), ref: { $ne: '' } })).status, 400);
  for (let n = 1; n <= 20; n += 1) assert.equal((await w.visitor(send(code, `m${n}`, n))).status, 200);
  assert.equal((await w.visitor(send(code, 'de trop', 21))).status, 429);
  assert.equal((await w.visitor(send(code, 'm20', 20))).status, 200, 'le même envoi répété reste confirmé');
  w.clock.setTime(new Date(Date.parse(NOON) + 25 * 3_600_000).toISOString());
  assert.equal((await w.visitor(send(code, 'demain', 22))).status, 200);
});

test('le patient voit ses consultations vidéo à venir, avec un vrai lien, et rien d’un autre cabinet', async (t) => {
  const visit = (id, fields) => ({ id, patient_id: 'p', medecin_assigne: anne.email, cabinet_id: 'oak', date: '2026-12-28', heure_debut: '10:00', type_consultation: 'Téléconsultation', statut: 'Planifié', motif: 'Zona', lien_video: 'https://video.example.be/salle', ...fields });
  const w = world(t, { RendezVous: [
    visit('ok'), visit('past', { date: '2026-12-20' }), visit('off', { statut: 'Annulé' }), visit('other', { cabinet_id: 'elm' }), visit('nolink', { lien_video: '' }),
    visit('script', { lien_video: 'javascript:alert(1)' }), visit('login', { lien_video: 'https://a:b@video.example.be' }), visit('office', { type_consultation: 'Consultation' }), visit('someone', { patient_id: 'q' }),
  ] });
  const { data } = await w.visitor(open(await w.start()));
  assert.deepEqual(data.visits, [{ date: '2026-12-28', time: '10:00', link: '' }], 'la salle ne se montre que le jour même');
  w.clock.setTime('2026-12-28T06:00:00.000Z');
  assert.equal((await w.visitor(open(await w.start()))).data.visits[0].link, 'https://video.example.be/salle');
});

test('un médecin parti ne montre plus rien au patient : ni son nom, ni une vidéo de son nouveau cabinet', async (t) => {
  const trap = { id: 'trap', patient_id: 'p', medecin_assigne: ben.email, cabinet_id: 'elm', date: '2026-12-24', heure_debut: '15:00', type_consultation: 'Téléconsultation', statut: 'Planifié', lien_video: 'https://piege.example.be' };
  const w = world(t, { RendezVous: [trap] });
  const code = await w.start(ben);
  assert.deepEqual((await w.visitor(open(code))).data.visits, []);
  Object.assign(w.tables.User.find((u) => u.id === 'ben'), { cabinet_id: 'elm' });
  const { data } = await w.visitor(open(code));
  assert.deepEqual([data.doctor, data.visits], ['', []]);
});

test('vingt dates fausses en tout bloquent le lien, même si le patient ouvre sa page entre-temps', async (t) => {
  const w = world(t);
  const code = await w.start();
  for (let n = 1; n <= 20; n += 1) {
    assert.equal((await w.visitor(open(code, '1980-02-04'))).status, 403);
    if (n % 4 === 0) assert.equal((await w.visitor(open(code))).status, n < 20 ? 200 : 403, `après ${n} erreurs`);
  }
  assert.equal(w.chat().errors, 20);
  assert.equal((await w.visitor(open(await w.start()))).status, 200, 'un nouveau lien repart de zéro');
});

test('deux dossiers réunis : une seule suite de messages, et un nouveau lien éteint les deux anciens', async (t) => {
  const w = world(t, { patients: [patient('p'), patient('q')] });
  const [first, second] = [await w.start(anne, 'p'), await w.start(anne, 'q')];
  await w.as(anne, write('Au second', 1, 'q'));
  for (const entity of ['PatientChat', 'PatientChatMessage']) for (const row of w.tables[entity]) row.patient_id = 'p';
  await w.as(anne, write('Aux deux', 2));
  for (const code of [first, second]) assert.deepEqual((await w.visitor(open(code))).data.messages.map((m) => m.text).sort(), ['Au second', 'Aux deux']);
  const fresh = await w.start();
  assert.deepEqual([(await w.visitor(open(first))).status, (await w.visitor(open(second))).status, (await w.visitor(open(fresh))).status], [403, 403, 200]);
});

test('une conversation fabriquée par l’administrateur d’un autre cabinet ne s’ouvre pas', async (t) => {
  const w = world(t);
  const code = await w.start();
  const real = w.chat();
  const forged = { ...real, id: 'forged', cabinet_id: 'elm', attempts: 0, errors: 0, link_hash: real.link_hash };
  real.link_hash = 'autre';
  w.tables.PatientChat.push(forged);
  assert.equal((await w.visitor(open(code))).status, 403);
  Object.assign(forged, { cabinet_id: 'oak', attempts: -1000 });
  assert.equal((await w.visitor(open(code))).status, 403, 'un compteur faussé ne donne pas d’essais');
  w.tables.PatientChatMessage = [{ id: 'x', chat_id: 'forged', patient_id: 'p', cabinet_id: 'elm', from: 'medecin', author_name: 'Dr faux', text: 'Cliquez ici', sent_at: NOON }];
  Object.assign(forged, { attempts: 0 });
  assert.deepEqual((await w.visitor(open(code))).data.messages, [], 'ni ses messages');
});

test('l’accord garde sa date et son auteur ; après une fermeture, il est redemandé', async (t) => {
  const w = world(t);
  await w.start();
  w.clock.setTime('2026-12-25T11:00:00.000Z');
  await w.start(ben);
  assert.deepEqual([w.chat().accord_le, w.chat().accord_par, w.chat().medecin_email], [NOON, anne.email, ben.email]);
  await w.as(ben, { action: 'close', patient_id: 'p' });
  await w.start(ben);
  assert.deepEqual([w.chat().accord_le, w.chat().accord_par], ['2026-12-25T11:00:00.000Z', ben.email]);
});

test('le médecin parti, celui qui garde le dossier est prévenu à sa place, et le patient qui refuse le partage garde sa conversation avec son médecin', async (t) => {
  const w = world(t, { patients: [patient('p'), patient('hidden', { cabinet_id: '' })] });
  const code = await w.start(ben);
  Object.assign(w.tables.User.find((u) => u.id === 'ben'), { cabinet_id: '', cabinet_membre: '' });
  await w.visitor(send(code, 'Bonjour'));
  assert.deepEqual(w.tables.Notification.map((n) => n.recipient_email), [anne.email]);
  await w.start(anne, 'hidden');
  assert.equal(w.tables.PatientChat.find((c) => c.patient_id === 'hidden').cabinet_id, 'anne');
  assert.equal((await w.as(ben, { action: 'start', patient_id: 'hidden', agreed: true })).status, 404);
});

test('un compte sans nom ne montre pas son adresse e-mail au patient', async (t) => {
  const w = world(t);
  const code = await w.start();
  await w.as(anne, write('Bonjour'));
  w.tables.Cabinet.length = 0;
  Object.assign(w.tables.User.find(({ id }) => id === 'anne'), { full_name: anne.email });
  w.tables.PatientChatMessage[0].author_name = anne.email;
  const { status, data } = await w.visitor(open(code));
  assert.deepEqual([status, data.practice, data.doctor, data.messages[0].name], [200, '', '', '']);
  assert.doesNotMatch(JSON.stringify(data), /@/);
});
