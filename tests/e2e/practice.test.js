import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

test('un collègue ouvre le dossier et voit qui a consulté', async (t) => {
  const { open, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=helene');
  await page.getByText(/Contrôle du diabète/).first().waitFor();
  await page.getByText(/Dr Claire Fontaine/).first().waitFor();

  const list = await open('tom', 'Patients');
  await list.getByText('Vandamme').first().waitFor();
  assert.equal(await list.getByText('Lambert').count(), 0, 'a refusé le partage');
  assert.equal(await list.getByText('Mertens').count(), 0, 'patiente d’un autre médecin');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('les ordonnances montrent les siennes, puis celles du cabinet', async (t) => {
  const { open } = await startApp(t);
  const page = await open('tom', 'Prescriptions');
  await page.getByText(/Bisoprolol/).waitFor();
  assert.equal(await page.getByText(/Metformine/).count(), 0);
  await page.getByRole('button', { name: 'Tout le cabinet' }).click();
  await page.getByText(/Metformine.*Dr Claire Fontaine/).waitFor();
});

test('un patient refuse le partage, puis change d’avis', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene&tab=admin');
  const sharing = page.getByRole('switch', { name: 'Partage avec les médecins du cabinet' });
  await sharing.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Noter le refus' }).click();
  await eventually(() => server.tables.Patient.find((p) => p.id === 'helene').cabinet_id === '', 'dossier retiré du partage');
  await eventually(() => server.tables.LabResult.filter((r) => r.patient_id === 'helene').every((r) => r.cabinet_id === 'claire'), 'résultats retirés aussi');
  await sharing.click();
  await eventually(() => server.tables.LabResult.filter((r) => r.patient_id === 'helene').every((r) => r.cabinet_id === 'oak'), 'résultats partagés à nouveau');
});

test('l’administratrice ajoute un médecin au cabinet', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('claire', 'Utilisateurs');
  await page.getByRole('tab', { name: /Cabinets/ }).click();
  await page.getByRole('button', { name: /personnes y travaillent/ }).click();
  await page.getByRole('checkbox', { name: /Lena Vos/ }).click();
  const save = page.getByRole('dialog').getByRole('button', { name: /Enregistrer/ });
  assert.ok(await save.isDisabled(), 'les patients doivent d’abord être informés');
  await page.getByRole('checkbox', { name: /Les patients savent/ }).click();
  await save.click();
  await eventually(() => server.tables.User.find((u) => u.id === 'lena').cabinet_membre === 'oui', 'Lena fait partie du cabinet');
  await eventually(() => server.tables.Patient.find((p) => p.id === 'ines').cabinet_id === 'oak', 'ses patients sont partagés');
  assert.equal(server.tables.Patient.find((p) => p.id === 'jeanne').cabinet_id, '', 'un refus reste un refus');
});
