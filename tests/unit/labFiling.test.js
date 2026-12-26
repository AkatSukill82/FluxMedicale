import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readReceived } from '../../src/components/dossier/receive.js';
import { sortLabs } from '../../src/components/import/importRun.js';
import { judge, splitPeople } from '../../src/components/inbox/labFiling.js';
import { file, message, nissOf, patientFolder } from './importFixtures.js';

const SSIN = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';
const niss = nissOf('010203', 12);
const ann = { id: 'ann', name: [{ family: 'Essai', given: ['Ann'] }], birthDate: '1901-02-03', identifier: [{ system: SSIN, value: niss }] };
const lab = ({ order = 'D1', name = 'LABO DU PARC', person = 'Essai\\Ann\\V\\03021901', number = niss, value = '92' } = {}) => [
  `A1\\${order}\\${name}\\`, `A2\\${order}\\${person}\\`, `A4\\${order}\\\\15052024\\\\C\\`, `A5\\${order}\\\\${number}\\`, `L1\\${order}\\GLU\\Glucose\\70 - 100\\mg/dL\\\\${value}\\`,
].join('\n');
const entriesOf = async (...contents) => splitPeople((await readReceived(contents.map((content) => file(content, 'labo.txt')))).people);
const reasonFor = async (content, records = [ann], about) => { const [entry] = await entriesOf(content); return judge(entry, records, about).reason; };

test('un résultat ne se range seul que si le patient ne fait aucun doute', async () => {
  const [entry] = await entriesOf(lab());
  assert.deepEqual(judge(entry, [ann]), { record: ann, reason: null });
  assert.equal(await reasonFor(lab({ number: '' })), null, 'même nom et même naissance');
  for (const [content, records, about, expected] of [
    [lab(), [], {}, /Aucun dossier/],
    [lab(), [ann, { ...ann, id: 'double' }], {}, /Plusieurs dossiers/],
    [lab({ number: nissOf('010203', 14) }), [ann], {}, /Aucun dossier/],
    [lab({ number: '', person: 'Essai\\Ann\\V\\04021901' }), [ann], {}, /Aucun dossier/],
    [lab({ person: 'Autre\\Zoe\\V\\03021901' }), [ann], {}, /certain du patient/],
    [lab({ person: 'Essai\\Zoe\\V\\12092019' }), [ann], {}, /Aucun dossier|certain du patient/],
    [lab(), [ann], { niss: nissOf('010203', 14) }, /même numéro national/],
    [lab(), [ann], { isIncomplete: true }, /pas pu être lue/],
    [lab({ name: '' }), [ann], {}, /nom du laboratoire/],
    [lab({ number: '01020301299' }), [ann], {}, /détail est à vérifier/],
    [message(patientFolder({ niss })), [ann], {}, /autre chose/],
  ]) assert.match(await reasonFor(content, records, about) || 'rangé', expected);
  assert.equal(await reasonFor(lab({ name: '' }), [ann], { sender: 'Labo du Parc' }), null, 'le nom de l’expéditeur suffit');
});

test('un fichier de plusieurs patients donne une entrée pour chacun', async () => {
  const entries = await entriesOf(`${lab()}\n${lab({ order: 'D2', person: 'Autre\\Bob\\M\\04051980', number: '' })}`);
  assert.deepEqual(entries.map(({ patient }) => patient.identity.given[0]), ['Ann', 'Bob']);
});

const report = (results, more) => ({ laboratory_name: 'Labo du Parc', order_number: 'D1', sample_date: '2024-05-15T10:00:00.000Z', import_ref: 'a.1', results: Object.entries(results).map(([name, value]) => ({ name, value, unit: 'mg/dL' })), notes: '', ...more });

test('la suite d’une demande complète le rapport ; une valeur changée garde les deux', () => {
  const first = report({ Glucose: '92' }, { id: 'r1', source: 'ehealthbox', notes: 'Sans valeur dans le message : TSH' });
  const again = sortLabs([first], [report({ Glucose: '92' })], true);
  assert.deepEqual([again.fresh.length, again.completed.length, again.unchanged], [0, 0, 1]);
  const next = sortLabs([first], [report({ Glucose: '92', TSH: '2' }, { import_ref: 'a.2' })], true);
  assert.deepEqual([next.fresh.length, next.completed[0].report.id, next.completed[0].lab.results.length], [0, 'r1', 2]);
  const changed = sortLabs([first], [report({ Glucose: '192' })], true);
  assert.deepEqual([changed.completed.length, changed.fresh[0].import_ref], [0, 'a.1+2']);
  assert.match(changed.fresh[0].notes, /change un résultat déjà reçu/);
  assert.equal(sortLabs([first, { ...changed.fresh[0], id: 'r2' }], [report({ Glucose: '192' })], true).unchanged, 1, 'renvoyé une seconde fois');
  const typed = sortLabs([{ ...first, source: 'manual', import_ref: undefined }], [report({ Glucose: '92', TSH: '2' })], true);
  assert.deepEqual([typed.completed.length, typed.fresh.length], [0, 1], 'un rapport encodé à la main ne change jamais');
  const other = sortLabs([first], [report({ TSH: '3' }, { order_number: 'D9', import_ref: 'a.9', sample_date: '2024-05-16T10:00:00.000Z' })], true);
  assert.deepEqual([other.fresh.length, other.fresh[0].notes], [1, '']);
});

test('partiel et complet dans un même fichier ; rapport en texte ; rapport retiré', () => {
  const both = sortLabs([], [report({ Glucose: '92' }), report({ Glucose: '92', TSH: '2' }, { import_ref: 'a.2' })], true);
  assert.deepEqual([both.fresh.length, both.fresh[0].results.length], [1, 2]);
  const written = report({}, { id: 't', source: 'ehealthbox', notes: 'Culture en cours' });
  assert.equal(sortLabs([written], [report({}, { import_ref: 'a.2', notes: 'Culture négative' })], true).fresh.length, 1, 'le premier texte n’est pas perdu');
  assert.equal(sortLabs([written], [report({}, { import_ref: 'a.2', notes: 'Culture en cours\nNégative' })], true).completed.length, 1);
  const removed = { ...report({ Glucose: '92' }), id: 'r1', status: 'archived' };
  assert.deepEqual([sortLabs([removed], [report({ Glucose: '92' })], true).fresh.length, sortLabs([removed], [report({ Glucose: '92' })], false).fresh.length], [1, 0]);
});
