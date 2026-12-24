import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maskCapitals, patientsNamed, possibleNames } from '../../src/components/feedback/names.js';

const patients = ['Delvaux', 'Van den Berghe', 'Petit', 'D’Hondt', 'Lefèvre'].map((family) => ({ name: [{ family, given: ['Test'] }] }));
const found = (text) => patientsNamed(possibleNames(text), patients).map((patient) => patient.name[0].family);

test('un patient cité est reconnu, quelle que soit l’écriture', () => {
  assert.deepEqual(found('La facture de DELVAUX est fausse'), ['Delvaux']);
  assert.deepEqual(found('M. Van Den Berghe, puis d\'Hondt'), ['Van den Berghe', 'D’Hondt']);
  assert.deepEqual(found('Mme Lefevre-Test attend'), ['Lefèvre']);
});

test('un mot courant n’est pas un patient', () => {
  assert.deepEqual(found('Un petit bouton en haut'), []);
  assert.deepEqual(found(''), []);
  assert.deepEqual(patientsNamed(possibleNames('Bonjour'), [{}, { name: [{}] }, { name: [{ family: '' }] }]), []);
});

test('sans la liste des patients, tout ce qui ressemble à un nom est retiré', () => {
  assert.equal(maskCapitals('Le dossier de Marc Delvaux est vide. Rien ne va.'), 'Le dossier de [nom] [nom] est vide. Rien ne va.');
});
