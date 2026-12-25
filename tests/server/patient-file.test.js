import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, setUp } from '../support/server.js';

const person = (id, role, cabinet_id = 'oak') => ({ id, email: `${id}@test.be`, role, cabinet_id, cabinet_membre: 'oui' });
const PEOPLE = [person('tom', 'editor'), person('desk', 'user'), person('eva', 'editor', 'elm')];
const file = (more) => ({ id: 'd1', patient_id: 'p1', cabinet_id: 'oak', created_by_id: 'tom', medecin_email: 'tom@test.be', file_uri: 'prive/lettre', file_name: 'lettre.pdf', ...more });

function storage(t, content = 'contenu', headers = { 'content-type': 'application/pdf; charset=x' }) {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url) => { asked.push(String(url)); return new Response(content, { headers }); });
  t.mock.method(console, 'error', () => {});
  return asked;
}
const ask = (body) => call('patientFile', { entity: 'PatientDocument', id: 'd1', ...body });

test('un médecin lit le contenu d’un document de son cabinet, et de lui seul', async (t) => {
  const asked = storage(t);
  const { signIn } = setUp({ User: PEOPLE, PatientDocument: [file()] }, { id: 'tom' });
  const { status, data } = await ask();
  assert.deepEqual([status, atob(data.base64), data.mime, data.size], [200, 'contenu', 'application/pdf', 7]);
  assert.deepEqual(asked, ['https://stockage.test/prive%2Flettre']);
  for (const [id, expected] of [['desk', 403], ['eva', 404]]) { signIn({ id }); assert.equal((await ask()).status, expected, id); }
  signIn(null);
  assert.equal((await ask()).status, 401);
  assert.equal(asked.length, 1, 'un refus n’ouvre aucun fichier');
});

test('l’adresse vient de la fiche, jamais de la demande ni d’Internet', async (t) => {
  const asked = storage(t);
  setUp({ User: PEOPLE, PatientDocument: [file({ file_uri: 'http://169.254.169.254/latest' }), file({ id: 'd2', file_uri: '' })] }, { id: 'tom' });
  assert.equal((await ask()).status, 409);
  assert.equal((await ask({ id: 'd2' })).status, 404);
  for (const body of [{ entity: 'User' }, { entity: 'constructor' }, { id: { $ne: null } }, { index: -1 }, { index: '0' }, { file_uri: 'prive/autre', id: '' }]) assert.equal((await ask(body)).status, 400, JSON.stringify(body));
  assert.deepEqual(asked, []);
});

test('pièce jointe d’un message, et fichier trop lourd', async (t) => {
  const message = { id: 'm1', created_by_id: 'tom', attachments: [{ filename: 'a.xml', file_url: 'prive/a' }, { filename: 'b.pdf', file_url: 'prive/b' }] };
  const asked = storage(t, new Uint8Array(16 * 1024 * 1024));
  const { signIn } = setUp({ User: PEOPLE, EHealthBoxMessage: [message] }, { id: 'tom' });
  assert.equal((await call('patientFile', { entity: 'EHealthBoxMessage', id: 'm1', index: 1 })).status, 413);
  assert.deepEqual(asked, ['https://stockage.test/prive%2Fb']);
  assert.equal((await call('patientFile', { entity: 'EHealthBoxMessage', id: 'm1', index: 5 })).status, 404);
  signIn({ id: 'eva' });
  assert.equal((await call('patientFile', { entity: 'EHealthBoxMessage', id: 'm1' })).status, 404);
});
