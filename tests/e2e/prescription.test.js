import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

test('un médicament hors liste se prescrit, et l’interaction s’affiche avec sa source', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Nouvelle consultation' }).first().click();
  const visit = page.getByRole('dialog', { name: 'Nouvelle consultation' });
  await visit.getByRole('textbox', { name: /Motif/ }).fill('Palpitations');
  await visit.getByRole('button', { name: 'Ordonnance' }).click();
  await visit.getByLabel('Rechercher un médicament').fill('Isoptine 80 mg');
  await visit.getByRole('button', { name: 'Ajouter « Isoptine 80 mg » tel quel' }).click();
  // Vérapamil et bisoprolol (son traitement) : troubles du rythme.
  const alert = visit.getByRole('alert').filter({ hasText: '1 contre-indication' });
  await alert.getByText('Isoptine 80 mg + Bisoprolol 2,5 mg').waitFor();
  await alert.getByText(/autres? motifs?/).click();
  await alert.getByText(/Thésaurus ANSM 2023/).first().waitFor();
  await visit.getByRole('button', { name: '1x/jour (matin)' }).click();
  await visit.getByLabel(/Durée du traitement/).fill('30');
  // L'app demande une dernière confirmation, et la nomme.
  let question = '';
  page.on('dialog', (dialog) => { question = dialog.message(); dialog.accept(); });
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  const saved = await eventually(() => server.tables.Prescription.find((p) => p.patient_id === 'marc' && p.id !== 'rx-2'), 'ordonnance enregistrée');
  assert.match(question, /Isoptine 80 mg \+ Bisoprolol 2,5 mg/);
  assert.match(JSON.stringify(saved.medicaments), /Isoptine 80 mg.*30 jours/);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un médicament auquel le patient est allergique est signalé', async (t) => {
  const { open } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Nouvelle consultation' }).first().click();
  const visit = page.getByRole('dialog', { name: 'Nouvelle consultation' });
  await visit.getByRole('button', { name: 'Ordonnance' }).click();
  await visit.getByLabel('Rechercher un médicament').fill('Asaflow');
  await visit.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await visit.getByRole('alert').filter({ hasText: '1 allergie' }).waitFor();
});
