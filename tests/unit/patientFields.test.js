import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addressText, checkPatientForm, countryChoices, formFromPatient, isSameAddress, otherContacts, patientChanges, SSIN_SYSTEM,
} from '../../src/components/patients/patientFields.js';

const patient = {
  name: [{ use: 'maiden', family: 'Leroy', given: ['Anne'] }, { use: 'official', family: 'Dubois', given: ['Anne', 'Marie'], prefix: 'Mme' }],
  birthDate: '1980-05-02', gender: 'female',
  telecom: [
    { system: 'phone', value: '081 00 00 10', use: 'home' }, { system: 'phone', value: '0470 00 00 10', use: 'mobile' },
    { system: 'phone', value: '02 000 00 10', use: 'work' }, { system: 'phone', value: '0470 00 00 99', use: 'old' }, { system: 'email', value: 'anne@example.be', use: 'work' },
  ],
  address: [{ line: ['Rue des Tilleuls 14', 'bte 3'], postalCode: '5000', city: 'Namur', country: 'BE' }, { line: ['Digue 1'], postalCode: '8400', city: 'Oostende', country: 'BE' }],
  identifier: [{ system: 'autre', value: 'X1' }, { system: SSIN_SYSTEM, value: '80050200142' }],
  allergies: 'Pénicilline',
};
const before = formFromPatient(patient);
const change = (values) => patientChanges(patient, { ...before, ...values }, before);

test('le formulaire montre le bon numéro dans chaque case', () => {
  assert.deepEqual([before.mobile, before.phone, before.email], ['0470 00 00 10', '081 00 00 10', 'anne@example.be']);
  assert.deepEqual([before.family, before.given, before.street], ['Dubois', 'Anne Marie', 'Rue des Tilleuls 14, bte 3']);
  assert.deepEqual(otherContacts(patient), ['02 000 00 10', '0470 00 00 99'], 'les autres numéros restent lisibles');
  const unnamed = formFromPatient({ telecom: [{ system: 'phone', value: '081 00 00 10' }, { system: 'phone', value: '+32 470 00 00 10' }] });
  assert.deepEqual([unnamed.mobile, unnamed.phone], ['+32 470 00 00 10', '081 00 00 10'], 'reconnu à ses chiffres');
  assert.deepEqual(formFromPatient({}).country, 'BE');
});

test('seul ce qui a changé est enregistré, le reste du dossier est gardé', () => {
  assert.deepEqual(change({}), {});
  assert.deepEqual(change({ family: ' Dubois ' }), {}, 'un espace en trop ne compte pas');
  const spaced = { ...patient, mutuelle: 'Mutualité ' };
  assert.deepEqual(patientChanges(spaced, formFromPatient(spaced), formFromPatient(spaced)), {}, 'un espace déjà enregistré non plus');
  assert.deepEqual(change({ family: 'Dupont' }), { name: [patient.name[0], { use: 'official', family: 'Dupont', given: ['Anne', 'Marie'], prefix: 'Mme' }] });
  assert.deepEqual(change({ mobile: '0471 11 11 11' }).telecom.map((c) => [c.value, c.use]), [
    ['0471 11 11 11', 'mobile'], ['081 00 00 10', 'home'], ['anne@example.be', 'work'], ['02 000 00 10', 'work'], ['0470 00 00 99', 'old'],
  ]);
  assert.deepEqual(change({ email: '' }).telecom.filter((c) => c.system === 'email'), []);
  assert.deepEqual(change({ niss: '80.05.02-002.41' }).identifier, [{ system: SSIN_SYSTEM, value: '80050200241' }, patient.identifier[0]]);
  assert.deepEqual(Object.keys(change({ trusted_name: 'Luc' })), ['trusted_person']);
});

test('changer d’adresse remplace aussi l’ancienne boîte, pas la seconde résidence', () => {
  assert.deepEqual(change({ street: 'Rue Neuve 2', postalCode: '1000', city: 'Bruxelles' }).address, [
    { line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }, patient.address[1],
  ]);
  assert.deepEqual(change({ city: 'Jambes' }).address[0].line, ['Rue des Tilleuls 14', 'bte 3']);
  assert.deepEqual(change({ street: '', postalCode: '', city: '' }).address, [patient.address[1]]);
});

test('une nouvelle fiche ne contient que ce qui est rempli', () => {
  const form = { ...formFromPatient({}), family: 'Lambert', given: 'Zoé', birthDate: '2020-01-01', gender: 'female', mobile: '0470 00 00 11' };
  assert.deepEqual(patientChanges({}, form), {
    name: [{ use: 'official', family: 'Lambert', given: ['Zoé'] }], birthDate: '2020-01-01', gender: 'female',
    telecom: [{ system: 'phone', use: 'mobile', value: '0470 00 00 11' }],
  });
});

test('langue des e-mails : français par défaut, enregistrée seulement si elle change', () => {
  assert.equal(before.langue, 'fr');
  assert.deepEqual(change({ langue: 'nl' }), { langue: 'nl' });
  const dutch = { ...patient, langue: 'nl' };
  assert.equal(formFromPatient(dutch).langue, 'nl');
  assert.deepEqual(patientChanges(dutch, { ...formFromPatient(dutch), family: 'Dupont' }, formFromPatient(dutch)).langue, undefined);
});

test('ce qui est refusé, et une ancienne erreur qui ne bloque pas le reste', () => {
  const errors = (values, old = before) => Object.keys(checkPatientForm({ ...old, ...values }, old, new Date('2026-12-24'))).sort();
  assert.deepEqual(errors({}), []);
  assert.deepEqual(errors({ family: ' ', birthDate: '', email: 'anne@', mobile: '0470', phone: 'abc', postalCode: '50', niss: '123' }), ['birthDate', 'email', 'family', 'mobile', 'niss', 'phone', 'postalCode']);
  assert.deepEqual(errors({ birthDate: '2027-01-01' }), ['birthDate']);
  assert.deepEqual(errors({ postalCode: 'L-1234', country: 'LU' }), []);
  const wrong = { ...before, email: 'illisible', niss: '123', mobile: '12' };
  assert.deepEqual(errors({ street: 'Rue Neuve 2' }, wrong), []);
  assert.deepEqual(errors({ email: '', mobile: '' }, wrong), [], 'effacer est permis');
});

test('même adresse, malgré les majuscules et la ponctuation', () => {
  const [home] = patient.address;
  assert.ok(isSameAddress(home, { line: ['rue des tilleuls 14 BTE 3'], postalCode: '5000', city: 'NAMUR' }));
  assert.ok(!isSameAddress(home, { ...home, line: ['Rue des Tilleuls 14'] }), 'une autre boîte est un autre logement');
  assert.ok(!isSameAddress({ city: 'Namur' }, { city: 'Namur' }), 'une commune ne suffit pas');
  assert.ok(!isSameAddress(undefined, undefined));
});

test('adresse et pays en français', () => {
  assert.equal(addressText(before), 'Rue des Tilleuls 14, bte 3, 5000 Namur');
  assert.equal(addressText({ street: 'Rue Haute 1', city: 'Metz', country: 'FR' }), 'Rue Haute 1, Metz, France');
  assert.equal(addressText({ country: 'FR' }), '');
  assert.deepEqual(countryChoices('BE').slice(0, 3), [['BE', 'Belgique'], ['FR', 'France'], ['LU', 'Luxembourg']]);
  assert.ok(countryChoices('Belgique').some(([code]) => code === 'Belgique'), 'une ancienne valeur reste choisie');
});
