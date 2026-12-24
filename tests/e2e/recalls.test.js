import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

test('la liste « à rappeler » : ses patients d’abord, puis tout le cabinet', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?vue=rappels');
  const row = (name) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name }) });
  await row(/Marc/).getByText('Vaccin : Prevenar 20').waitFor();
  assert.equal(await page.getByText('Contrôle du potassium').count(), 0, 'patiente d’une collègue');
  await page.getByRole('button', { name: 'Tout le cabinet' }).click();
  await row(/Hélène/).getByText('Contrôle du potassium').waitFor();
  await eventually(() => server.tables.AuditLog.some((log) => log.action === 'RECALLS_PRACTICE_VIEW' && log.user_email === 'tom.maes@example.be'), 'la consultation des patients des collègues est notée');
  assert.equal(await page.getByText('Contrôle annuel').count(), 0, 'pas encore à faire');
  assert.equal(await page.getByText('Lambert').count(), 0, 'une patiente non partagée reste chez son médecin');

  await page.getByRole('button', { name: 'Fait : Contrôle du potassium' }).click();
  await eventually(() => server.tables.FollowUpTask.find((task) => task.id === 'task-late').status === 'COMPLETED', 'tâche terminée');

  await page.getByRole('button', { name: /^Dépistages/ }).click();
  await row(/Hélène/).getByText('Cancer du sein').waitFor();
  await row(/Hélène/).getByRole('button', { name: 'Noter : Cancer du sein' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Fait le').fill('2026-06-10');
  assert.equal(await dialog.getByLabel('Prochain').inputValue(), '2028-06-10');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await row(/Hélène/).getByText('Cancer du sein').waitFor({ state: 'detached' });
  await row(/Hélène/).getByText('Cancer colorectal').waitFor();
  assert.deepEqual(server.tables.Screening.map((s) => [s.patient_id, s.program, s.next_due, s.cabinet_id]), [['helene', 'SEIN', '2028-06-10', 'oak']]);

  await page.getByRole('button', { name: 'Rappel', exact: true }).click();
  await page.getByLabel('Patient', { exact: true }).fill('delv');
  await page.getByRole('button', { name: /Delvaux/ }).click();
  await page.getByLabel('Que faut-il faire ?').fill('Contrôle de la tension');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.getByRole('button', { name: /^Suivi et vaccins/ }).click();
  await row(/Marc/).getByText('Contrôle de la tension').waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});
