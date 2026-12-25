import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPatientForm, EMPTY_FORM, formFromPatient, OFFICE_FIELDS, officeFields, patientChanges, SSIN_SYSTEM } from '../../src/components/patients/patientFields.js';
import * as server from '../../base44/shared/patientAdmin.ts';

const PATIENTS = [
  {},
  { name: [{ family: 'Seul' }], telecom: [{ system: 'phone', value: '081 00 00 10' }, { system: 'phone', value: '+32 470 00 00 10' }], address: [{ city: 'Namur' }], identifier: [{ system: 'autre', value: 'X1' }] },
  {
    name: [{ use: 'maiden', family: 'Leroy', given: ['Anne'] }, { use: 'official', family: 'Dubois', given: ['Anne', 'Marie'], prefix: 'Mme' }], birthDate: '1980-05-02', gender: 'female', langue: 'nl',
    telecom: [
      { system: 'phone', value: '081 00 00 10', use: 'home' }, { system: 'phone', value: '0470 00 00 10', use: 'mobile' },
      { system: 'phone', value: '02 000 00 10', use: 'work' }, { system: 'phone', value: '0470 00 00 99', use: 'old' }, { system: 'email', value: 'anne@example.be', use: 'work' },
    ],
    address: [{ line: ['Rue des Tilleuls 14', 'bte 3'], postalCode: '5000', city: 'Namur', country: 'BE' }, { line: ['Digue 1'], postalCode: '8400', city: 'Oostende', country: 'BE' }],
    identifier: [{ system: 'autre', value: 'X1' }, { system: SSIN_SYSTEM, value: '80050200105' }], mutuelle: 'Mutualité inventée', numero_mutuelle: '1',
  },
];
const SAISIES = {
  family: 'Dupont', given: 'Zoé Anne', birthDate: '1981-01-31', gender: 'male', niss: '80.05.02-001.05', street: 'Rue Neuve 2', postalCode: '1000', city: 'Bruxelles', country: 'FR',
  mobile: '0471 11 11 11', phone: '+32 2 000 00 11', email: 'zoe@example.be', langue: 'en', mutuelle: 'Autre mutualité', numero_mutuelle: '2-3',
};
const EMPTIED = ['given', 'niss', 'street', 'postalCode', 'city', 'mobile', 'phone', 'email', 'mutuelle', 'numero_mutuelle'];

/** Une liste vide là où la fiche n'avait rien ne change rien : le serveur ne l'écrit pas. */
const real = (changes, patient) => Object.fromEntries(Object.entries(changes).filter(([name, value]) => value.length || patient[name]?.length));

test('le serveur range les cases du secrétariat dans la fiche comme l’écran du médecin', () => {
  assert.deepEqual(server.ADMIN_FIELDS.toSorted(), OFFICE_FIELDS.toSorted());
  assert.equal(server.SSIN_SYSTEM, SSIN_SYSTEM);
  const names = Object.keys(SAISIES);
  const edits = [
    ...names.map((name) => ({ [name]: SAISIES[name] })), ...EMPTIED.map((name) => ({ [name]: '' })), SAISIES, { street: '', postalCode: '', city: '' }, { mobile: '', phone: '', email: '' },
    ...names.map((name, i) => ({ [name]: SAISIES[name], [names[(i + 5) % names.length]]: SAISIES[names[(i + 5) % names.length]] })),
  ];
  for (const patient of PATIENTS) {
    const before = formFromPatient(patient);
    for (const edit of edits) {
      const form = { ...before, ...edit };
      assert.deepEqual(server.adminChanges(patient, officeFields(form, before)), real(patientChanges(patient, form, before), patient), JSON.stringify([patient.name?.[0]?.family, edit]));
    }
  }
  const form = { ...EMPTY_FORM, ...SAISIES };
  assert.deepEqual(server.adminChanges({}, officeFields(form)), patientChanges({}, form), 'nouveau dossier');
});

test('seules les cases du secrétariat partent, et seulement celles qui changent', () => {
  const before = formFromPatient(PATIENTS[2]);
  assert.deepEqual(officeFields(before, before), {});
  assert.deepEqual(officeFields({ ...before, city: ' Jambes ', allergies: 'Pénicilline', care_wishes: 'x', attending_physician: 'x', trusted_name: 'x' }, before), { city: 'Jambes' });
});

test('le serveur accepte ce que l’écran accepte, et refuse le reste', () => {
  const samples = {
    niss: ['80050200105', '80.05.02-001.05', '80050200106', '8005'], email: ['a@b.be', 'a@b', 'a b@c.be'], mobile: ['0470 00 00 10', '+32470000010', '(081) 00/00.10', '0470', '0470 00 00 1a'],
    phone: ['02/000.00.10', '12'], postalCode: ['5000', '50', '50000'], birthDate: ['1980-05-02', '2999-01-01'],
  };
  for (const [name, values] of Object.entries(samples)) for (const value of values) {
    const form = { ...EMPTY_FORM, family: 'X', birthDate: '1980-05-02', [name]: value };
    const { fields, error } = server.readAdminFields(officeFields(form), { isNew: true });
    const isRefused = !!error || server.hasWrongPostalCode(fields, server.adminChanges({}, fields));
    assert.equal(isRefused, Object.keys(checkPatientForm(form)).length > 0, `${name} ${value}`);
  }
});
