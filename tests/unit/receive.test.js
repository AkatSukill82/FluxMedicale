import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsPDF } from 'jspdf';
import { compareIdentity, findRecords, joinPeople, readReceived } from '../../src/components/dossier/receive.js';
import { file, message, nissOf, patientFolder } from './importFixtures.js';

const SSIN = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';
const niss = nissOf('010203', 12);
const ann = { id: 'ann', name: [{ family: 'Essai', given: ['Ann', 'Marie'] }], birthDate: '1901-02-03', identifier: [{ system: SSIN, value: niss }] };
const pdf = (...lines) => { const doc = new jsPDF(); lines.forEach((line, i) => doc.text(line, 14, 20 + i * 8)); return new File([doc.output('arraybuffer')], 'recu.pdf'); };
const identity = (more) => ({ identity: { niss: null, family: 'Essai', given: ['Ann'], birthDate: '1901-02-03', ...more } });

test('un SMF et son PDF ne font qu’un patient ; le SMF donne les fiches, le PDF rejoint les documents', async () => {
  const smf = file(message(patientFolder({ niss }, undefined)));
  const { people, problems } = await readReceived([smf, pdf('Dossier de Ann Essai', `NISS : ${niss}`, 'Allergies : Latex')]);
  assert.deepEqual([people.length, problems], [2, []]);
  const joined = joinPeople(people);
  assert.equal(joined.identity.niss, niss);
  assert.equal(joined.allergies.length, 0);
  assert.ok(joined.documents.some((d) => d.file.mime === 'application/pdf'));
  const others = await readReceived([smf, file(message(patientFolder({ niss: nissOf('010203', 14), given: 'Bob' })))]);
  assert.equal(joinPeople(others.people), null, 'deux patients ne se mélangent pas');
});

test('un PDF sans texte, abîmé ou vide est dit tel quel', async () => {
  const scan = await readReceived([pdf('')]);
  assert.deepEqual([scan.people[0].pdf.pages, scan.people[0].pdf.emptyPages, scan.people[0].patient.documents.length], [1, 1, 1]);
  assert.match((await readReceived([new File(['%PDF-1.4 abîmé'], 'x.pdf')])).problems[0].message, /abîmé/);
});

test('un fichier ne s’ajoute jamais au dossier d’une autre personne', () => {
  for (const [more, expected] of [
    [{ niss }, 'same'], [{ niss: nissOf('010203', 14) }, 'other'], [{ niss: nissOf('010203', 14), family: 'Essai' }, 'other'],
    [{}, 'same'], [{ birthDate: '1901-02-04' }, 'other'], [{ birthDate: null }, 'unsure'], [{ given: ['Bob'] }, 'unsure'], [{ family: '', given: [], birthDate: null }, 'unsure'],
  ]) assert.equal(compareIdentity(identity(more), ann), expected, JSON.stringify(more));
  assert.equal(compareIdentity(identity({ niss }), { ...ann, identifier: [] }), 'same', 'nom et naissance suffisent si la fiche n’a pas de numéro');
  const twin = { ...ann, id: 'twin', name: [{ family: 'Essai', given: ['Bob'] }], identifier: [] };
  assert.deepEqual(findRecords(identity({ niss }), [twin, ann]).map(({ record }) => record.id), ['ann']);
  assert.deepEqual(findRecords(identity({}), [twin, ann]).map(({ record }) => record.id), ['ann']);
  assert.deepEqual(findRecords(identity({ birthDate: null }), [twin, ann]), []);
});

test('deux noms différents dans un même message sont deux personnes', async () => {
  const { people } = await readReceived([pdf('Dossier de Anne Dubois', 'Allergies : Latex'), pdf('Dossier de Bernard Maes', 'Allergies : Pénicilline')]);
  assert.equal(joinPeople(people), null);
  // Un des fichiers ne dit rien du patient : le médecin confirme, même si l'autre est sûr.
  const unnamed = await readReceived([file(message(patientFolder({ niss }))), pdf('Allergies : Pénicilline')]);
  const joined = joinPeople(unnamed.people);
  assert.equal(compareIdentity(joined, ann), 'unsure');
});

test('le PDF d’un enfant qui porte le numéro de sa mère ne va pas chez elle', async () => {
  const { people: [{ patient }] } = await readReceived([pdf('Nom : Essai', 'Prénom : Zoe', 'Date de naissance : 12/09/2019', `NISS : ${niss}`, 'Allergies : Arachide')]);
  assert.deepEqual([patient.identity.niss, findRecords(patient, [ann]), compareIdentity(patient, ann)], [null, [], 'other']);
  assert.ok(patient.warnings.some((w) => w.includes('ne correspond pas au NISS')));
  assert.equal(compareIdentity(identity({ niss, birthDate: '2019-09-12' }), ann), 'unsure', 'même numéro, autre naissance : jamais d’office');
  assert.equal(compareIdentity(identity({ niss, family: 'Maes', given: ['Zoe'], birthDate: null }), ann), 'unsure');
});
