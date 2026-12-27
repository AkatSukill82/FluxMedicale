import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as server from '../../base44/shared/staff.ts';
import * as client from '../../src/lib/staff.js';

test('les métiers sont les mêmes côté serveur et côté navigateur', () => {
  assert.deepEqual(client.POSTS, Object.fromEntries(Object.entries(server.POSTS).map(([post, { role, fonction }]) => [post, { role, fonction }])));
  const people = [{ role: 'admin' }, { role: 'editor', fonction: 'infirmier' }, { role: 'user' }, { role: 'user', fonction: 'inconnu' }, ...['infirmier', 'secretaire', 'secretaire_medicale'].map((fonction) => ({ role: 'user', fonction }))];
  for (const person of people) {
    assert.equal(client.postOf(person), server.postOf(person));
    assert.equal(client.isNurse(person), server.isNurse(person));
  }
});

test('un compte ouvert avant les métiers reste une secrétaire médicale', () => {
  assert.equal(client.postOf({ role: 'user' }), 'secretaire_medicale');
  assert.ok(client.mayBill({ role: 'user' }));
  assert.ok(!client.mayBill({ role: 'user', fonction: 'secretaire' }));
  assert.ok(!client.mayBill({ role: 'user', fonction: 'infirmier' }));
});

test('médecins et infirmières ont un agenda, pas le secrétariat', () => {
  assert.deepEqual([{ role: 'editor' }, { role: 'user', fonction: 'infirmier' }, { role: 'user', fonction: 'secretaire' }, { role: 'user' }].map(client.hasAgenda), [true, true, false, false]);
});
