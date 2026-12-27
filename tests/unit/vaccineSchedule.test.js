import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarOf, CALENDARS, contentsOf, typeOf, VACCINES, vaccineTimeline } from '../../src/components/vaccinations/schedule.js';

const day = (text) => new Date(`${text}T12:00:00`);
const child = (birthDate, more) => ({ id: 'enfant', birthDate, address: [{ postalCode: '5000' }], ...more });
const dose = (vaccine_name, vaccination_date, more) => ({ vaccine_name, vaccination_date, ...more });
const at = (patient, records, today, calendar) => vaccineTimeline(patient, records, { today: day(today), ...(calendar && { calendar }) });
/** { 'HEXA-1': 'fait', … } */
const statuses = (...args) => Object.fromEntries(at(...args).steps.map((s) => [s.id, s.status]));
const find = (timeline, id) => timeline.steps.find((s) => s.id === id);

test('calendrier d’après le code postal, puis la langue à Bruxelles et sans adresse', () => {
  const of = (postalCode, langue, country) => calendarOf({ address: [{ postalCode, country }], langue });
  for (const code of ['1300', '4000', '4699', '4800', '5000', '7999', 'B-6000', ' 1420 ']) assert.equal(of(code), 'FWB', code);
  for (const code of ['1500', '2000', '3999', '8000', '9999', 'B 9000']) assert.equal(of(code), 'VL', code);
  for (const code of ['4700', '4780', '4799']) assert.equal(of(code), 'DG', code);
  assert.deepEqual([of('1000', 'nl'), of('1080', 'fr'), of('1000')], ['VL', 'FWB', 'FWB']);
  assert.deepEqual([calendarOf({ langue: 'nl' }), calendarOf({}), of('75001', 'fr'), of('abc', 'nl')], ['VL', 'FWB', 'FWB', 'VL']);
  assert.equal(of('9000', 'fr', 'FR'), 'FWB', 'un code postal étranger ne dit rien');
  assert.equal(of('9000', 'fr', 'Belgique'), 'VL');
});

test('noms et marques reconnus', () => {
  const has = (name, ...expected) => assert.deepEqual([...contentsOf({ vaccine_name: name })].sort(), expected.sort(), name);
  const [hexa, tetra] = [['dtp', 'polio', 'hib', 'hepb'], ['dtp', 'polio']];
  for (const name of ['Vaxelis', 'HEXYON', 'Infanrix Hexa', 'Infanrix-hexa', 'Hexavalent', 'Vaccin hexavalent', 'DTPa-VHB-IPV-Hib', 'DTPa-IPV-Hib-HBV']) has(name, ...hexa);
  for (const name of ['Infanrix-IPV', 'Tetravac', 'Boostrix Polio', 'Repevax', 'DTPa-IPV', 'Diphtérie, tétanos, coqueluche, polio']) assert.deepEqual(tetra.every((c) => contentsOf({ vaccine_name: name }).has(c)), true, name);
  has('Boostrix', 'dtp');
  has('Triaxis', 'dtp');
  has('Tedivax pro adulto', 'dt');
  has('Revaxis', 'dt', 'polio');
  has('Nimenrix', 'acwy');
  has('MenQuadfi', 'acwy');
  has('Méningocoque C', 'menc');
  has('NeisVac-C', 'menc');
  has('Bexsero', 'autre');
  has('Prevenar 13', 'pcv');
  has('Prevenar 20', 'pcv', 'pcv20');
  has('Capvaxive', 'pcv', 'pcv20');
  has('Pneumovax 23', 'ppsv');
  has('M-M-RVAXPRO', 'ror');
  has('Priorix', 'ror');
  has('RRO', 'ror');
  has('Gardasil 9', 'hpv');
  has('Rotarix', 'rota');
  has('RotaTeq', 'rota', 'rotateq');
  has('Alpharix-Tetra', 'grippe');
  has('Haemophilus influenzae type b', 'hib');
  has('Beyfortus', 'vrs');
  has('Shingrix', 'zona');
  has('Havrix 1440', 'autre');
  has('Vaccin du voyage');
  assert.ok(contentsOf({ vaccine_name: 'Twinrix' }).has('hepb'));
  assert.deepEqual([...contentsOf({ vaccine_name: 'Vaccin', vaccine_type: 'GRIPPE' })], ['grippe'], 'à défaut, le type');
});

test('le nom proposé à l’écran est relu comme le bon vaccin', () => {
  for (const { name, needs } of Object.values(VACCINES).filter((v) => v.needs)) {
    const contents = contentsOf({ vaccine_name: name });
    assert.ok(needs.every((c) => contents.has(c)), name);
  }
  for (const { brands } of Object.values(CALENDARS)) {
    for (const [vaccine, brand] of Object.entries(brands)) assert.ok(VACCINES[vaccine].needs.every((c) => contentsOf({ vaccine_name: brand }).has(c)), brand);
  }
  assert.deepEqual(['Vaxelis', 'Infanrix-IPV', 'Prevenar 13', 'Gardasil 9', 'Grippe', 'COVID-19', 'Nimenrix', 'RRO', 'Autre chose'].map(typeOf),
    ['HEPATITE_B', 'TETANOS', 'PNEUMOCOQUE', 'HPV', 'GRIPPE', 'COVID', 'AUTRE', 'AUTRE', 'AUTRE']);
});

test('nourrisson à jour en Wallonie-Bruxelles', () => {
  const birth = '2025-10-10';
  const records = [
    ...['Vaxelis', 'Prevenar 13', 'Rotarix'].map((v) => dose(v, '2025-12-08')),
    dose('Rotarix', '2026-01-05'),
    ...['Vaxelis', 'Prevenar 13'].map((v) => dose(v, '2026-02-03')),
    ...['Vaxelis', 'M-M-RVAXPRO'].map((v) => dose(v, '2026-10-12')),
  ];
  assert.deepEqual(statuses(child(birth), records, '2026-12-27'), {
    'HEXA-1': 'fait', 'PCV-1': 'fait', 'ROTA-1': 'fait', 'ROTA-2': 'fait', 'HEXA-2': 'fait', 'PCV-2': 'fait', 'HEXA-3': 'fait', 'RRO-1': 'fait',
    'PCV-3': 'avenir', 'ACWY-1': 'avenir', 'TETRA-1': 'avenir', 'RRO-2': 'avenir', 'HPV-1': 'avenir', 'HPV-2': 'avenir', 'DTPA-1': 'avenir', 'ACWY-2': 'avenir',
  });
  const vrs = (today, more = []) => statuses(child(birth), [...records, ...more], today)['VRS-1'];
  assert.deepEqual([vrs('2026-10-09'), vrs('2026-10-10')], ['verifier', undefined], 'VRS : jusqu’à un an, l’âge seul ne suffit pas');
  assert.equal(vrs('2026-10-09', [dose('Beyfortus', '2025-10-12')]), 'fait');
});

test('âges limites : la veille, le jour même, le dernier jour, le lendemain', () => {
  const birth = '2025-10-10';
  const first = [dose('Vaxelis', '2025-12-05'), dose('Prevenar 13', '2025-12-05'), dose('Vaxelis', '2026-02-02'), dose('Prevenar 13', '2026-02-02')];
  const rro = (today) => statuses(child(birth), first, today)['RRO-1'];
  assert.deepEqual(['2026-10-09', '2026-10-10', '2026-11-09', '2026-11-10'].map(rro), ['avenir', 'proposer', 'proposer', 'manque'], '12 mois');
  const { from, until } = find(at(child(birth), first, '2026-10-10'), 'TETRA-1');
  assert.deepEqual([from, until], ['2030-10-10', '2032-10-09'], '« 5-6 ans » : jusqu’à la veille des 7 ans');
  const { from: eight, until: end } = find(at(child(birth), [], '2025-11-01'), 'HEXA-1');
  assert.deepEqual([eight, end], ['2025-12-05', '2026-01-09'], '8 semaines');
});

test('une dose donnée trop tôt ne compte pas, et se vérifie', () => {
  const records = [dose('Vaxelis', '2025-12-05'), dose('Vaxelis', '2026-02-02'), dose('M-M-RVAXPRO', '2026-08-20')];
  const step = find(at(child('2025-10-10'), records, '2026-12-01'), 'RRO-1');
  assert.equal(step.status, 'verifier');
  assert.match(step.why, /avant l'âge minimum/);
});

test('ancien schéma en 3 + 1 doses : rien à reprocher, le rappel est reconnu', () => {
  const old = ['2024-03-10', '2024-04-07', '2024-05-05', '2025-04-10'].map((date) => dose('Hexyon', date));
  const result = statuses(child('2024-01-10'), old, '2026-12-27');
  assert.deepEqual([result['HEXA-1'], result['HEXA-2'], result['HEXA-3']], ['fait', 'fait', 'fait']);
  const flemish = statuses(child('2024-01-10', { address: [{ postalCode: '9000' }] }), old, '2026-12-27');
  assert.deepEqual([1, 2, 3, 4].map((n) => flemish[`HEXA-${n}`]), ['fait', 'fait', 'fait', 'fait']);
});

test('schéma de l’autre communauté : à vérifier, jamais « manque »', () => {
  const wallon = ['2024-03-10', '2024-05-05', '2025-01-10'].map((date) => dose('Vaxelis', date));
  const flemish = at(child('2024-01-10', { address: [{ postalCode: '9000' }] }), wallon, '2026-12-27');
  assert.equal(find(flemish, 'HEXA-3').status, 'verifier');
  assert.equal(find(flemish, 'HEXA-4').status, 'fait');
});

test('sans aucun vaccin encodé, le passé est à vérifier et non manquant', () => {
  const timeline = at(child('2018-03-01'), [], '2026-12-27');
  const past = timeline.steps.filter((s) => s.until < '2026-12-27');
  assert.deepEqual(past.map((s) => `${s.id} ${s.status}`), ['HEXA-1 verifier', 'HEXA-2 verifier', 'HEXA-3 verifier', 'RRO-1 verifier', 'TETRA-1 verifier'],
    'ni rotavirus ni pneumocoques : plus de rattrapage à cet âge');
  assert.equal(statuses(child('2026-10-25'), [], '2026-12-27')['HEXA-1'], 'proposer', 'à 9 semaines, c’est le moment');
});

test('nom non reconnu, date impossible ou nom trop vague : à vérifier', () => {
  const good = [dose('Vaxelis', '2025-12-05'), dose('Prevenar 13', '2025-12-05'), dose('Vaxelis', '2026-02-02'), dose('Prevenar 13', '2026-02-02')];
  const rro = (more) => find(at(child('2025-10-10'), [...good, ...more], '2026-12-27'), 'RRO-1');
  assert.equal(rro([]).status, 'manque');
  assert.equal(rro([dose('Vaccin mystère', '2026-10-12')]).status, 'verifier');
  assert.equal(rro([dose('Vaccin mystère', '2025-12-05')]).status, 'manque', 'donné bien avant l’âge : ce n’est pas lui');
  for (const date of ['2027-05-01', '2024-01-01', 'bientôt', undefined]) assert.equal(rro([dose('Priorix', date)]).status, 'verifier', String(date));
  assert.equal(rro([dose('Priorix', '2026-10-12', { deleted_at: '2026-10-13' })]).status, 'manque', 'une fiche effacée ne compte pas');
  assert.equal(rro([dose('Priorix', '2026-10-12T00:00:00.000Z')]).status, 'fait');
  const tetra = (name) => find(at(child('2019-01-10'), [dose('Hexyon', '2019-03-10'), dose(name, '2024-02-01')], '2026-12-27'), 'TETRA-1').status;
  assert.deepEqual(['Infanrix-IPV', 'Boostrix', 'Tétanos'].map(tetra), ['fait', 'verifier', 'verifier']);
});

test('le même vaccin encodé deux fois compte une fois', () => {
  const twice = [dose('Vaxelis', '2025-12-05'), dose('Hexavalent', '2025-12-06')];
  assert.equal(statuses(child('2025-10-10'), twice, '2026-03-20')['HEXA-2'], 'manque');
});

test('méningocoque : le vaccin C de 15 mois compte, celui de l’adolescent non', () => {
  const records = [dose('Hexyon', '2009-03-10'), dose('NeisVac-C', '2010-04-10')];
  const result = statuses(child('2009-01-10'), records, '2026-12-27');
  assert.equal(result['ACWY-1'], 'fait');
  assert.equal(result['ACWY-2'], 'manque');
});

test('HPV : garçons et filles, la 2e dose six mois après la première', () => {
  const base = [dose('Hexyon', '2013-03-10')];
  for (const gender of ['male', 'female']) {
    const before = at(child('2013-01-10', { gender }), base, '2026-12-27');
    assert.equal(find(before, 'HPV-1').status, 'proposer', gender);
    assert.equal(find(before, 'HPV-2'), undefined);
    const after = find(at(child('2013-01-10', { gender }), [...base, dose('Gardasil 9', '2026-09-20')], '2026-12-27'), 'HPV-2');
    assert.deepEqual([after.status, after.from], ['avenir', '2027-03-20']);
  }
});

test('Flandre : âge ou année d’école, le plus tôt des deux ; RRO selon l’année de naissance', () => {
  const flemish = (birth) => at(child(birth), [], '2026-12-27', 'VL');
  assert.equal(find(flemish('2020-03-01'), 'TETRA-1').from, '2026-03-01');
  assert.equal(find(flemish('2020-11-15'), 'TETRA-1').from, '2026-09-01');
  assert.equal(find(flemish('2020-11-15'), 'TETRA-1').until, '2027-08-31');
  assert.deepEqual(['2024-01-10', '2020-01-10', '2017-01-10'].map((birth) => find(flemish(birth), 'RRO-2').age), ['24 mois', '2e primaire', '4e primaire']);
  assert.equal(find(flemish('2010-01-10'), 'ACWY-2').isExtra, true, 'conseillé, hors du schéma de base flamand');
});

test('Communauté germanophone : par année d’école', () => {
  const timeline = at(child('2014-05-05', { address: [{ postalCode: '4700' }] }), [], '2026-12-27');
  assert.equal(timeline.calendar, 'DG');
  assert.deepEqual([find(timeline, 'HPV-1').from, find(timeline, 'HPV-1').until], ['2026-09-01', '2027-08-31']);
});

test('naissance inconnue ou future : aucune ligne du temps', () => {
  for (const birthDate of [undefined, '', 'x', '2027-01-01']) assert.equal(at({ birthDate }, [], '2026-12-27'), null);
});

test('la prématurité ne change rien au calcul : l’écran le dit', () => {
  const plain = statuses(child('2026-08-10'), [], '2026-12-27');
  assert.deepEqual(statuses(child('2026-08-10', { gestational_age: 30 }), [], '2026-12-27'), plain);
});

test('adulte : tétanos, diphtérie et coqueluche dès 25 ans, tous les 10 ans', () => {
  const adult = (birthDate, records = [], today = '2026-12-27') => find(at({ birthDate }, records, today), 'DTPA');
  assert.equal(adult('2001-12-28').status, 'avenir', '25 ans demain');
  assert.equal(adult('2001-12-27').status, 'proposer', '25 ans aujourd’hui');
  const born = '1970-01-01';
  assert.deepEqual([adult(born, [dose('Boostrix', '2016-12-28')]).status, adult(born, [dose('Boostrix', '2016-12-27')]).status], ['avenir', 'manque']);
  assert.equal(adult(born, [dose('Boostrix', '2010-01-01')]).doneAt, '2010-01-01');
  assert.equal(adult(born, [dose('Tedivax', '2022-01-01')]).status, 'verifier', 'sans coqueluche');
  assert.equal(adult(born, [dose('Tétanos', '2012-01-01')]).status, 'manque');
  assert.equal(adult(born, [dose('Vaccin mystère', '2020-01-01')]).status, 'verifier');
  assert.equal(adult(born, [dose('Boostrix', '2010-01-01', { next_dose_date: '2020-01-01' })]).hasOwnDate, true);
  assert.equal(adult('2008-12-27').status, 'avenir', '18 ans : calendrier des adultes');
});

test('grippe et COVID-19 dès 65 ans, une fois par saison', () => {
  const senior = (id, records, today, birthDate = '1950-05-05') => find(at({ birthDate }, records, today), id);
  assert.equal(senior('GRIPPE', [], '2026-12-27', '1961-12-28'), undefined, '65 ans demain');
  assert.equal(senior('GRIPPE', [], '2026-12-27', '1961-12-27').status, 'proposer');
  const seasons = ['2026-07-01', '2026-10-14', '2026-10-15', '2027-02-28', '2027-03-01'].map((today) => senior('GRIPPE', [], today).status);
  assert.deepEqual(seasons, ['avenir', 'avenir', 'proposer', 'proposer', 'avenir']);
  assert.equal(senior('GRIPPE', [dose('Efluelda', '2026-10-20')], '2027-01-15').status, 'fait');
  assert.equal(senior('GRIPPE', [dose('Vaxigrip', '2025-11-20')], '2026-12-27').status, 'proposer', 'celui de l’hiver passé');
  assert.equal(senior('COVID', [dose('Comirnaty', '2026-10-02')], '2026-12-27').status, 'fait');
});

test('pneumocoques, zona et VRS des plus âgés', () => {
  const senior = (id, records, birthDate = '1950-05-05') => find(at({ birthDate }, records, '2026-12-27'), id);
  assert.equal(senior('PCV', [dose('Prevenar 20', '2024-01-01')]).status, 'fait');
  assert.equal(senior('PCV', [dose('Pneumovax 23', '2018-01-01')]).status, 'verifier');
  assert.equal(senior('ZONA', [dose('Shingrix', '2025-01-01')]).why, 'Une dose encodée sur deux.');
  assert.equal(senior('ZONA', [dose('Shingrix', '2025-01-01'), dose('Shingrix', '2025-03-05')]).status, 'fait');
  assert.equal(senior('ZONA', [dose('Zostavax', '2015-01-01')]).status, 'verifier');
  assert.equal(senior('VRS', [], '1960-01-01'), undefined);
  assert.equal(senior('VRS', [dose('Arexvy', '2024-10-01')]).status, 'fait');
});
