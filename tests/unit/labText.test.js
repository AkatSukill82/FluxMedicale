import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseImport } from '../../src/components/import/parse/index.js';
import { labKind, readNorms, restoreAccents } from '../../src/components/import/parse/labText.js';
import { file, nissOf, TODAY } from './importFixtures.js';

const niss = nissOf('010203', 12);
/** Message inventé, avec tout ce qu'un laboratoire peut y écrire. */
const healthOne = ({ order = 'D77', person = 'Essai\\Ann\\V\\03021901', number = niss, state = 'C', more = [] } = {}) => [
  `A1\\${order}\\LABO DU PARC\\`, `A2\\${order}\\${person}\\`, `A3\\${order}\\Rue Fictive 1\\4000\\Liège\\`, `A4\\${order}\\11111111111\\15052024\\0815\\${state}\\`, `A5\\${order}\\\\${number}\\`,
  `L1\\${order}\\GLU\\Glucose\\70 - 100\\mg/dL\\+\\126\\`, `L1\\${order}\\K\\Potassium\\3,5 -5,1\\mmol/L\\\\4,2\\`, `L1\\${order}\\GFR\\eGFR\\>60\\mL/min\\\\<15\\`,
  `L1\\${order}\\CUL\\Culture\\\\\\*\\E. coli\\`, `L1\\${order}\\CUL\\\\sensible à tout\\`, `L1\\${order}\\HEM\\HEMATOLOGIE\\\\\\\\\\`,
  `L2\\${order}\\COM\\\\\\\\\\Prélèvement à jeun.\\`, ...more, 'END',
].join('\r\n');
const medidoc = (patient, blocks) => ['1/02345/67/890', 'LABO DE LA GARE', 'RUE FICTIVE 2', '5000   NAMUR', '081/00.00.00', '', '20240515', '1/11111/11/111', 'DOCTEUR               FICTIF', ...patient, ...blocks, '#A/', '#/'].join('\r\n');
const block = ['#Rb', 'BACTERIOLOGIE', '  Culture        négative', '#R/'];
const read = (content, name = 'labo.txt') => parseImport([file(content, name)], { today: TODAY });

test('HealthOne : patient, laboratoire, demande et valeurs', async () => {
  const { patients: [patient], problems, patients } = await read(healthOne());
  assert.deepEqual([patients.length, problems, patient.warnings, patient.format], [1, [], [], 'HealthOne']);
  assert.deepEqual([patient.identity.family, patient.identity.given, patient.identity.birthDate, patient.identity.gender, patient.identity.niss], ['Essai', ['Ann'], '1901-02-03', 'female', niss]);
  const [lab] = patient.labs;
  assert.deepEqual([lab.laboratory_name, lab.order_number, lab.status, lab.has_abnormal, new Date(lab.sample_date).getHours()], ['LABO DU PARC', 'D77', 'complete', true, 8]);
  assert.deepEqual(lab.results.map(({ name, value, flag }) => [name, value, flag]), [['Glucose', '126', 'high'], ['Potassium', '4,2', 'normal'], ['eGFR', '<15', 'low'], ['Culture', 'E. coli\nsensible à tout', 'abnormal']]);
  assert.deepEqual([lab.results[1].reference_low, lab.results[1].reference_high, lab.results[1].numeric_value, lab.results[1].unit], [3.5, 5.1, 4.2, 'mmol/L']);
  assert.equal(lab.notes, 'Prélèvement à jeun.\nSans valeur dans le message : HEMATOLOGIE');
  assert.match(lab.raw_message, /^A1\\D77/);
});

test('HealthOne : plusieurs patients, un rapport partiel, et la variante à chiffres', async () => {
  const bob = healthOne({ order: 'D78', person: 'Autre\\Bob\\M\\04051980', number: '', state: 'P' });
  const { patients } = await read(`${healthOne()}\r\n${bob}`);
  assert.deepEqual(patients.map(({ identity, labs }) => [identity.given[0], labs.length, labs[0].status]), [['Ann', 1, 'complete'], ['Bob', 1, 'partial']]);
  const old = ['S1LABO DU PARC\\', 'S2Essai\\Ann\\V\\03021901\\', 'S5\\15/05/2024\\0815\\C\\', 'R1GLU\\Glucose\\70\\100\\mg/dL\\126\\'].map((line) => `000199 ${line}`).join('\n');
  const { patients: [patient] } = await read(old);
  assert.deepEqual([patient.identity.birthDate, patient.labs[0].laboratory_name, patient.labs[0].order_number, patient.labs[0].results[0]], ['1901-02-03', 'LABO DU PARC', '99',
    { name: 'Glucose', value: '126', code: 'GLU', unit: 'mg/dL', numeric_value: 126, reference_low: 70, reference_high: 100, reference_range: '70 - 100', flag: 'high' }]);
});

test('ce qui n’est pas compris reste lisible, et une ligne d’une autre demande n’entre pas dans les valeurs', async () => {
  const { patients: [patient] } = await read(healthOne({ more: ['L9\\D77\\inconnu\\', 'L1\\D99\\NA\\Sodium\\\\mmol/L\\\\120\\'] }));
  assert.ok(!patient.labs[0].results.some(({ name }) => name === 'Sodium'));
  assert.match(patient.labs[0].notes, /Lignes non reconnues :\nL9\\D77\\inconnu\\\nL1\\D99/);
  assert.match(patient.warnings.join(), /autre numéro de demande/);
  const undated = await read(healthOne().replace('15052024', '99999999'));
  assert.deepEqual([undated.patients[0].labs.length, undated.patients[0].documents[0].document_type], [0, 'resultat_labo']);
  assert.match(undated.patients[0].warnings.join(), /date du résultat est absente/);
});

test('un numéro national faux ou une naissance contraire se voit', async () => {
  const wrong = await read(healthOne({ number: '01020301200' }));
  assert.deepEqual([wrong.patients[0].identity.niss, /numéro national/.test(wrong.patients[0].warnings.join())], [null, true]);
  const child = await read(healthOne({ person: 'Essai\\Zoe\\V\\12092019' }));
  assert.equal(child.patients[0].identity.mismatch, true);
});

test('Medidoc : les deux ordres de lignes, et le texte gardé tel quel', async () => {
  const name = `${'ESSAI'.padEnd(24)}ANN`;
  const short = await read(medidoc([`#A${niss}`, name, '19010203', 'X', '20240515', 'M-12', 'C', 'RUE FICTIVE 3', '4000   LIEGE'], [...block, '#Rb', 'CHIMIE', 'Glucose 92', '#R/']));
  const long = await read(medidoc(['#A', name, 'RUE FICTIVE 3', '4000   LIEGE', niss, '03021901', 'X', '15052024', 'M-12', 'C'], block));
  for (const { patients: [patient], problems } of [short, long]) {
    assert.deepEqual([problems, patient.warnings, patient.identity.family, patient.identity.given, patient.identity.birthDate, patient.identity.niss, patient.identity.address[0].city], [[], [], 'ESSAI', ['ANN'], '1901-02-03', niss, 'LIEGE']);
    const [lab] = patient.labs;
    assert.deepEqual([lab.laboratory_name, lab.laboratory_code, lab.order_number, lab.sample_date.slice(0, 10), lab.results], ['LABO DE LA GARE', '10234567890', 'M-12', '2024-05-15', []]);
    assert.match(lab.notes, /^BACTERIOLOGIE\n {2}Culture {8}négative/);
  }
  assert.match(short.patients[0].labs[0].notes, /négative\n\nCHIMIE\nGlucose 92$/);
});

test('normes, accents DOS, et texte qui n’est pas un résultat', async () => {
  assert.deepEqual([readNorms('4,65 -5,50'), readNorms('< 5'), readNorms('(>60)'), readNorms('150 000 - 400 000'), readNorms('négatif'), readNorms('9 - 2')].map(({ low, high }) => [low, high]), [[4.65, 5.5], [null, 5], [60, null], [150000, 400000], [null, null], [null, null]]);
  const dos = new Uint8Array([...'A1\\1\\Labo Ren'].map((c) => c.charCodeAt(0)).concat(0x82, ...[...' et Mich'].map((c) => c.charCodeAt(0)), 0x8a, ...[...'le'].map((c) => c.charCodeAt(0))));
  assert.equal(restoreAccents(new TextDecoder('windows-1252').decode(dos)), 'A1\\1\\Labo René et Michèle');
  assert.equal(restoreAccents('Prélèvement “à jeun”…'), 'Prélèvement “à jeun”…');
  const windows = Uint8Array.from(healthOne(), (char) => char.charCodeAt(0));
  assert.equal((await read(windows)).patients[0].identity.address[0].city, 'Liège', 'texte Windows');
  assert.deepEqual([labKind('Bonjour'), labKind('Nom;Prénom'), labKind('#A1 titre')], [null, null, null]);
  const unclear = await read(healthOne().replace('\\126\\', '\\1.250\\'));
  assert.deepEqual([unclear.patients[0].labs[0].results[0].numeric_value, unclear.patients[0].labs[0].results[0].value], [undefined, '1.250']);
});
