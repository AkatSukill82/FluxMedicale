import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** Les métiers : inviter, changer, et ce que chacun reçoit. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, acces_dossiers: 'ouvert', ...fields });
const anne = person('anne', 'editor', { ...OAK, numero_inami: '10000104004' });
const boss = person('boss', 'admin', OAK);
const desk = person('desk', 'user', OAK);
const owner = person('owner', 'admin');
const start = (t, more = []) => {
  stopClock(t, '2026-12-28T09:00:00Z');
  const app = setUp({
    User: [anne, boss, desk, owner, ...more], Cabinet: [{ id: 'oak', nom: 'Chêne' }],
    Patient: [{ id: 'p', created_by_id: 'anne', created_by: anne.email, cabinet_id: 'oak', name: [{ family: 'Test', given: ['Patient'] }] }],
  }, owner);
  const as = async (who, body) => { app.signIn(who); return call('cabinet', body); };
  const find = (id) => app.tables.User.find((user) => user.id === id);
  return { ...app, as, find };
};

test('invitée avec un métier, la personne le reçoit à son arrivée', async (t) => {
  const { as, find, tables } = start(t);
  for (const who of [anne, desk]) assert.equal((await as(who, { action: 'invite_post', email: 'x@test.be', role: 'infirmier' })).status, 403);
  for (const role of ['editor', 'admin', 'chef', '']) assert.equal((await as(owner, { action: 'invite_post', email: 'x@test.be', role })).status, 400, role);
  assert.equal((await as(owner, { action: 'invite_post', email: 'Nora@test.be', role: 'secretaire' })).status, 200);
  assert.equal((await as(owner, { action: 'invite_post', email: 'nora@test.be', role: 'infirmier' })).status, 200);
  assert.deepEqual(tables.StaffInvite.map(({ email, poste }) => [email, poste]), [['nora@test.be', 'infirmier']], 'le dernier choix compte');
  tables.User.push(person('nora', 'user'));
  await as(owner, { action: 'invite_post' });
  assert.equal(find('nora').fonction, 'infirmier');
  assert.equal(tables.StaffInvite.length, 0);
});

test('une invitation ne change jamais un compte déjà installé', async (t) => {
  const { as, find } = start(t);
  await as(owner, { action: 'invite_post', email: desk.email, role: 'infirmier' });
  await as(owner, { action: 'invite_post', email: anne.email, role: 'infirmier' });
  assert.equal(find('desk').fonction || '', '');
  assert.deepEqual([find('anne').role, find('anne').fonction || ''], ['editor', '']);
});

test('devenir infirmière ouvre des dossiers : un médecin du cabinet accepte d’abord', async (t) => {
  const { as, find, tables, database } = start(t);
  const asked = await as(owner, { action: 'set_role', user_id: 'desk', role: 'infirmier' });
  assert.deepEqual(asked.data, { role: 'user', waiting: true });
  assert.equal(find('desk').fonction || '', '');
  await refused(database.entity('User', desk).update('desk', { fonction: 'infirmier' }));
  const [entry] = tables.CabinetEntry;
  assert.equal(entry.role, 'infirmier');
  assert.equal((await as(anne, { action: 'answer_entry', entry_id: entry.id, accept: true })).status, 200);
  assert.deepEqual([find('desk').role, find('desk').fonction], ['user', 'infirmier']);

  const less = await as(owner, { action: 'set_role', user_id: 'desk', role: 'secretaire' });
  assert.deepEqual([less.status, less.data.poste, find('desk').fonction], [200, 'secretaire', 'secretaire'], 'moins de droits : tout de suite');
  const { members } = (await as(anne, { action: 'members' })).data;
  assert.equal(members.find(({ id }) => id === 'desk').fonction, 'secretaire');
});

test('changer de métier met fin aux autorisations de facturer', async (t) => {
  const { as, find, signIn } = start(t);
  signIn(anne);
  assert.equal((await call('secretariat', { action: 'set_mandate', secretary_id: 'desk', on: true })).status, 200);
  assert.deepEqual(find('desk').facture_pour, ['anne']);
  await as(owner, { action: 'set_role', user_id: 'desk', role: 'secretaire' });
  assert.deepEqual(find('desk').facture_pour || [], []);
  signIn(desk);
  assert.equal((await call('secretariat', { action: 'invoices' })).status, 403);
});
