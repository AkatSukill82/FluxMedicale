import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'date-fns';
import { eventually, startApp } from '../support/browser.js';

const today = format(new Date(), 'yyyy-MM-dd');
const refused = {
  id: 'invoice-refused', created_by: 'claire.fontaine@example.be', created_by_id: 'claire', created_date: `${today}T08:00:00.000Z`, updated_date: `${today}T08:00:00.000Z`,
  invoice_number: 'F-1', patient_id: 'helene', patient_name: 'Hélène Vandamme', medecin_email: 'claire.fontaine@example.be', invoice_date: today,
  type: 'EFACT', status: 'REJECTED', total_amount: 2350, patient_amount: 600, insurance_amount: 1750, oa_name: 'Mutualité chrétienne', oa_error_code: '101420', cabinet_id: 'claire',
};

test('une attestation refusée dit pourquoi et quoi faire', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: { Invoice: [refused] } });
  const page = await open('claire', 'Facturation');
  await page.getByRole('button', { name: 'Corriger' }).click();
  await page.getByText('La mutuelle ne vous connaît pas').waitFor();
  await page.getByText(/demandez à la mutuelle de vous enregistrer/).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('chercher un code reçu sur papier', async (t) => {
  const { open } = await startApp(t);
  const page = await open('tom', 'Facturation');
  await page.getByRole('button', { name: /Autres outils/ }).click();
  await page.getByRole('menuitem', { name: 'Comprendre un refus' }).click();
  const box = page.getByLabel(/Code, message de la mutuelle/);
  await box.fill('Votre envoi : erreur 101420');
  await page.getByText('La mutuelle ne vous connaît pas').waitFor();
  await box.fill('700110');
  await page.getByText(/inconnu/i).first().waitFor();
});

test('le statut BIM change la part du patient et reste dans sa fiche', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene');
  await page.getByRole('button', { name: 'Nouvelle consultation' }).first().click();
  const visit = page.getByRole('dialog', { name: 'Nouvelle consultation' });
  await visit.getByRole('textbox', { name: /Motif/ }).fill('Contrôle');
  await visit.getByRole('button', { name: /Sans attestation/ }).click();
  await visit.getByLabel('Ajouter une prestation').fill('101032');
  await visit.getByRole('button', { name: 'Ajouter le code 101032' }).click();
  await visit.getByText(/BIM et DMG non renseignés/).waitFor();
  await visit.getByText(/il lui reste 6,00/).waitFor();
  await visit.getByRole('checkbox', { name: 'Patient BIM' }).click();
  await visit.getByText(/il lui reste 1,50/).waitFor();
  const helene = await eventually(() => server.tables.Patient.find((p) => p.id === 'helene' && p.bim), 'BIM retenu');
  assert.equal(helene.bim_note_le, today);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
