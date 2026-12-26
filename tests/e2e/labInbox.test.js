import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import { healthOne, labMessage, medidoc } from '../support/labMessages.js';
import data from './data.js';

const claire = data.User.find((user) => user.id === 'claire');
const marc = data.Patient.find((patient) => patient.id === 'marc');
const marcAs = { family: 'Delvaux', given: 'Marc', sex: 'M', birth: marc.birthDate.split('-').reverse().join('') };
const unknown = { family: 'Dumont', given: 'Alice', sex: 'V', birth: '17051988' };
const chemistry = [['GLU', 'Glucose', '70 - 100', 'mg/dL', '+', '126'], ['K', 'Potassium', '3,5 - 5,1', 'mmol/L', '', '4,2']];
const labOf = (who, more) => healthOne({ ...who, order: 'D-1', laboratory: 'Labo du Parc', date: '02122026', results: chemistry, ...more });
const received = '2026-12-03T08:00:00.000Z';
const say = (id, sender = 'Labo du Parc') => labMessage(claire, id, received, { sender });
const openLabs = (page) => page.getByRole('tab', { name: /Résultats labo/ }).click();
const drop = async (page, ...files) => {
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ajouter des fichiers' }).click();
  await (await picker).setFiles(files.map((content, i) => ({ name: `labo-${i}.txt`, mimeType: 'text/plain', buffer: Buffer.from(content) })));
};

test('un résultat sûr va seul dans le bon dossier ; les autres attendent le médecin', async (t) => {
  const culture = medidoc({ ...marcAs, sex: 'Y', order: 'C-9', laboratory: 'LABO DE LA GARE', date: '20261201', title: 'CULTURE', lines: ['Culture     négative'] });
  const { open, server, problems, serverProblems } = await startApp(t, {
    changes: { EHealthBoxMessage: [say('un'), say('deux', 'Labo de la Gare'), say('trois')] },
    files: { 'prive/un': Buffer.from(labOf(marcAs)), 'prive/deux': Buffer.from(culture), 'prive/trois': Buffer.from(labOf(unknown, { order: 'D-3' })) },
  });
  const { LabResult: labs, EHealthBoxMessage: box, Patient: patients } = server.tables;
  const page = await open('claire', 'Inbox', { size: 'tablet' });
  await eventually(() => labs.filter((lab) => lab.patient_id === 'marc' && lab.source === 'ehealthbox').length === 2, 'deux résultats rangés');
  const [first] = labs.filter((lab) => lab.source_message_id === 'EHB-un');
  assert.deepEqual([first.laboratory_name, first.order_number, first.has_abnormal, first.read_at ?? null, first.results.length], ['Labo du Parc', 'D-1', true, null, 2]);
  await eventually(() => box.filter((entry) => entry.status === 'ASSIGNED' && entry.assigned_to_patient_id === 'marc').length === 2, 'deux messages assignés');
  assert.equal(box.find((entry) => entry.id === 'trois').status, 'UNREAD');
  assert.deepEqual([marc.telecom, marc.import_ref], [patients.find((p) => p.id === 'marc').telecom, patients.find((p) => p.id === 'marc').import_ref], 'la fiche du patient ne change pas');

  await openLabs(page);
  await page.getByText(/aucun message n.arrive encore par ce canal/).waitFor();
  await page.getByRole('button', { name: /Marc Delvaux.*Labo du Parc.*1 valeur hors normes/ }).click();
  await page.getByText('demande D-1, reçu par eHealthBox').waitFor();
  await page.getByText('Trop haut').waitFor();
  await page.getByRole('button', { name: 'Marquer comme lu' }).click();
  await eventually(() => labs.find((lab) => lab.id === first.id).read_at, 'résultat lu');
  // Le suivant prend sa place : ici, un texte sans valeurs repérées
  await page.getByText('Culture     négative').waitFor();
  await page.getByText(/n.y repère pas les valeurs/).waitFor();

  await page.getByRole('button', { name: /Alice Dumont.*À vérifier/ }).click();
  await page.getByText('Aucun dossier trouvé pour').waitFor();
  await page.getByRole('button', { name: 'Créer le dossier', exact: true }).click();
  await page.getByRole('button', { name: 'Créer le dossier et ranger' }).click();
  await eventually(() => box.find((entry) => entry.id === 'trois').status === 'ASSIGNED', 'message rangé');
  const created = patients.find((p) => p.name?.[0]?.family === 'Dumont');
  assert.deepEqual([created.birthDate, labs.filter((lab) => lab.patient_id === created.id).length], ['1988-05-17', 1]);
  assert.ok(server.tables.DataAccessLog.some((log) => log.patient_id === 'marc'));
  assert.deepEqual([problems, serverProblems()], [[], []]);
});

test('des fichiers ajoutés : le nom du laboratoire est demandé, et la suite complète le rapport', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const labs = () => server.tables.LabResult.filter((lab) => lab.source === 'fichier');
  const page = await open('claire', 'Inbox', { size: 'phone' });
  await openLabs(page);
  await drop(page, labOf(marcAs, { laboratory: '', state: 'P' }));
  await page.getByRole('button', { name: /Marc Delvaux.*À vérifier/ }).click();
  await page.getByText('Le nom du laboratoire manque.').waitFor();
  const save = page.getByRole('button', { name: 'Ranger dans ce dossier' });
  assert.equal(await save.isDisabled(), true);
  await page.getByLabel('De quel laboratoire viennent ces résultats ?').fill('Labo du Parc');
  await save.click();
  await eventually(() => labs().length === 1, 'résultat rangé');
  assert.deepEqual([labs()[0].laboratory_name, labs()[0].status, labs()[0].patient_id], ['Labo du Parc', 'partial', 'marc']);
  await page.getByText('Rapport partiel : le laboratoire doit encore envoyer la suite.').waitFor();
  await page.getByRole('button', { name: 'Marquer comme lu' }).click();
  await eventually(() => labs()[0].read_at, 'lu');
  await page.getByText('Aucun résultat à lire.').waitFor();

  const whole = labOf(marcAs, { results: [...chemistry, ['TSH', 'TSH', '0,4 - 4,0', 'mU/L', '', '2,1']] });
  await drop(page, whole);
  await eventually(() => labs()[0].results.length === 3, 'rapport complété');
  assert.deepEqual([labs().length, labs()[0].status, labs()[0].read_at ?? null], [1, 'complete', null]);
  await drop(page, whole);
  await page.getByText(/déjà dans le dossier/).waitFor();
  assert.equal(labs().length, 1);
  assert.deepEqual([problems, serverProblems()], [[], []]);
});

test('le secrétariat ne voit pas les résultats', async (t) => {
  const { open, server } = await startApp(t, { changes: { EHealthBoxMessage: [say('un')] }, files: { 'prive/un': Buffer.from(labOf(marcAs)) } });
  const page = await open('sofia', 'Inbox');
  await page.getByRole('tab', { name: 'Chat interne' }).waitFor();
  assert.equal(await page.getByRole('tab', { name: /Résultats labo/ }).count(), 0);
  assert.equal(server.tables.LabResult.some((lab) => lab.source === 'ehealthbox'), false);
});
