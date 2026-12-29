import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { eventually, startApp } from '../support/browser.js';

const fixture = (name) => fileURLToPath(new URL(`../fixtures/import/${name}`, import.meta.url));
const file = fixture('fictif-smf.xml');

test('reprise d’un export KMEHR : vérifier, créer les dossiers, puis aucun doublon la deuxième fois', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Patients');
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: /Reprendre les patients/ }).click();
  const known = new Set(server.tables.Patient.map((p) => p.id));

  const choose = async () => {
    const picker = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choisir le fichier' }).click();
    await (await picker).setFiles(file);
  };

  await choose();
  // Un serveur trop demandé refuse le bilan et la trace d'accès une première fois : ils repartent.
  const refused = [];
  await page.context().route(/\/entities\/ImportSession\/|\/functions\/auditLog/, (route) => {
    const what = route.request().url().includes('auditLog') ? 'trace' : 'bilan';
    if (refused.includes(what) || !['POST', 'PUT'].includes(route.request().method())) return route.fallback();
    refused.push(what);
    return route.fulfill({ status: 429, json: { message: 'Rate limit exceeded' }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.getByRole('button', { name: /^Reprendre \d+ dossiers?$/ }).click();
  await page.getByText(/dossiers? créés?/).first().waitFor();
  const created = server.tables.Patient.filter((p) => !known.has(p.id));
  assert.ok(created.length > 0, 'au moins un dossier');
  assert.ok(created.every((p) => p.import_ref && p.cabinet_id === 'oak'), 'repérés et partagés dans le cabinet');
  const records = () => ['MedicalHistory', 'Vaccination', 'Consultation', 'VitalSigns', 'LabResult', 'PatientDocument', 'Allergy']
    .map((name) => [name, (server.tables[name] || []).length]);
  await eventually(() => server.tables.ImportSession?.[0]?.status === 'Completed', 'reprise terminée');
  assert.deepEqual(refused.sort(), ['bilan', 'trace']);
  const total = records();

  await page.getByRole('button', { name: 'Reprendre un autre fichier' }).click();
  await choose();
  await page.getByText('Déjà connus', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Rien à reprendre' }).isDisabled(), true);
  await page.getByRole('switch', { name: /Compléter aussi/ }).click();
  await page.getByRole('button', { name: /^Reprendre \d+ dossiers?$/ }).click();
  await page.getByText(/déjà dans les dossiers/).waitFor();
  assert.equal(server.tables.Patient.length, known.size + created.length);
  assert.deepEqual(records(), total);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('reprise d’un export FHIR : le contenu est montré, puis les dossiers créés', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients');
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: /Reprendre les patients/ }).click();
  const known = new Set(server.tables.Patient.map((p) => p.id));
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choisir le fichier' }).click();
  await (await picker).setFiles(fixture('fictif-fhir.json'));

  // Ce qui sera repris et ce qui ne le sera pas, avant d'écrire
  await page.getByText('1 résultat de laboratoire').waitFor();
  await page.getByText(/^Facturation \(1\)/).waitFor();
  await page.getByRole('button', { name: 'Reprendre 2 dossiers' }).click();
  await page.getByText('2 dossiers créés').first().waitFor();
  await eventually(() => server.tables.ImportSession?.[0]?.status === 'Completed', 'reprise terminée');
  assert.equal(server.tables.ImportSession[0].file_type, 'FHIR');

  const created = server.tables.Patient.filter((p) => !known.has(p.id));
  const lou = created.find((p) => p.name[0].family === 'Fictif-Dubois');
  const of = (table) => (server.tables[table] || []).filter((record) => record.patient_id === lou.id);
  assert.deepEqual([created.length, created.every((p) => p.cabinet_id === 'oak')], [2, true]);
  assert.deepEqual(of('MedicalHistory').filter((h) => h.type === 'allergie').map((h) => h.title), ['Amoxicilline']);
  assert.deepEqual(JSON.parse(lou.medicaments_actuels).filter((m) => !m.archived).map((m) => m.name), ['Médicament fictif A 5 mg']);
  assert.deepEqual([of('Consultation').length, of('LabResult').length, of('Vaccination').length, of('VitalSigns').length], [1, 1, 1, 1]);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
