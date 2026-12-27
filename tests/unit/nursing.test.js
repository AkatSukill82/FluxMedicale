import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as server from '../../base44/shared/nursing.ts';
import * as client from '../../src/components/nursing/acts.js';

test('les soins proposés sont ceux que le serveur accepte, avec les mêmes exigences', () => {
  assert.deepEqual(Object.fromEntries(client.ACTS.map(({ key, asked, detailed }) => [key, { asked, detailed }])), server.ACTS);
  assert.deepEqual(client.BY_PROCEDURE, server.BY_PROCEDURE);
  assert.deepEqual(client.PLACES.map(([key]) => key), server.PLACES);
});

test('la liste du jour range les soins, l’urgent d’abord', () => {
  const order = (id, prochain_le, more) => ({ id, statut: 'active', prochain_le, ...more });
  const orders = [
    order('demain', '2026-03-11'), order('jour', '2026-03-10'), order('urgent', '2026-03-10', { urgent: true }),
    order('retard', '2026-03-08'), order('loin', '2026-04-10'), order('fini', '2026-03-10', { statut: 'faite' }),
  ];
  const { late, today, next } = client.sortOrders(orders, '2026-03-10', '2026-03-17');
  assert.deepEqual([late, today, next].map((list) => list.map(({ id }) => id)), [['retard'], ['urgent', 'jour'], ['demain']]);
});

test('le médecin confirme ce qu’il a demandé de vive voix, et lit ce qu’on lui signale', () => {
  const oral = { forme: 'orale', statut: 'faite', medecin_id: 'tom' };
  assert.ok(client.awaitsConfirmation(oral, 'tom'));
  assert.ok(!client.awaitsConfirmation(oral, 'claire'));
  assert.ok(!client.awaitsConfirmation({ ...oral, confirme_le: '2026-03-10' }, 'tom'));
  assert.ok(!client.awaitsConfirmation({ ...oral, statut: 'arretee' }, 'tom'));
  const care = { a_voir: true, medecin_id: 'tom' };
  assert.ok(client.awaitsReading(care, 'tom'));
  assert.ok(!client.awaitsReading({ ...care, vu_le: '2026-03-10' }, 'tom'));
  assert.ok(!client.awaitsReading({ ...care, retire_le: '2026-03-10' }, 'tom'));
});
