import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp } from '../support/server.js';

const person = (id, role, fields = {}) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const admin = person('admin', 'admin');
const anne = person('anne', 'editor');
const ben = person('ben', 'editor', { numero_inami: '1-23456-78-004' });
const desk = person('desk', 'user');

const START = { User: [admin, anne, ben, desk] };
const set = (numero_inami, fields) => call('cabinet', { action: 'set_inami', numero_inami, ...fields });

test('un médecin encode son numéro une seule fois, et l’administrateur le corrige', async () => {
  const { tables, database, signIn } = setUp(START, anne);
  assert.deepEqual(await set('10000100 003'), { status: 200, data: { numero_inami: '1-00001-00-003' } });
  assert.equal(tables.User.find((u) => u.id === 'anne').numero_inami, '1-00001-00-003');
  assert.equal((await set('1-00001-00-003')).status, 200, 'le même numéro ne dérange pas');
  assert.equal((await set('1-00002-00-003')).status, 403);
  await refused(database.entity('User', anne).update('anne', { numero_inami: '1-00002-00-003' }));

  signIn(admin);
  assert.equal((await set('1-00002-00-730', { user_id: 'anne' })).status, 200);
  assert.equal(tables.User.find((u) => u.id === 'anne').numero_inami, '1-00002-00-730');
  const journal = tables.AuditLog.filter((l) => l.action === 'INAMI_NUMBER_SET').sort((a) => (a.user_email === 'anne@test.be' ? -1 : 1));
  assert.deepEqual(journal.map((l) => [l.user_email, l.target_id]), [['anne@test.be', 'anne'], ['admin@test.be', 'anne']]);
  assert.deepEqual(JSON.parse(journal[1].details), { avant: '10000100003', apres: '10000200730' });
});

test('personne n’écrit le numéro d’un autre, ni un numéro déjà pris ou mal écrit', async () => {
  const { tables, signIn } = setUp(START, anne);
  assert.equal((await set('1-00001-00-003', { user_id: 'ben' })).status, 403);
  // Même personne, autre qualification : les huit premiers chiffres suffisent à la reconnaître.
  assert.equal((await set('1-23456-78-730')).status, 409);
  for (const wrong of ['', '1234', '3-23456-78-004', '1-23456-78-0044', null]) assert.equal((await set(wrong)).status, 400, String(wrong));
  signIn(desk);
  assert.equal((await set('1-00001-00-003')).status, 403);
  signIn(null);
  assert.equal((await set('1-00001-00-003')).status, 401);
  assert.equal(tables.User.find((u) => u.id === 'anne').numero_inami, undefined);
});

test('le médecin choisit lui-même sa spécialité', async () => {
  const { tables, database } = setUp(START, anne);
  await database.entity('User', anne).update('anne', { specialite: 'Cardiologie', accredite: true });
  assert.deepEqual((({ specialite, accredite }) => ({ specialite, accredite }))(tables.User.find((u) => u.id === 'anne')), { specialite: 'Cardiologie', accredite: true });
});
