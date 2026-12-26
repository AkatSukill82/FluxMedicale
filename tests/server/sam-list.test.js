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
