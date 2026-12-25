import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { asId, asText, readBody } from '../../base44/shared/input.ts';
import { backend } from '../support/functions.js';
import { call, DOCTOR, setUp, stubNetwork } from '../support/server.js';

/**
 * L'injection SQL n'existe pas ici : Base44 range les données dans une base sans SQL. L'équivalent est un
 * objet comme `{ "$ne": null }` à la place d'un identifiant : « cette fiche » devient « n'importe laquelle ».
 */
const FUNCTIONS = readdirSync(new URL('../../base44/functions/', import.meta.url));
const sourceOf = (name) => readFileSync(new URL(`../../base44/functions/${name}/entry.ts`, import.meta.url), 'utf8');
const patient = { id: 'p', name: [{ family: 'Test', given: ['Patient'] }], created_by: 'dr2@test.be' };
const secret = {
  Patient: [patient],
  Prescription: [{ id: 'rx', patient_id: 'p', recip_e_rid: 'RID1', statut_recip_e: 'Brouillon', created_by: DOCTOR.email }],
  ChapterIVRequest: [{ id: 'c4', patient_id: 'p', status: 'PENDING', created_by: DOCTOR.email }],
  RendezVous: [{ id: 'r1', date: '2027-01-04', heure_debut: '09:00', created_by: DOCTOR.email }],
};

const post = (body) => new Request('https://essai.test', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

test('un champ contenant un opérateur de base de données est retiré, à n’importe quelle profondeur', async () => {
  for (const body of [
    { id: { $ne: null } }, { data: [{ a: { $gt: '' } }] }, { $where: '1' }, '{"a":{"__proto__":{"role":"admin"}}}', '{"constructor":{"x":1}}',
    '[1,2]', '"texte"', 'null', 'pas du json', '', `${'['.repeat(50_000)}${']'.repeat(50_000)}`, `{"a":${'{"a":'.repeat(60)}1${'}'.repeat(60)}}`,
  ]) assert.deepEqual(await readBody(post(body)), {}, String(JSON.stringify(body)).slice(0, 60));
  assert.deepEqual(await readBody(post({ action: 'x', id: { $ne: 1 }, data: { ids: [{ $in: [] }] } })), { action: 'x' }, 'le reste passe');
  assert.deepEqual(await readBody(post({ a: 'x'.repeat(500) }), 100), {}, 'trop long');
});

test('le texte normal passe intact, apostrophes, guillemets et point-virgule compris', async () => {
  const body = { action: 'x', motif: `L'état d'O'Neill; "stable" -- 5 $ <b> DROP TABLE patients`, liste: [1, null, true, { a: 'b' }] };
  assert.deepEqual(await readBody(post(body)), body);
});

test('un identifiant est un texte court, jamais un objet, une liste ou un chemin', () => {
  assert.equal(asId('665f0c2a9b1e4d0012ab34cd'), '665f0c2a9b1e4d0012ab34cd');
  for (const value of [{ $ne: null }, ['a'], 12, null, undefined, '', '../Patient', "a' OR '1'='1", 'x'.repeat(65)]) assert.equal(asId(value), '', JSON.stringify(value));
  assert.deepEqual([asText('  abc ', 2), asText(12), asText({ a: 1 }), asText(['a']), asText(null)], ['ab', '12', '', '', '']);
});

test('chaque fonction serveur lit sa demande par ce filtre', () => {
  const direct = FUNCTIONS.filter((name) => /\breq\s*\.\s*(json|text|formData|arrayBuffer|blob|body)\b/.test(sourceOf(name)));
  assert.deepEqual(direct, []);
});

test('aucun opérateur envoyé ne parvient à la base, quelles que soient la fonction et l’action', async (t) => {
  t.mock.method(console, 'error', () => {});
  stubNetwork(t, () => ({ success: true }));
  let queries = 0;
  const reached = new Set();
  for (const name of FUNCTIONS) {
    const source = sourceOf(name);
    const actions = new Set([...source.matchAll(/(?:case |action === )'([a-z_]+)'/g)].map((match) => match[1]));
    const words = [...new Set(source.match(/\b[a-z][a-z_]+\b/g))].filter((word) => word !== 'action');
    for (const forged of [{ $ne: 'INTRUS' }, ['INTRUS'], { INTRUS: 1 }]) {
      for (const action of ['', ...actions]) {
        const { database } = setUp(structuredClone(secret));
        const { entitiesFor } = database;
        database.entitiesFor = (...who) => new Proxy(entitiesFor(...who), {
          get: (entities, entity) => new Proxy(entities[entity], {
            get: (api, method) => (typeof api[method] !== 'function' ? api[method] : (...args) => {
              queries += 1;
              if (['filter', 'get', 'update', 'delete', 'updateMany'].includes(method) && JSON.stringify(args[0] ?? null).replaceAll('{"$in":["INTRUS"]}', '').includes('INTRUS')) reached.add(`${name}/${action} : ${entity}.${method}`);
              return api[method](...args);
            }),
          }),
        });
        backend.database = database;
        const fields = Object.fromEntries(words.map((word) => [word, forged]));
        await call(name, { ...fields, action, data: fields });
      }
    }
  }
  assert.deepEqual([...reached], []);
  assert.ok(queries > 50, `${queries} appels observés`);
});

test('ordonnance et Chapitre IV : un identifiant falsifié ne désigne aucune fiche', async () => {
  const { tables } = setUp(structuredClone(secret));
  for (const forged of [{ $ne: null }, { $exists: true }, ['rx'], '']) {
    assert.equal((await call('recipE', { action: 'cancel_prescription', prescription_id: forged })).status >= 400, true);
    assert.equal((await call('recipE', { action: 'get_prescription', rid: forged })).status >= 400, true);
    assert.equal((await call('recipE', { action: 'extend_validity', prescription_id: forged })).status >= 400, true);
    assert.equal((await call('myCareNetChapter4', { action: 'cancel_request', request_id: forged })).status >= 400, true);
    assert.equal((await call('myCareNetChapter4', { action: 'get_status', request_id: forged })).status >= 400, true);
  }
  assert.deepEqual([tables.Prescription[0].statut_recip_e, tables.ChapterIVRequest[0].status], ['Brouillon', 'PENDING']);
});
