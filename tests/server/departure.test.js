import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** Un médecin part avec ses patients : un autre administrateur donne son accord, jamais lui-même. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, acces_dossiers: 'ouvert', ...fields });
const anne = person('anne', 'editor', OAK);
const boss = person('boss', 'admin', OAK);
const second = person('second', 'admin', OAK);
const desk = person('desk', 'user', OAK);
const alone = person('alone', 'editor', { cabinet_id: '', cabinet_membre: '' });
const stranger = person('stranger', 'admin', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const start = (t, User = [anne, boss, desk, alone, stranger]) => {
  stopClock(t, '2026-12-28T09:00:00Z');
  const app = setUp({ User, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }] }, anne);
  const as = async (who, action, body) => { app.signIn(who); return call('cabinet', { action, ...body }); };
  const ask = (who, body) => as(who, 'ask_departure', { informed: true, count: 12, note: 'Fin janvier', ...body });
  return { ...app, as, ask };
};
const mine = async (as, who) => (await as(who, 'departure')).data.mine;

test('la demande : les patients informés, un seul exemplaire, et l’administrateur est prévenu', async (t) => {
  const { ask, as, tables } = start(t);
  assert.equal((await ask(desk)).status, 403);
  assert.equal((await ask(alone)).status, 409);
  assert.equal((await ask(anne, { informed: false })).status, 400);
  assert.equal((await ask(anne)).status, 200);
  await ask(anne);
  assert.equal(tables.DepartureRequest.length, 1, 'deux touches, une demande');
  assert.equal((await mine(as, anne)).state, 'demandee');
  assert.deepEqual(tables.Notification.map((n) => n.recipient_email), [boss.email]);
  assert.deepEqual((await as(boss, 'departure')).data.to_answer.map(({ name, count, note }) => [name, count, note]), [['anne', 12, 'Fin janvier']]);
  for (const who of [anne, desk, stranger]) assert.deepEqual((await as(who, 'departure')).data.to_answer, [], who.id);
});

test('seul un autre administrateur du cabinet répond', async (t) => {
  const { ask, as, tables } = start(t, [anne, boss, second, desk, stranger]);
  await ask(anne);
  const answer = (who, accept) => as(who, 'answer_departure', { request_id: tables.DepartureRequest[0].id, accept });
  for (const who of [anne, desk, stranger]) assert.equal((await answer(who, true)).status, 404, who.id);
  assert.equal((await answer(boss, false)).data.accepted, false);
  assert.equal((await mine(as, anne)).state, 'refusee');
  assert.equal((await answer(second, true)).status, 404, 'déjà répondu');

  await ask(anne);
  const again = tables.DepartureRequest.find(({ statut }) => statut === 'demandee');
  assert.equal((await as(boss, 'answer_departure', { request_id: again.id, accept: true })).data.accepted, true);
  const answered = await mine(as, anne);
  assert.deepEqual([answered.state, answered.answered_by], ['acceptee', 'boss']);
  assert.ok(tables.Notification.some((n) => n.recipient_email === anne.email && /a accepté/.test(n.message)));
  await as(anne, 'cancel_departure');
  assert.equal(await mine(as, anne), null);
});

test('un administrateur ne s’accorde pas son propre départ', async (t) => {
  const { ask, as, tables } = start(t, [boss, anne, stranger]);
  assert.equal((await ask(boss)).status, 409, 'personne d’autre pour répondre');
  tables.User.push(second);
  assert.equal((await ask(boss)).status, 200);
  const [{ id }] = tables.DepartureRequest;
  assert.equal((await as(boss, 'answer_departure', { request_id: id, accept: true })).status, 404);
  assert.equal((await as(second, 'answer_departure', { request_id: id, accept: true })).status, 200);
});

test('la demande ne se lit ni ne s’écrit en direct', async (t) => {
  const { ask, database, tables } = start(t);
  await ask(anne);
  for (const who of [anne, boss, desk, stranger]) {
    await refused(database.entity('DepartureRequest', who).create({ cabinet_id: 'oak', medecin_id: who.id, medecin_email: who.email, statut: 'acceptee', demande_le: '2026-12-28T09:00:00Z' }));
    await refused(database.entity('DepartureRequest', who).update(tables.DepartureRequest[0].id, { statut: 'acceptee' }));
  }
});
