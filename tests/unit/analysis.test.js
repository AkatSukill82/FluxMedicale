import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canShowTrend, CRITERIA, describe, describeLines, entitiesFor, FIELDS, indexData, isLab, isValidCriterion, rangeOf, runAnalysis, SOURCES, split, trendOf } from '../../src/components/analysis/criteria.js';
import { headline, hiddenGroups } from '../../src/components/analysis/analysisPdf.js';
import { MODELS } from '../../src/components/analysis/models.js';
import { isDrug, isVaccine, problemFinder } from '../../src/components/analysis/vocabulary.js';
import { readFileSync } from 'node:fs';

const AT = '2026-12-24';
const user = { id: 'u1', email: 'medecin@test', cabinet_id: 'c1', cabinet_membre: 'oui' };
const patient = (id, birthDate, more = {}) => ({ id, birthDate, gender: 'female', created_by: user.email, cabinet_id: 'c1', statut: 'Actif', ...more });
const run = (analysis, patients, data = {}, at = AT) => runAnalysis(analysis, patients, indexData(data), { user, at });
const ids = (list) => list.map(({ patient: p }) => p.id);
const age65 = [[{ type: 'age', min: 65 }]];

test('compte les vaccinés parmi les 65 ans et plus, le jour des 65 ans compris', () => {
  const patients = [patient('a', '1961-12-24'), patient('b', '1961-12-25'), patient('c', '1950-01-01'), patient('d', '')];
  const Vaccination = [
    { patient_id: 'a', vaccine_name: 'Alpharix 2026-2027', vaccine_type: 'AUTRE', vaccination_date: '2026-10-05' },
    { patient_id: 'c', vaccine_name: 'Grippe (Influenza)', vaccine_type: 'GRIPPE', vaccination_date: '2026-08-31' },
  ];
  const result = run({ population: age65, indicator: [[{ type: 'vaccine', vaccine: 'GRIPPE', period: { when: 'season' } }]] }, patients, { Vaccination });
  assert.deepEqual(ids(result.population), ['a', 'c']);
  assert.deepEqual(ids(result.yes), ['a'], 'un vaccin de la saison précédente ne compte pas');
  assert.equal(result.no[0].why[0], 'Grippe (Influenza), le 31/08/2026', 'on montre quand même le dernier vaccin');
  assert.equal(result.left.unknownAge, 1);
});

test('une fiche retirée ou datée du futur ne compte pas', () => {
  const Vaccination = [
    { patient_id: 'a', vaccine_name: 'Zona', vaccination_date: '2025-01-01', deleted_at: '2025-02-01' },
    { patient_id: 'b', vaccine_name: 'Shingrix', vaccination_date: '2027-01-01' },
  ];
  const result = run({ population: [], indicator: [[{ type: 'vaccine', vaccine: 'ZONA' }]] }, [patient('a', '1950-01-01'), patient('b', '1950-01-01')], { Vaccination });
  assert.equal(result.yes.length, 0);
});

test('ne compte ni les décédés, ni les inactifs, ni ceux qui refusent les statistiques', () => {
  const patients = [
    patient('a', '1950-01-01'), patient('mort', '1950-01-01', { statut: 'Décédé' }), patient('parti', '1950-01-01', { statut: 'Inactif' }),
    patient('refus', '1950-01-01', { objections: [{ subject: 'Statistiques et recherche' }] }), patient('limite', '1950-01-01', { processing_restricted: true }),
  ];
  const result = run({ population: age65, indicator: [] }, patients);
  assert.deepEqual(ids(result.population), ['a']);
  assert.deepEqual([result.left.objection, result.left.inactive, result.left.unknownAge], [2, 1, 0]);
});

test('« mes patients » et le cabinet : un dossier d\'un autre cabinet ne se mélange pas', () => {
  const patients = [patient('mien', '1950-01-01'), patient('collegue', '1950-01-01', { created_by: 'autre@test', cabinet_id: 'c1' }), patient('ailleurs', '1950-01-01', { created_by: 'x@test', cabinet_id: 'c2' })];
  assert.deepEqual(ids(run({ scope: 'mine', population: [] }, patients).population), ['mien']);
  assert.deepEqual(ids(run({ scope: 'practice', population: [] }, patients).population), ['mien', 'collegue']);
});

test('les lignes sont reliées par « et », les critères d\'une ligne par « ou »', () => {
  const patients = [patient('a', '1950-01-01', { antecedents_medicaux: 'HTA' }), patient('b', '1950-01-01', { antecedents_medicaux: 'Diabète type 2' }), patient('c', '1990-01-01', { antecedents_medicaux: 'HTA' }), patient('d', '1950-01-01')];
  const analysis = { population: [...age65, [{ type: 'problem', text: 'Diabète' }, { type: 'problem', text: 'Hypertension artérielle' }]] };
  assert.deepEqual(ids(run(analysis, patients).population), ['a', 'b']);
  assert.equal(describeLines(analysis.population, AT), '65 ans et plus, et antécédent « Diabète » ou antécédent « Hypertension artérielle »');
});

test('retrouve une maladie sous ses autres noms, sans se tromper de sens', () => {
  const find = (query, text, code) => problemFinder(query)(text, code);
  for (const text of ['Diabète de type 2', 'diabétique', 'HTA, diabète', 'DT2', 'Diabète type 2 sans complication', 'Diabète non insulino-dépendant', 'Hypertension et diabète']) assert.ok(find('Diabète', text), text);
  for (const text of ['Pas de diabète', 'Père diabétique', 'Suspicion de diabète', 'Prédiabète', 'pré-diabète', 'Diabète gestationnel', 'Diabète insipide', 'Diabète exclu', 'Diabète chez la mère', "Pas d'HTA ni diabète"]) assert.equal(find('Diabète', text), null, text);
  assert.ok(find('Diabète', 'Suivi métabolique', 'E11.9'));
  assert.ok(find('Hypertension artérielle', 'HTA traitée'));
  assert.equal(find('Hypertension artérielle', 'Hypertension artérielle pulmonaire'), null);
  assert.ok(find('Maladie coronarienne ou infarctus', 'Infarctus du myocarde 2015'));
  assert.equal(find('Maladie coronarienne ou infarctus', 'Infarctus cérébral'), null);
  assert.ok(find('Fibrillation auriculaire', 'ACFA'));
  // Une maladie hors de la liste : tous les mots, avec leurs terminaisons courantes.
  assert.ok(find('psoriasis', 'Psoriasis en plaques'));
  assert.ok(find('goutte', 'Goutte (2019)'));
  assert.equal(find('maladie de crohn', 'maladie cœliaque'), null);
  assert.ok(find('J45', 'Bronches', 'J45.0'), 'par le code');
});

test('un antécédent familial ou une maladie chronique terminée ne compte pas', () => {
  const MedicalHistory = [
    { patient_id: 'a', type: 'antecedent_familial', title: 'Diabète' }, { patient_id: 'b', type: 'maladie_chronique', title: 'Asthme', is_active: false },
    { patient_id: 'c', type: 'maladie_chronique', title: 'Asthme allergique' }, { patient_id: 'd', type: 'chirurgie', title: 'Appendicectomie' },
  ];
  const patients = ['a', 'b', 'c', 'd'].map((id) => patient(id, '1980-01-01'));
  const having = (text) => ids(run({ population: [[{ type: 'problem', text }]] }, patients, { MedicalHistory }).population);
  assert.deepEqual(having('Diabète'), []);
  assert.deepEqual(having('Asthme'), ['c']);
  assert.deepEqual(having('appendicectomie'), ['d']);
});

test('reconnaît vaccins et médicaments par leur marque', () => {
  assert.ok(isVaccine({ vaccine_name: 'Prevenar 20' }, 'PNEUMOCOQUE'));
  assert.ok(isVaccine({ vaccine_name: 'Boostrix' }, 'TETANOS') && isVaccine({ vaccine_name: 'Boostrix' }, 'COQUELUCHE'));
  assert.ok(!isVaccine({ vaccine_name: 'Havrix' }, 'HEPATITE_B') && isVaccine({ vaccine_name: 'Twinrix' }, 'HEPATITE_B'));
  assert.ok(isVaccine({ vaccine_name: 'Stamaril' }, 'AUTRE', 'stamaril') && !isVaccine({ vaccine_name: 'Stamaril' }, 'AUTRE', ''));
  assert.ok(isDrug('Eliquis 5 mg', 'anticoagulant') && isDrug({ nom_produit: 'Clexane 40 mg' }, 'anticoagulant') && !isDrug('Asaflow 80 mg', 'anticoagulant'));
  assert.ok(isDrug('Jardiance 10 mg', 'antidiabetique') && isDrug('Xarelto 20 mg', 'nom', 'rivaroxaban') && !isDrug('Xarelto 20 mg', 'nom', ''));
});

test('médicament en cours : ni une cure terminée, ni une ordonnance annulée ; deux marques comptent pour une', () => {
  const Prescription = [
    { patient_id: 'a', date_prescription: '2026-12-20', medicaments: [{ nom_produit: 'Ibuprofène 400 mg', duree_traitement: '10 jours' }] },
    { patient_id: 'b', date_prescription: '2026-11-01', medicaments: [{ nom_produit: 'Ibuprofène 400 mg', duree_traitement: '5 jours' }] },
    { patient_id: 'c', date_prescription: '2026-12-20', statut_recip_e: 'Annulé', medicaments: [{ nom_produit: 'Ibuprofène 400 mg' }] },
  ];
  const patients = ['a', 'b', 'c'].map((id) => patient(id, '1980-01-01', { medicaments_actuels: id === 'a' ? 'Eliquis 5 mg, Brufen 400 mg' : 'Eliquis 5 mg' }));
  const analysis = { population: [[{ type: 'drug', family: 'anticoagulant' }]], indicator: [[{ type: 'drug', family: 'ains' }]] };
  assert.deepEqual(ids(run(analysis, patients, { Prescription }).yes), ['a']);
  const [counted] = run({ population: [[{ type: 'drugCount', min: 2 }]] }, patients, { Prescription }).population;
  assert.match(counted.why[0], /^2 médicaments/);
  const period = { when: 'last', count: 3, unit: 'months' };
  assert.deepEqual(ids(run({ population: [[{ type: 'drug', family: 'ains', period }]] }, patients, { Prescription }).population), ['a', 'b']);
});

test('labo : la dernière valeur de la période, dans la bonne unité', () => {
  const lab = (patient_id, sample_date, value, unit = '%', name = 'HbA1c') => ({ patient_id, sample_date, results: [{ name, value, unit }] });
  const LabResult = [lab('a', '2026-10-01', '6,4'), lab('a', '2026-01-01', '9'), lab('b', '2026-11-01', '8,1', '%', 'Hémoglobine glyquée (HbA1c)'), lab('c', '2026-11-01', '65', 'mmol/mol'), lab('d', '2024-01-01', '8')];
  const patients = ['a', 'b', 'c', 'd', 'e'].map((id) => patient(id, '1960-01-01'));
  const period = { when: 'last', count: 12, unit: 'months' };
  const high = run({ population: [], indicator: [[{ type: 'lab', name: 'HbA1c', unit: '%', op: 'above', value: 7, period }]] }, patients, { LabResult });
  assert.deepEqual(ids(high.yes), ['b']);
  assert.deepEqual(high.no.filter((x) => x.missing).map((x) => x.patient.id), ['c', 'd', 'e'], 'sans valeur : ni oui ni non');
  assert.deepEqual(ids(run({ population: [], indicator: [[{ type: 'lab', name: 'HbA1c', op: 'done', period }]] }, patients, { LabResult }).yes), ['a', 'b', 'c']);
  assert.ok(isLab({ name: 'LDL-cholestérol' }, 'Cholestérol LDL') && !isLab({ name: 'Cholestérol total' }, 'Cholestérol LDL') && !isLab({ name: 'Créatinine urinaire' }, 'Créatinine'));
});

test('mesure de base et mesure créée par le médecin', () => {
  const VitalSigns = [{ patient_id: 'a', measured_at: '2026-12-01T09:00:00Z', systolic_bp: 150, own_values: [{ measure_id: 'm1', name: 'Tour de taille', unit: 'cm', value: 104 }] }, { patient_id: 'b', measured_at: '2026-12-01T09:00:00Z', systolic_bp: 120 }];
  const patients = [patient('a', '1960-01-01'), patient('b', '1960-01-01')];
  const having = (c) => ids(run({ population: [[{ type: 'measure', op: 'above', ...c }]] }, patients, { VitalSigns }).population);
  assert.deepEqual(having({ key: 'base:systolic', name: 'Tension maximum', value: 140 }), ['a']);
  assert.deepEqual(having({ key: 'tour de taille|cm', name: 'Tour de taille', value: 100 }), ['a']);
});

test('pas vus depuis 2 ans, sans DMG', () => {
  const Consultation = [{ patient_id: 'a', date_consultation: '2026-01-10T10:00:00Z' }, { patient_id: 'b', date_consultation: '2023-01-10T10:00:00Z' }];
  const patients = [patient('a', '1960-01-01', { dmg_au_cabinet: true }), patient('b', '1960-01-01'), patient('c', '1960-01-01', { dmg_au_cabinet: false })];
  const visit = { type: 'visit', min: 1, not: true, period: { when: 'last', count: 2, unit: 'years' } };
  assert.deepEqual(ids(run({ population: [[visit]] }, patients, { Consultation }).population), ['b', 'c']);
  assert.deepEqual(ids(run({ population: [[{ type: 'dmg', not: true }]] }, patients, { DMG: [{ patient_id: 'b', statut: 'ACTIF' }, { patient_id: 'c', statut: 'ACTIF' }] }).population), ['c'], 'ce que le médecin a noté passe avant');
});

test('âge inconnu : ni « 65 ans et plus », ni « pas 65 ans et plus »', () => {
  const result = run({ population: [[{ type: 'age', min: 65, not: true }]] }, [patient('a', ''), patient('b', '2000-01-01')]);
  assert.deepEqual(ids(result.population), ['b']);
  assert.equal(result.left.unknownAge, 1);
});

test('périodes', () => {
  assert.deepEqual(rangeOf({ when: 'season' }, '2026-08-31'), ['2025-09-01', '2026-08-31']);
  assert.deepEqual(rangeOf({ when: 'season' }, '2026-09-01'), ['2026-09-01', '2026-09-01']);
  assert.deepEqual(rangeOf({ when: 'last', count: 6, unit: 'months' }, '2026-08-31'), ['2026-02-28', '2026-08-31']);
  assert.deepEqual(rangeOf({ when: 'between', from: '2026-01-01', to: '2027-01-01' }, AT), ['2026-01-01', AT]);
  assert.equal(isValidCriterion({ type: 'vaccine', vaccine: 'ZONA', period: { when: 'between', from: '2026-02-01', to: '2026-01-01' } }), false);
  assert.equal(isValidCriterion({ type: 'age', min: 70, max: 60 }), false);
  assert.equal(isValidCriterion({ type: 'inconnu' }), false);
});

test('évolution : les mêmes patients, à la fin de chaque mois', () => {
  const Vaccination = [{ patient_id: 'a', vaccine_name: 'Grippe', vaccination_date: '2026-10-15' }, { patient_id: 'b', vaccine_name: 'Grippe', vaccination_date: '2026-11-15' }];
  const analysis = { population: age65, indicator: [[{ type: 'vaccine', vaccine: 'GRIPPE', period: { when: 'season' } }]] };
  const patients = ['a', 'b', 'c'].map((id) => patient(id, '1950-01-01'));
  const index = indexData({ Vaccination });
  const { population } = runAnalysis(analysis, patients, index, { user, at: AT });
  const trend = trendOf(analysis, population, index, { at: AT });
  assert.equal(trend.length, 12);
  assert.deepEqual(trend.slice(-4).map(({ day, count }) => [day, count]), [['2026-09-30', 0], ['2026-10-31', 1], ['2026-11-30', 2], [AT, 2]]);
  assert.ok(canShowTrend(analysis));
  assert.ok(!canShowTrend({ indicator: [[{ type: 'problem', text: 'Diabète' }]] }), 'un antécédent sans date ne permet pas de remonter le temps');
});

test('répartition : tranches d\'âge dans leur ordre, le reste du plus grand au plus petit', () => {
  const patients = [patient('a', '1940-01-01', { mutuelle: 'Solidaris' }), patient('b', '1990-01-01', { mutuelle: 'solidaris' }), patient('c', '1990-01-01', { gender: 'male' })];
  const result = run({ population: [], indicator: [[{ type: 'gender', value: 'male' }]] }, patients);
  assert.deepEqual(split(result, 'age', AT), [{ name: '18 à 44 ans', total: 2, count: 1 }, { name: '75 ans et plus', total: 1, count: 0 }]);
  assert.deepEqual(split(result, 'insurer', AT).map((g) => [g.name, g.total]), [['Solidaris', 2], ['Non notée', 1]]);
});

test('chaque modèle est valable, se lit en français et ne lit que des champs du schéma', () => {
  const schema = (name) => JSON.parse(readFileSync(new URL(`../../base44/entities/${name}.jsonc`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  for (const { list } of MODELS) {
    for (const model of list) {
      const criteria = [...model.population, ...model.indicator].flat();
      assert.ok(criteria.length && criteria.every(isValidCriterion), model.name);
      criteria.forEach((c) => assert.doesNotMatch(describe(c, AT), /undefined|null|NaN/, model.name));
      entitiesFor(model).forEach((entity) => assert.ok(FIELDS[entity], entity));
      assert.doesNotThrow(() => run(model, [patient('a', '1950-01-01')]));
    }
  }
  const automatic = ['id', 'created_by', 'created_by_id', 'created_date'];
  Object.entries(FIELDS).forEach(([entity, fields]) => fields.filter((f) => !automatic.includes(f)).forEach((field) => assert.ok(schema(SOURCES[entity] || entity).properties[field], `${entity}.${field}`)));
  Object.entries(CRITERIA).forEach(([type, kind]) => kind.reads.forEach((entity) => assert.ok(FIELDS[entity], `${type} lit ${entity}`)));
});

test('le PDF cache les petits groupes, et celui qui permettrait de les retrouver par soustraction', () => {
  const names = (groups, hasIndicator) => [...hiddenGroups(groups, hasIndicator)].map((g) => g.name).sort();
  const g = (name, count, total) => ({ name, count, total });
  assert.deepEqual(names([g('a', 20, 40), g('b', 30, 90)], true), []);
  assert.deepEqual(names([g('a', 2, 40), g('b', 30, 90), g('c', 10, 60)], true), ['a', 'c'], 'le plus petit des autres est caché aussi');
  assert.deepEqual(names([g('a', 38, 40), g('b', 1, 90), g('c', 10, 60)], true), ['a', 'b'], 'presque tous désigne aussi les autres');
  assert.deepEqual(names([g('a', 0, 3), g('b', 0, 90)], false), ['a', 'b']);
});

test('l\'administrateur ne compte ni les autres cabinets, ni les patients qui refusent le partage', () => {
  const other = { created_by: 'autre@test', created_by_id: 'u2' };
  const patients = [
    patient('mien', '1950-01-01'), patient('collegue', '1950-01-01', other),
    patient('refus', '1950-01-01', { ...other, cabinet_id: '' }), patient('ancien', '1950-01-01', { ...other, cabinet_id: undefined }), patient('ailleurs', '1950-01-01', { ...other, cabinet_id: 'c2' }),
    patient('confie', '1950-01-01', { ...other, cabinet_id: '', partage_medecin_id: 'u1' }),
  ];
  const count = (who) => runAnalysis({ scope: 'practice', population: [], indicator: [] }, patients, indexData({}), { user: { ...user, role: 'admin', ...who }, at: AT });
  assert.deepEqual(ids(count({}).population), ['mien', 'collegue', 'confie']);
  assert.equal(count({}).left.elsewhere, 3, 'et on le dit');
  assert.deepEqual(ids(count({ cabinet_id: '', cabinet_membre: '' }).population), ['mien', 'confie'], 'sans cabinet : les siens');
});

test('les dossiers créés par le secrétariat sont signalés dans « mes patients »', () => {
  const patients = [patient('mien', '1950-01-01'), patient('secretariat', '1950-01-01', { created_by: 'accueil@test' }), patient('collegue', '1950-01-01', { created_by: 'autre@test' })];
  const { population, left } = runAnalysis({ scope: 'mine', population: [], indicator: [] }, patients, indexData({}), { user, at: AT, doctors: [user.email, 'autre@test'] });
  assert.deepEqual(ids(population), ['mien']);
  assert.equal(left.noDoctor, 1);
});

test('le cholestérol total n\'est ni le HDL, ni le LDL, ni un rapport', () => {
  const is = (name, wanted) => isLab({ name }, wanted);
  for (const name of ['Cholestérol total', 'Cholestérol', 'Cholestérol total (sérum)']) assert.ok(is(name, 'Cholestérol total'), name);
  for (const name of ['Cholestérol HDL', 'HDL-cholestérol', 'Cholestérol LDL calculé', 'Cholestérol non-HDL', 'Rapport cholestérol total/HDL', 'Cholestérol total/HDL']) assert.equal(is(name, 'Cholestérol total'), false, name);
  assert.ok(is('Cholestérol LDL calculé', 'LDL'));
  assert.equal(is('Non-HDL cholestérol', 'Cholestérol HDL'), false);
  assert.equal(is('PSA libre/PSA total', 'PSA total'), false);
  assert.ok(is('Hémoglobine glyquée (HbA1c)', 'HbA1c'));
  const results = [['Cholestérol HDL', 55], ['Cholestérol LDL', 170], ['Cholestérol total', 260]].map(([name, value]) => ({ name, value: String(value), numeric_value: value, unit: 'mg/dL' }));
  const above = { population: [], indicator: [[{ type: 'lab', name: 'Cholestérol total', unit: 'mg/dL', op: 'above', value: 200 }]] };
  assert.equal(run(above, [patient('a', '1950-01-01')], { LabResult: [{ patient_id: 'a', sample_date: '2026-12-01', results }] }).yes.length, 1);
});

test('chaque médicament suit sa propre durée', () => {
  const prescribed = (...list) => ({ Prescription: [{ patient_id: 'a', date_prescription: '2026-12-01', medicaments: list.map(([nom_produit, duree_traitement]) => ({ nom_produit, duree_traitement })) }] });
  const takes = (family, data) => run({ population: [], indicator: [[{ type: 'drug', family, period: null }]] }, [patient('a', '1950-01-01')], data).yes.length === 1;
  const both = prescribed(['Amoxicilline 500 mg', '7 jours'], ['Bisoprolol 5 mg', '3 mois']);
  assert.equal(takes('antibiotique', both), false, 'la cure est finie');
  assert.ok(takes('betabloquant', both));
  assert.ok(takes('anticoagulant', prescribed(['Amoxicilline 500 mg', '7 jours'], ['Eliquis 5 mg', ''])), 'sans durée, il continue');
});

test('deux médicaments qui commencent par le même mot comptent pour deux', () => {
  const medicaments = ['Vitamine D 800 UI', 'Vitamine B12', 'Acide folique 4 mg', 'Acide ursodésoxycholique', 'Bisoprolol 5 mg', 'Vitamine D'].map((nom_produit) => ({ nom_produit }));
  const { yes } = run({ population: [], indicator: [[{ type: 'drugCount', min: 5 }]] }, [patient('a', '1950-01-01')], { Prescription: [{ patient_id: 'a', date_prescription: '2026-12-01', medicaments }] });
  assert.match(yes[0].why[0], /^5 médicaments/);
});

test('ni une hypothèse, ni un brouillon ne sont un diagnostic posé', () => {
  const Consultation = [
    { patient_id: 'a', date_consultation: '2026-12-01T10:00:00Z', statut: 'Completee', diagnostic: 'Bronchite aiguë\nDiagnostic différentiel : pneumonie,\nembolie pulmonaire\nJ20.9 Bronchite aiguë (CIM-10)' },
    { patient_id: 'b', date_consultation: '2026-12-01T10:00:00Z', statut: 'Brouillon', diagnostic: 'Pneumonie' },
  ];
  const found = (criterion) => ids(run({ population: [], indicator: [[criterion]] }, [patient('a', '1950-01-01'), patient('b', '1950-01-01')], { Consultation }).yes);
  assert.deepEqual(found({ type: 'diagnosis', text: 'Pneumonie' }), []);
  assert.deepEqual(found({ type: 'diagnosis', text: 'Embolie pulmonaire' }), []);
  assert.deepEqual(found({ type: 'diagnosis', text: 'Bronchite' }), ['a']);
  assert.deepEqual(found({ type: 'visit', min: 1 }), ['a']);
});

test('fibrillation, familles et réponses négatives', () => {
  const find = (query, text) => problemFinder(query)(text);
  for (const text of ['FA paroxystique', 'FA permanente', 'FA', 'HTA, FA']) assert.ok(find('Fibrillation auriculaire', text), text);
  for (const text of ['Antécédents familiaux : diabète, HTA', 'Père : diabète, HTA', "Pas d'HTA, de diabète ni d'asthme", 'Diabète : non', 'Diabète : négatif']) assert.equal(find('Diabète', text), null, text);
  assert.equal(find('Hypertension artérielle', 'Antécédents familiaux : diabète, HTA'), null);
  assert.equal(find('Asthme', "Pas d'HTA, de diabète ni d'asthme"), null);
  assert.ok(find('Hypertension artérielle', 'Pas de diabète, HTA traitée'), 'la négation ne vaut que pour ce qu\'elle nie');
  assert.ok(find('Diabète', 'Diabète : non insulino-dépendant'));
  assert.ok(find('Hypercholestérolémie', 'Hypercholestérolémie familiale'));
});

test('Haemophilus influenzae n\'est pas la grippe', () => {
  assert.equal(isVaccine({ vaccine_name: 'Vaccin : Haemophilus influenzae b', vaccine_type: 'AUTRE' }, 'GRIPPE'), false);
  for (const vaccine_name of ['Vaccin antigrippal', 'Influenza 2026', 'Anti-grippe', 'Influenza']) assert.ok(isVaccine({ vaccine_name }, 'GRIPPE'), vaccine_name);
});

test('deux mesures le même jour : la dernière prise compte', () => {
  const VitalSigns = [{ id: 'v1', patient_id: 'a', measured_at: '2026-12-01T09:00:00Z', systolic_bp: 165 }, { id: 'v2', patient_id: 'a', measured_at: '2026-12-01T09:20:00Z', systolic_bp: 132 }];
  const { yes, no } = run({ population: [], indicator: [[{ type: 'measure', key: 'base:systolic', name: 'Tension maximum', unit: 'mmHg', op: 'above', value: 140 }]] }, [patient('a', '1950-01-01')], { VitalSigns });
  assert.equal(yes.length, 0);
  assert.match(no[0].why[0], /132/);
});

test('une patiente non concernée par un dépistage n\'est ni « oui » ni « non »', () => {
  const Screening = [{ patient_id: 'a', program: 'SEIN', status: 'NON_CONCERNE', created_date: '2026-01-01' }, { patient_id: 'b', program: 'SEIN', status: 'FAIT', done_at: '2026-01-01' }];
  const result = run({ population: [], indicator: [[{ type: 'screening', program: 'SEIN' }]] }, [patient('a', '1970-01-01'), patient('b', '1970-01-01'), patient('c', '1970-01-01')], { Screening });
  assert.deepEqual([ids(result.population), ids(result.yes), ids(result.no), result.left.exempt], [['b', 'c'], ['b'], ['c'], 1]);
});

test('le chiffre principal du PDF ne désigne personne', () => {
  assert.equal(headline(1, 2, true), 'Moins de 5 patients');
  assert.equal(headline(3, 40, true), 'Moins de 5 sur 40 patients');
  assert.equal(headline(38, 40, true), 'Plus de 35 sur 40 patients');
  assert.equal(headline(12, 40, true), '12 sur 40 patients, 30 %');
  assert.equal(headline(0, 3, false), 'Moins de 5 patients');
  assert.equal(headline(0, 0, false), 'Aucun patient');
});
