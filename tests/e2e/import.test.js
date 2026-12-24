import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { eventually, startApp } from '../support/browser.js';

const file = fileURLToPath(new URL('../fixtures/import/fictif-smf.xml', import.meta.url));

test('reprise d’un export KMEHR : vérifier, créer les dossiers, puis aucun doublon la deuxième fois', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Utilisateurs');
  await page.getByRole('tab', { name: 'Import patients' }).click();
  const known = new Set(server.tables.Patient.map((p) => p.id));

  const choose = async () => {
    const picker = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choisir le fichier' }).click();
    await (await picker).setFiles(file);
  };

  await choose();
  await page.getByRole('button', { name: /^Reprendre \d+ dossiers?$/ }).click();
  await page.getByText(/dossiers? créés?/).first().waitFor();
  const created = server.tables.Patient.filter((p) => !known.has(p.id));
  assert.ok(created.length > 0, 'au moins un dossier');
  assert.ok(created.every((p) => p.import_ref && p.cabinet_id === 'oak'), 'repérés et partagés dans le cabinet');
  const records = () => ['MedicalHistory', 'Vaccination', 'Consultation', 'VitalSigns', 'LabResult', 'PatientDocument', 'Allergy']
    .map((name) => [name, (server.tables[name] || []).length]);
  await eventually(() => server.tables.ImportSession?.[0]?.status === 'Completed', 'reprise terminée');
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
