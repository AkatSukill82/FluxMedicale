import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, DOCTOR, setUp, stopClock } from '../support/server.js';

const MINUTE = 60_000;
const list = (version) => ({ date: '2026-12-26', version, products: [['s1']] });

test('liste SAM : donnée seulement si elle est plus récente, gardée une demi-heure, et une panne ne l’efface pas', async (t) => {
  const start = Date.parse('2026-12-26T09:00:00Z');
  const clock = stopClock(t, start);
  t.mock.method(console, 'error', () => {});
  const asked = [];
  let answer = () => { throw new Error('panne'); };
  t.mock.method(globalThis, 'fetch', async (url) => { asked.push(String(url)); return answer(); });
  const { signIn } = setUp({ User: [DOCTOR] });
  const read = async (version) => (await call('samList', { version })).data;

  assert.deepEqual(await read(10), { list: null, isReachable: false });
  answer = () => Response.json(list(12));
  clock.setTime(start + 2 * MINUTE);
  assert.equal((await read(10)).list.version, 12);
  assert.equal((await read(12)).list, null);
  assert.equal(asked.length, 2, 'la même lecture sert à tout le cabinet');
  assert.ok(asked.every((url) => /^https:\/\/raw\.githubusercontent\.com\/[\w/.-]+\/medicaments\.json$/.test(url)), 'rien du cabinet dans l’adresse');

  answer = () => Response.json({ date: 'coupée' });
  clock.setTime(start + 40 * MINUTE);
  assert.equal((await read(10)).list.version, 12);
  assert.equal(asked.length, 3);

  signIn(null);
  assert.equal((await call('samList', { version: 1 })).status, 401);
});

test('Chapitre IV : un seul paragraphe est donné, avec les médecins qu’il cite', async (t) => {
  t.mock.method(console, 'error', () => {});
  const asked = [];
  const file = {
    date: '2026-12-26', version: 12, professions: { '003': 'Généraliste', 580: 'Interniste', 790: 'Rhumatologue' },
    doctors: { 10: ['003', '580'], 20: ['790'] },
    paragraphs: { 6330000: ['Titre', 1, '2026-01-01', 'B', [['Texte', 1, 0, 0, 0, 0, 0, 0, 0, 0, '10']], []], 5480000: ['Autre', 1, '2026-01-01', 0, [], []] },
  };
  t.mock.method(globalThis, 'fetch', async (url) => { asked.push(String(url)); return Response.json(file); });
  setUp({ User: [DOCTOR] });
  const read = async (body) => (await call('samList', { version: 10, ...body })).data.file;
  const found = await read({ paragraph: '6330000', lang: 'nl' });
  assert.deepEqual(Object.keys(found.paragraphs), ['6330000']);
  assert.deepEqual([found.doctors, found.professions], [{ 10: ['003', '580'] }, { '003': 'Généraliste', 580: 'Interniste' }]);
  assert.deepEqual(asked.map((url) => url.split('/').pop()), ['chapitre4.nl.json']);
  assert.equal(await read({ paragraph: '6330000', lang: 'nl', version: 12 }), null, 'déjà à jour');
  assert.equal(await read({ paragraph: 'constructor', lang: 'nl' }), null);
  assert.equal(await read({ paragraph: '../secret', lang: 'nl' }), null);
  assert.equal(asked.length, 1);
});
