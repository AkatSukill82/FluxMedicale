import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withFullRecord } from './fullRecord.js';
import { startApp } from '../support/browser.js';

test('Chapitre IV : le médecin coche les conditions officielles, puis note la réponse de la mutuelle', { timeout: 120_000 }, async (t) => {
  // Un numéro national inventé.
  const patient = { ...withFullRecord.Patient.find(({ id }) => id === 'georges'), identifier: [{ system: 'nn', value: '54030800146' }] };
  const app = await startApp(t, { changes: { ...withFullRecord, Patient: [patient] } });
  const page = await app.open('tom', `Patients?patient=${patient.id}`, { size: 'computer' });
  await page.getByRole('button', { name: /^Médicaments$/ }).first().click();
  await page.getByRole('button', { name: 'Nouvelle demande' }).click();
  const form = page.getByRole('dialog', { name: 'Demande Chapitre IV' });
  await form.getByLabel('Rechercher un médicament').fill('4791455');
  await form.getByRole('button', { name: /^Ajouter Rivaroxaban Viatris/ }).first().click();
  const situations = form.getByRole('radiogroup', { name: 'Pour quelle situation ?' });
  await situations.getByRole('radio', { name: /fibrillation auriculaire/ }).click();
  await form.getByText('texte officiel du', { exact: false }).waitFor();
  await form.getByText('Il manque une case', { exact: false }).waitFor();
  await form.getByRole('checkbox', { name: /Diabète sucré/ }).click();
  await form.getByText('Accord prévu : 12 mois au plus.').waitFor();
  await form.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await form.waitFor({ state: 'hidden' });
  const [request] = app.server.tables.ChapterIVRequest.slice(-1);
  assert.deepEqual([request.paragraph, request.status, request.duration_requested, request.patient_id], ['6330000', 'DRAFT', 12, patient.id]);
  assert.match(request.justification, /Première demande[^]*fibrillation auriculaire[^]*✓ Diabète sucré\.$/);

  await page.getByRole('button', { name: /^Rivaroxaban/ }).first().click();
  const detail = page.getByRole('dialog', { name: /^Rivaroxaban/ });
  await detail.getByRole('button', { name: 'Accord reçu' }).click();
  await detail.getByLabel("Jusqu'au").fill('2099-01-31');
  await detail.getByRole('button', { name: 'Enregistrer' }).click();
  await detail.waitFor({ state: 'hidden' });
  assert.deepEqual([request.status, request.approval_end_date], ['APPROVED', '2099-01-31']);
  assert.deepEqual([...app.problems, ...app.serverProblems()], []);
});
