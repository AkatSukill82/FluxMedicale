import test from 'node:test';
import assert from 'node:assert/strict';
import { indexData } from '../../src/components/analysis/criteria.js';
import { codeFinder, codesIn } from '../../src/components/analysis/vocabulary.js';
import {
  analysesOf, antibioticKind, antibioticPeriods, antibioticUse, BAROMETERS, barometerOf, computeBarometer, INFECTIONS, nextCollection, totalsOf,
} from '../../src/components/barometers/barometers.js';

const AT = '2026-12-27';
const options = { user: { id: 'doc', email: 'doc@example.be' }, doctors: [], at: AT };
const patient = (id, birthDate, fields) => ({ id, birthDate, gender: 'female', statut: 'Actif', created_by: 'doc@example.be', dmg_au_cabinet: true, ...fields });
const records = ({ Patient, ...rest }) => ({ patients: Patient, index: indexData(rest) });
const coded = (id) => ({ id: `h-${id}`, patient_id: id, type: 'maladie_chronique', title: 'Diabète de type 2', icd10_code: 'E11.9', is_active: true });
const visit = (patient_id, date, fields) => ({ id: `${patient_id}-${date}`, patient_id, date_consultation: `${date}T10:00:00.000Z`, statut: 'Completee', ...fields });
const rx = (patient_id, date, ...medicaments) => ({ id: `rx-${patient_id}-${date}`, patient_id, date_prescription: `${date}T10:00:00.000Z`, medicaments });
const indicator = (result, label) => { const found = result.indicators.find((i) => i.label === label); return `${found.count}/${found.total}`; };

test('la prochaine collecte suit le calendrier officiel, le jour même compris', () => {
  const next = (id, day) => nextCollection(barometerOf(id), day);
  assert.equal(next('diabete', '2026-11-28'), '2026-11-28');
  assert.equal(next('diabete', AT), '2027-05-28');
  assert.equal(next('reins', AT), '2027-06-12');
  assert.equal(next('antibiotiques', AT), '2027-03-21');
  assert.equal(next('dmi', AT), '2027-02-16');
});

test('les périodes des antibiotiques vont du 21 au 20', () => {
  assert.deepEqual(antibioticPeriods(AT), { current: { from: '2026-12-21', to: '2027-03-20' }, last: { from: '2026-09-21', to: '2026-12-20' } });
  assert.deepEqual(antibioticPeriods('2026-12-20').current, { from: '2026-09-21', to: '2026-12-20' });
  assert.equal(antibioticPeriods('2026-12-21').current.from, '2026-12-21', 'le 21 ouvre la nouvelle période');
});

test('un code se lit à la fin du diagnostic, un texte qui lui ressemble non', () => {
  assert.deepEqual(codesIn('Angine\nR76 Angine aiguë (CISP2)\nJ03.9 Angine aiguë, sans précision (ICD10)'), [{ code: 'R76', system: 'CISP' }, { code: 'J03.9', system: 'CIM' }]);
  assert.deepEqual(codesIn('B12 bas (contrôle)'), []);
  const has = codeFinder('Diabète');
  assert.deepEqual([has('E11.9'), has('T90', 'CISP'), has('T90'), has('E03'), has('')], [true, true, false, false, false]);
});

test('le baromètre diabète ne compte que les diabètes codés, dès 40 ans, avec le DMG', () => {
  const data = records({
    Patient: [patient('a', '1960-01-01'), patient('b', '1950-01-01'), patient('jeune', '1995-01-01'), patient('ailleurs', '1960-01-01', { dmg_au_cabinet: false }), patient('texte', '1960-01-01')],
    MedicalHistory: [coded('a'), coded('jeune'), coded('ailleurs'), { id: 'x', patient_id: 'texte', type: 'maladie_chronique', title: 'Diabète de type 2', is_active: true }],
    Consultation: [visit('b', '2026-11-01', { diagnostic: 'Diabète\nT90 Diabète non insulino-dépendant (CISP2)' })],
    LabResult: [{ id: 'l', patient_id: 'a', sample_date: '2026-10-01', status: 'validated', results: [{ name: 'HbA1c', value: '7', numeric_value: 7 }, { name: 'Rapport albumine/créatinine', value: '12', numeric_value: 12 }] },
      { id: 'm', patient_id: 'b', sample_date: '2025-10-01', status: 'validated', results: [{ name: 'HbA1c', value: '7', numeric_value: 7 }] }],
    VitalSigns: [{ id: 'v', patient_id: 'a', measured_at: '2026-05-01T10:00:00Z', systolic_bp: 130, diastolic_bp: 80 }, { id: 'w', patient_id: 'b', measured_at: '2026-11-01T10:00:00Z', systolic_bp: 130, diastolic_bp: 80, own_values: [{ name: 'Tour de taille', unit: 'cm', value: 98 }] }],
    ConsultationText: [visit('a', '2026-09-01', { anamnese: 'Tabac : arrêté en 2010.', examen_clinique: 'Pieds: [normaux/anomalies]' }), visit('b', '2026-11-01', { examen_clinique: 'Pieds: sensibilité normale.' })],
    Vaccination: [{ id: 'g', patient_id: 'b', vaccine_name: 'Vaxigrip', vaccine_type: 'GRIPPE', vaccination_date: '2026-10-10' }],
  });
  const result = computeBarometer(barometerOf('diabete'), data, options);
  assert.equal(result.total, 2);
  assert.deepEqual(['HbA1c', 'Albumine dans les urines', 'Tension', 'Tour de taille', 'Examen des pieds', 'Tabac', 'Vaccin contre la grippe', 'Tout est fait'].map((label) => indicator(result, label)),
    ['1/2', '1/2', '1/2', '1/2', '1/2', '1/2', '1/2', '0/2']);
  assert.equal(result.uncoded.count, 1, 'le diabète écrit sans code est signalé');
  assert.deepEqual(result.prevalence.map(({ count, total }) => [count, total])[0], [3, 4], 'tous les patients avec DMG, sans limite d\'âge');
});

test('une insuffisance rénale vue au labo demande deux valeurs basses à 3 mois', () => {
  const report = (id, date, value) => ({ id: `${id}${date}`, patient_id: id, sample_date: date, status: 'validated', results: [{ name: 'eGFR', value: String(value), numeric_value: value, unit: 'mL/min' }] });
  const data = records({
    Patient: ['deux', 'une', 'proches', 'guérie'].map((id) => patient(id, '1950-01-01')),
    LabResult: [report('deux', '2026-03-01', 52), report('deux', '2026-10-01', 50), report('une', '2026-10-01', 50), report('proches', '2026-09-20', 52), report('proches', '2026-10-01', 50), report('guérie', '2026-01-01', 50), report('guérie', '2026-10-01', 75)],
  });
  const result = computeBarometer(barometerOf('reins'), data, options);
  assert.deepEqual(result.prevalence.map(({ count, total }) => [count, total]), [[0, 4], [1, 4]]);
  assert.equal(result.uncoded.count, 1);
});

test('chaque antibiotique est reconnu par son code ATC, ou par son nom', () => {
  const kinds = (list) => list.map(antibioticKind);
  assert.deepEqual(kinds([{ atc_code: 'J01CE05' }, { atc_code: 'J01CR02' }, { atc_code: 'J01MA02' }, { atc_code: 'J01FA09' }, { atc_code: 'D06AX01', nom_produit: 'Amoxicilline' }]), ['pheneticillin', 'amoxiclav', 'quinolone', 'other', null]);
  assert.deepEqual(kinds(['Amoxicilline 500 mg', 'Augmentin 875 mg', 'Amoxiclav Teva 875/125', 'Broxil 500 mg', 'Zitromax 500 mg', 'Furadantine MC 100 mg', 'Ciprofloxacine 500 mg', 'Paracétamol 1 g', 'Salazopyrine 500 mg'].map((nom_produit) => ({ nom_produit }))),
    ['amoxicillin', 'amoxiclav', 'amoxiclav', 'pheneticillin', 'azithromycin', 'nitrofurantoin', 'quinolone', null, null]);
});

test('les antibiotiques se comptent par infection, le même jour et dans la période', () => {
  const code = (text) => ({ diagnostic: `Vu\n${text}` });
  const data = records({
    Patient: [patient('a', '1980-01-01', { dmg_au_cabinet: false }), patient('b', '1980-01-01'), patient('c', '2025-12-01'), patient('homme', '1980-01-01', { gender: 'male' }), patient('femme', '1980-01-01')],
    Consultation: [
      visit('a', '2026-10-01', code('R78 Bronchite aiguë (CISP2)')), visit('a', '2026-10-05', code('J20.9 Bronchite aiguë, sans précision (ICD10)')),
      visit('b', '2026-10-01', code('R78 Bronchite aiguë (CISP2)')), visit('b', '2026-12-22', code('R78 Bronchite aiguë (CISP2)')),
      visit('c', '2026-10-01', code('R78 Bronchite aiguë (CISP2)')),
      visit('homme', '2026-10-01', code('U71 Cystite (CISP2)')), visit('femme', '2026-10-01', code('U71 Cystite (CISP2)')),
    ],
    Prescription: [rx('a', '2026-10-05', { nom_produit: 'Moxifloxacine 400 mg' }), rx('b', '2026-10-02', { nom_produit: 'Amoxicilline 1 g' }), rx('femme', '2026-10-01', { nom_produit: 'Furadantine MC 100 mg' })],
  });
  const use = antibioticUse(data, { from: '2026-09-21', to: '2026-12-20' }, options);
  const of = (wanted) => { const { count, treated, first, quinolone } = use.find(({ infection }) => infection.code === wanted); return { count, treated, first, quinolone }; };
  assert.deepEqual(of('R78'), { count: 2, treated: 1, first: 0, quinolone: 1 }, 'un patient compte une fois, le bébé est hors cible, une ordonnance du lendemain ne compte pas');
  assert.equal(use.find(({ infection }) => infection.code === 'R78').cases.length, 3);
  assert.deepEqual(of('U71'), { count: 1, treated: 1, first: 1, quinolone: 0 });
});

test('les âges officiels de chaque infection donnent les groupes publiés', () => {
  const use = antibioticUse(records({ Patient: [] }), { from: '2026-09-21', to: '2026-12-20' }, options);
  assert.deepEqual(use.find(({ infection }) => infection.code === 'R74').byAge.map(({ age }) => age), ['moins de 1 an', '1 an', '2 à 17 ans', '18 à 64 ans', '65 ans et plus']);
  assert.equal(INFECTIONS.length, 7);
});

test('les totaux à télécharger ne désignent personne', () => {
  const data = records({ Patient: [patient('secret-id', '1960-01-01', { name: [{ family: 'Secret', given: ['Nom'] }] })], MedicalHistory: [coded('secret-id')], Consultation: [visit('secret-id', '2026-10-01', { diagnostic: 'x\nR78 Bronchite aiguë (CISP2)' })] });
  const period = { from: '2026-09-21', to: '2026-12-20' };
  const rows = [
    ...totalsOf(barometerOf('diabete'), { result: computeBarometer(barometerOf('diabete'), data, options) }),
    ...totalsOf(barometerOf('antibiotiques'), { use: antibioticUse(data, period, options), period }),
  ];
  assert.doesNotMatch(JSON.stringify(rows), /secret|1960/i);
  BAROMETERS.filter((b) => !b.population).forEach((b) => assert.equal(analysesOf(b), null));
});
