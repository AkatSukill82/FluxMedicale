import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createSamBase } from '../../src/components/medications/samBase.js';
import { eventually, startApp } from '../support/browser.js';

test('un médicament hors liste se prescrit, et l’interaction s’affiche avec sa source', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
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
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  const question = page.getByRole('alertdialog');
  await question.getByText(/Isoptine 80 mg \+ Bisoprolol 2,5 mg/).waitFor();
  const prescribed = () => server.tables.Prescription.filter((p) => p.patient_id === 'marc').length;
  const before = prescribed();
  await question.getByRole('button', { name: 'Annuler' }).click();
  await question.waitFor({ state: 'detached' });
  assert.equal(prescribed(), before, 'rien n’est enregistré sans accord');
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  await question.getByRole('button', { name: 'Prescrire quand même' }).click();
  const saved = await eventually(() => server.tables.Prescription.find((p) => p.patient_id === 'marc' && p.id !== 'rx-2'), 'ordonnance enregistrée');
  assert.match(JSON.stringify(saved.medicaments), /Isoptine 80 mg.*30 jours/);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un médicament auquel le patient est allergique est signalé', async (t) => {
  const { open } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  await visit.getByRole('button', { name: 'Ordonnance' }).click();
  await visit.getByLabel('Rechercher un médicament').fill('Asaflow');
  await visit.getByRole('button', { name: /^Ajouter Asaflow 80 mg/ }).first().click();
  await visit.getByRole('alert').filter({ hasText: '1 allergie' }).waitFor();
});

test('un double clic ne valide pas une alerte de médicament sans la lire', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('claire', 'Prescriptions');
  await page.getByRole('button', { name: 'Nouvelle ordonnance' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('combobox').first().click();
  await page.getByRole('option', { name: /Vandamme/ }).click();
  // Hélène est allergique à la pénicilline.
  await form.getByRole('button', { name: 'Amoxicilline 1g' }).click();
  await form.getByRole('button', { name: 'Ajouter ce médicament' }).click();
  await form.getByRole('button', { name: 'Paracétamol 1g' }).click();
  const create = form.getByRole('button', { name: 'Créer la prescription' });
  const question = page.getByRole('alertdialog');
  const count = server.tables.Prescription.length;

  await create.click();
  await question.getByRole('button', { name: 'Continuer sans lui' }).dblclick();
  const warning = question.filter({ hasText: 'Prescrire quand même ?' });
  await warning.getByText(/Pénicilline/i).first().waitFor();
  await page.waitForTimeout(700);
  assert.ok(await warning.isVisible(), 'l’alerte attend une vraie réponse');
  await warning.getByRole('button', { name: 'Annuler' }).click();
  await question.waitFor({ state: 'detached' });

  await create.click();
  await question.getByRole('button', { name: 'Continuer sans lui' }).click();
  await warning.waitFor();
  await page.keyboard.press('Enter');
  await question.waitFor({ state: 'detached' });
  assert.equal(server.tables.Prescription.length, count, 'la touche Entrée annule');

  await create.click();
  await question.getByRole('button', { name: 'Continuer sans lui' }).click();
  await warning.getByRole('button', { name: 'Prescrire quand même' }).click();
  await eventually(() => server.tables.Prescription.length === count + 1, 'ordonnance enregistrée après une vraie réponse');
});

test('la liste officielle : fiche ouverte sur place, équivalent moins cher repris avec la posologie', async (t) => {
  const list = createSamBase(JSON.parse(fs.readFileSync(new URL('../../src/data/sam/medicaments.json', import.meta.url), 'utf8')));
  const med = list.search('rosuvastatine', 100).results.find(({ cnk }) => list.cheaper(cnk));
  const cheaper = list.cheaper(med.cnk);
  const { open, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Médicaments', exact: true }).click();
  const form = page.getByRole('region', { name: 'Nouvelle ordonnance' });
  await form.getByLabel('Rechercher un médicament').fill(med.cnk);
  await form.getByText(/^Liste officielle SAM du \d\d\/\d\d\/\d{4}/).waitFor();
  await form.getByRole('button', { name: med.product_name, expanded: false }).click();
  await form.getByRole('link', { name: 'Notice et RCP' }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0, 'aucune fenêtre par-dessus');
  await form.getByRole('button', { name: `Ajouter ${med.product_name}` }).click();
  await form.getByRole('button', { name: '1x/jour (matin)' }).click();
  await form.getByText(/^Équivalent moins cher/).waitFor();
  await form.getByRole('button', { name: 'Remplacer', exact: true }).click();
  await form.getByText(cheaper.product_name, { exact: true }).first().waitFor();
  assert.equal(await form.getByText(med.product_name, { exact: true }).count(), 0);
  assert.equal(await form.getByRole('button', { name: '1x/jour (matin)' }).getAttribute('aria-pressed') ?? 'true', 'true');
  assert.deepEqual([...problems, ...serverProblems()], []);
});
