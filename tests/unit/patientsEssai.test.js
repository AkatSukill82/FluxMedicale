import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoPatients } from '../../scripts/patients-essai/demo.mjs';
import { testRecords } from '../../scripts/patients-essai/dossiers.mjs';
import { toKmehr } from '../../src/components/dossier/smf.js';
import { parseImport } from '../../src/components/import/parse/index.js';

const doctors = [{ id: 'claire', email: 'claire@example.be', full_name: 'Claire Fontaine', cabinet_id: 'oak' }, { id: 'tom', email: 'tom@example.be', full_name: 'Tom Maes', cabinet_id: 'oak' }];
const today = new Date(2026, 11, 29, 15);

test('50 patients inventés : de 2005 à aujourd’hui, sans date à venir ni donnée d’une vraie personne', () => {
  const records = testRecords({ doctors, today });
  assert.equal(records.length, 50);
  records.forEach(({ patient, tables }) => {
    const [{ family }] = patient.name;
    const dates = tables.Consultation.map((visit) => visit.date_consultation).sort();
    const born = Number(patient.birthDate.slice(0, 4));
    assert.ok(Number(dates[0].slice(0, 4)) <= Math.max(2006, born + 1), `${family} : première visite ${dates[0]}`);
    assert.ok(dates.at(-1) <= today.toISOString() && dates.at(-1) > '2025', `${family} : dernière visite ${dates.at(-1)}`);
    assert.ok(dates[0].slice(0, 10) >= patient.birthDate, `${family} : pas de visite avant sa naissance`);
    if (born <= 1995) assert.ok(tables.LabResult.length >= 8, `${family} : ${tables.LabResult.length} prises de sang`);
    assert.deepEqual(patient.identifier, [], 'pas de numéro national');
    assert.ok(patient.telecom.every(({ value }) => /^0470 00 0|@example\.com$/.test(value)));
    const text = JSON.stringify(tables);
    if (tables.Allergy.some(({ allergen }) => allergen === 'Pénicilline')) assert.ok(!text.includes('Amoxicilline'), `${family} : allergie respectée`);
    assert.ok(!/undefined|NaN/.test(text), family);
  });
  assert.deepEqual(testRecords({ doctors, today })[7].tables, records[7].tables, 'les mêmes à chaque fois');
});

test('le fichier à reprendre redonne les mêmes dossiers', async () => {
  const [doctor] = doctors;
  const { patient, tables, medications } = testRecords({ doctors: [doctor], today })[0];
  const { patients: [read], problems } = await parseImport([new File([toKmehr({ patient, records: tables, medications, doctor, now: today })], 'a.xml')], { today: '2026-12-29' });
  assert.deepEqual(problems, []);
  assert.deepEqual([read.consultations.length, read.labs.length, read.vitals.length, read.vaccinations.length, read.medications.length], [tables.Consultation.length, tables.LabResult.length, tables.VitalSigns.length, tables.Vaccination.length, medications.length]);
  assert.deepEqual(read.labs[0].results.map(({ name, numeric_value: value, unit, flag }) => [name, value, unit, flag]), [...tables.LabResult].sort((a, b) => a.sample_date.localeCompare(b.sample_date))[0].results.map(({ name, numeric_value: value, unit, flag }) => [name, value, unit, flag]));
});

test('la démonstration a aussi un agenda et des factures', () => {
  const { tables, files } = demoPatients(doctors, today);
  const ids = new Set(tables.Patient.map(({ id }) => id));
  Object.entries(tables).forEach(([name, list]) => {
    assert.ok(list.length > 0, name);
    assert.equal(new Set(list.map(({ id }) => id)).size, list.length, `${name} : un identifiant par fiche`);
    if (name !== 'Patient') assert.ok(list.every((record) => ids.has(record.patient_id)), name);
  });
  assert.ok(tables.PatientDocument.every(({ file_uri: uri }) => files[uri].length > 500));
});
