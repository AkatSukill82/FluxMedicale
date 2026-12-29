import assert from 'node:assert/strict';
import { test } from 'node:test';
import { steadyReads } from '../../src/lib/steadyReads.js';

const busy = (status = 429, headers) => Object.assign(new Error('refus'), { status, originalError: { response: { headers } } });
const settle = () => new Promise((done) => { setImmediate(done); });

/** Un client dont chaque lecture attend qu'on lui réponde. */
function setUp(answer) {
  const asked = [];
  const waits = [];
  const handler = (name) => Object.fromEntries(['list', 'filter', 'get', 'update'].map((method) => [method, (...args) => {
    asked.push([name, method, ...args]);
    return answer(asked.length, name, method);
  }]));
  const client = steadyReads(
    { entities: new Proxy({}, { get: (_, name) => handler(name) }), functions: { invoke: async () => 'fait' } },
    { wait: async (ms) => { waits.push(ms); } },
  );
  return { asked, waits, client };
}

test('deux écrans qui lisent la même liste ne font qu’une demande, et chacun a la sienne', async () => {
  const { asked, client: { entities } } = setUp(async () => [{ id: 2 }, { id: 1 }]);
  const [one, other] = await Promise.all([entities.LabResult.filter({ patient_id: 'a' }, '-date', 5000), entities.LabResult.filter({ patient_id: 'a' }, '-date', 5000)]);
  assert.equal(asked.length, 1);
  one.reverse();
  assert.deepEqual(other.map(({ id }) => id), [2, 1]);
  await Promise.all([entities.LabResult.filter({ patient_id: 'b' }), entities.LabResult.filter({ patient_id: 'a' }, '-date', 5000)]);
  assert.equal(asked.length, 3, 'un autre patient, ou une lecture plus tard, repart au serveur');
});

test('une lecture commencée avant un enregistrement ne sert pas après', async () => {
  const answers = [];
  const { asked, client: { entities } } = setUp((_, __, method) => (method === 'update' ? Promise.resolve() : new Promise((done) => { answers.push(done); })));
  const before = entities.Allergy.filter({ patient_id: 'a' });
  await settle();
  await entities.Allergy.update('x', { allergen: 'Pénicilline' });
  const after = entities.Allergy.filter({ patient_id: 'a' });
  await settle();
  assert.equal(asked.filter(([, method]) => method === 'filter').length, 2);
  answers[0](['avant']);
  answers[1](['après']);
  assert.deepEqual([await before, await after], [['avant'], ['après']]);
});

test('les lectures partent dix à la fois', async () => {
  let running = 0;
  let most = 0;
  const { client: { entities } } = setUp(async () => {
    running += 1;
    most = Math.max(most, running);
    await settle();
    running -= 1;
    return [];
  });
  await Promise.all(Array.from({ length: 45 }, (_, i) => entities.Document.filter({ patient_id: i })));
  assert.equal(most, 10);
});

test('un serveur débordé est relu après une pause, que le serveur peut allonger', async () => {
  const { asked, waits, client: { entities } } = setUp(async (count) => {
    if (count === 1) throw busy();
    if (count === 2) throw busy(503, { 'retry-after': '6' });
    return ['lu'];
  });
  assert.deepEqual(await entities.Prescription.filter({ patient_id: 'a' }), ['lu']);
  assert.equal(asked.length, 3);
  assert.deepEqual(waits, [1000, 6000]);
});

test('un vrai refus reste un refus, et un serveur toujours débordé finit par se dire', async () => {
  const refused = setUp(async () => { throw busy(403); });
  await assert.rejects(refused.client.entities.Invoice.list(), { status: 403 });
  assert.equal(refused.asked.length, 1);
  const flooded = setUp(async () => { throw busy(); });
  await assert.rejects(flooded.client.entities.Invoice.list(), { status: 429 });
  assert.equal(flooded.asked.length, 6);
});

test('un enregistrement refusé n’est jamais renvoyé tout seul', async () => {
  const { asked, client: { entities } } = setUp(async () => { throw busy(); });
  await assert.rejects(entities.Consultation.update('x', {}), { status: 429 });
  assert.equal(asked.length, 1);
});
