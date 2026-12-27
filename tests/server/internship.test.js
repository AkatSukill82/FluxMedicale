import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** L'assistant atteste au nom de son maître de stage, si celui-ci l'y autorise. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, acces_dossiers: 'ouvert', ...(role !== 'user' && { numero_inami: `1000000000${id.length}` }), ...fields });
const anne = person('anne', 'editor', { ...OAK, is_conventionne: true, mes_macros: ['privé'] });
const junior = person('junior', 'editor', { ...OAK, numero_inami: '10000000099' });
const ben = person('ben', 'editor', { ...OAK, numero_inami: '10000000088' });
const boss = person('boss', 'admin', OAK);
const desk = person('desk', 'user', OAK);
const elsewhere = person('elsewhere', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const PEOPLE = [anne, junior, ben, boss, desk, elsewhere];
const patient = { id: 'p', created_by_id: 'anne', created_by: anne.email, cabinet_id: 'oak', birthDate: '1980-02-03', gender: 'female', name: [{ family: 'Test', given: ['Patient'] }], mutuelle: 'Mutualité inventée' };
const invoice = (fields) => ({
  invoice_number: 'F1', patient_id: 'p', patient_name: 'Patient Test', provider_id: anne.email, cabinet_id: 'oak', type: 'EATTEST', payment_method: 'CARD', status: 'NOT_SENT',
  invoice_date: '2026-12-28', total_amount: 2350, amount_paid: 0, amount_due: 2350, ...fields,
});
const start = (t, data) => {
  stopClock(t, '2026-12-28T09:00:00Z');
  const app = setUp({ User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }], Patient: [patient], ...data }, anne);
  const as = async (who, name, body) => { app.signIn(who); return call(name, body); };
  const link = (who, whom, on = true) => as(who, 'cabinet', { action: 'set_trainee', user_id: whom.id, on });
  const account = (id) => app.tables.User.find((u) => u.id === id);
  return { ...app, as, link, account };
};

test('le maître de stage donne son accord lui-même, à un médecin de son cabinet', async (t) => {
  const { as, link, account, database, tables } = start(t);
  assert.equal((await link(desk, junior)).status, 403);
  for (const target of [desk, elsewhere, anne]) assert.equal((await link(anne, target)).status, 404, target.id);
  assert.equal((await link(anne, junior)).status, 200);
  await link(anne, junior);
  assert.equal(tables.Internship.length, 1, 'deux touches, un lien');
  assert.deepEqual([account('junior').maitre_stage_id, account('junior').maitre_stage_lien], ['anne', 'oui']);
  assert.equal((await link(ben, junior)).status, 409, 'un seul maître de stage');
  assert.equal((await link(junior, ben)).status, 409, 'un assistant n’est pas maître de stage');
  assert.equal((await link(boss, anne)).status, 409, 'un maître de stage n’est pas assistant');
  const { people, supervisor } = (await as(anne, 'cabinet', { action: 'trainees' })).data;
  assert.deepEqual([people.filter(({ since }) => since).map(({ id }) => id), supervisor], [['junior'], null]);
  assert.equal((await as(junior, 'cabinet', { action: 'trainees' })).data.supervisor.id, 'anne');
  const billedAs = (await as(junior, 'cabinet', { action: 'supervisor' })).data.supervisor;
  assert.deepEqual([billedAs.full_name, billedAs.numero_inami, billedAs.mes_macros], ['anne', anne.numero_inami, undefined]);
  assert.equal((await as(ben, 'cabinet', { action: 'supervisor' })).data.supervisor, null);
  // Personne ne s'accorde le lien.
  for (const who of PEOPLE) await refused(database.entity('Internship', who).create({ cabinet_id: 'oak', maitre_id: 'anne', assistant_id: who.id, statut: 'active', debut: '2026-12-28T09:00:00Z' }));
  await refused(database.updateSelf(ben, { maitre_stage_id: 'anne', maitre_stage_lien: 'oui' }));
  assert.ok(tables.Notification.some((n) => n.recipient_email === junior.email && /en son nom/.test(n.message)));
});

test('l’assistant atteste au nom de son maître de stage, et de personne d’autre', async (t) => {
  const { link, account, database, tables } = start(t);
  const create = (who, fields) => database.entity('Invoice', account(who.id)).create(invoice(fields));
  await refused(create(junior, { medecin_id: 'anne' }));
  await refused(create(junior, { medecin_id: '' }));
  await link(anne, junior);
  const made = await create(junior, { medecin_id: 'anne' });
  await create(junior, { medecin_id: 'junior', invoice_number: 'F2' });
  await refused(create(junior, { medecin_id: 'ben' }));
  await refused(create(ben, { medecin_id: 'anne' }));
  const readers = [];
  for (const who of PEOPLE) if ((await database.entity('Invoice', account(who.id)).filter({ id: made.id })).length) readers.push(who.id);
  assert.deepEqual(readers, ['anne', 'junior', 'boss']);
  await link(anne, junior, false);
  await refused(create(junior, { medecin_id: 'anne' }));
  assert.equal(tables.Internship[0].statut, 'retiree');
});

test('à l’envoi, le serveur écrit le nom et le numéro INAMI du médecin, et cite l’assistant', async (t) => {
  const { as, link, account, database, tables } = start(t);
  await link(anne, junior);
  // Ce que l'écran prétend ne compte pas.
  const made = await database.entity('Invoice', account('junior')).create(invoice({ medecin_id: 'anne', medecin_nom: 'Autre', medecin_inami: '1', stagiaire_nihii: '1', maitre_stage_nom: 'Autre' }));
  const own = await database.entity('Invoice', account('anne')).create(invoice({ medecin_id: 'anne', invoice_number: 'F2', stagiaire_id: 'ben', stagiaire_nom: 'ben' }));
  const held = (await as(junior, 'secretariat', { action: 'send', invoice_ids: [made.id] })).data;
  assert.deepEqual([held.sent, held.refused.map(({ id }) => id)], [0, [made.id]], 'le certificat est celui du maître de stage');
  await link(anne, junior, false);
  const { data } = await as(anne, 'secretariat', { action: 'send', invoice_ids: [made.id, own.id] });
  assert.equal(data.sent, 2, JSON.stringify(data));
  const sent = (id) => tables.Invoice.find((row) => row.id === id);
  assert.deepEqual(
    ['status', 'medecin_nom', 'medecin_inami', 'stagiaire_nom', 'stagiaire_nihii', 'maitre_stage_nom', 'maitre_stage_nihii'].map((field) => sent(made.id)[field]),
    ['SENT', 'anne', anne.numero_inami, 'junior', junior.numero_inami, 'anne', anne.numero_inami],
  );
  assert.deepEqual([sent(own.id).medecin_nom, sent(own.id).stagiaire_nom, sent(own.id).stagiaire_id], ['anne', '', ''], 'ben n’est pas son assistant');
  assert.deepEqual([tables.InvoiceBatch[0].medecin_nom, tables.InvoiceBatch[0].medecin_inami], ['anne', anne.numero_inami]);
  await refused(database.entity('Invoice', account('anne')).update(made.id, { medecin_inami: '2' }));
});

test('sans numéro INAMI, rien ne part', async (t) => {
  const { as, database, account, tables } = start(t);
  const made = await database.entity('Invoice', anne).create(invoice({ medecin_id: 'anne' }));
  account('anne').numero_inami = '';
  const { data } = await as(anne, 'secretariat', { action: 'send', invoice_ids: [made.id] });
  assert.deepEqual([data.sent, data.refused.length, tables.Invoice[0].status], [0, 1, 'NOT_SENT']);
  assert.match(data.refused[0].reason, /INAMI/);
});

test('un départ ou un changement de rôle termine le stage', async (t) => {
  const { as, link, account, tables } = start(t);
  await link(anne, junior);
  const { status, data } = await as(boss, 'cabinet', { action: 'set_role', user_id: 'junior', role: 'user' });
  assert.equal(status, 200, JSON.stringify(data));
  assert.deepEqual([account('junior').maitre_stage_id, account('junior').maitre_stage_lien, tables.Internship[0].statut], ['', '', 'retiree']);
});

test('le secrétariat cite l’assistant qui a fait la visite', async (t) => {
  const { as, link, tables } = start(t);
  await as(anne, 'secretariat', { action: 'set_mandate', secretary_id: 'desk', on: true });
  const bill = (trainee_id, ref) => as(desk, 'secretariat', { action: 'bill', doctor_id: 'anne', trainee_id, patient_id: 'p', ref, type: 'EATTEST', payment_method: 'CARD', lines: [{ code: '101032', label: 'Consultation', price: 2350 }] });
  assert.equal((await bill('junior', 'a')).status, 409);
  await link(anne, junior);
  assert.deepEqual((await as(desk, 'secretariat', { action: 'doctors' })).data.doctors[0].trainees, [{ id: 'junior', full_name: 'junior', email: junior.email }]);
  assert.equal((await bill('junior', 'b')).status, 200);
  assert.deepEqual([tables.Invoice[0].medecin_id, tables.Invoice[0].medecin_inami, tables.Invoice[0].stagiaire_nom, tables.Invoice[0].encode_par], ['anne', anne.numero_inami, 'junior', 'desk']);
});
