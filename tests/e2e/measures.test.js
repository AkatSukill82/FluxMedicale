import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

test('un médecin crée ses mesures et son calcul, les encode en consultation et les suit', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const mine = () => server.tables.User.find((u) => u.id === 'tom').mes_mesures || [];
  let page = await open('tom', 'ProfilMedecin?onglet=mesures');
  await page.getByRole('button', { name: 'Ajouter le groupe Sport' }).click();
  await eventually(() => mine().length === 7, 'groupe Sport ajouté');

  await page.getByRole('button', { name: 'Nouvelle mesure' }).click();
  const form = page.getByRole('dialog', { name: 'Nouvelle mesure' });
  await form.getByRole('button', { name: 'Un calcul' }).click();
  await form.getByLabel('Nom').fill('Masse maigre');
  await form.getByLabel('Unité').fill('kg');
  await form.getByLabel('Formule', { exact: true }).fill('Poids × (1 − Masse');
  await form.getByText(/n'est pas|parenthèse/i).first().waitFor();
  await form.getByLabel('Formule', { exact: true }).fill('Poids × (1 − Masse grasse ÷ 100)');
  const trial = form.getByRole('region', { name: 'Essai de la formule' });
  await trial.getByLabel('Poids').fill('80');
  await trial.getByLabel('Masse grasse').fill('12,5');
  await trial.getByRole('status').filter({ hasText: '70' }).waitFor();
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.waitFor({ state: 'hidden' });
  await eventually(() => mine().length === 8, 'calcul ajouté');

  page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  await visit.getByRole('textbox', { name: /Motif/ }).fill('Reprise du sport');
  await visit.getByRole('button', { name: 'Autres mesures' }).click();
  await visit.getByLabel('Poids', { exact: true }).fill('80');
  await visit.getByRole('button', { name: /^Sport/ }).click();
  await visit.getByLabel('Masse grasse').fill('15');
  await visit.getByText('Masse maigre').waitFor();
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  const saved = await eventually(() => server.tables.VitalSigns?.find((v) => v.patient_id === 'marc'), 'paramètres enregistrés');
  const result = saved.own_values.find((v) => v.name === 'Masse maigre');
  assert.deepEqual([result.value, result.unit, result.formula], [68, 'kg', 'Poids × (1 − Masse grasse ÷ 100)']);

  // Changer la formule ne change pas un résultat déjà dans le dossier.
  const calculated = mine().find((m) => m.name === 'Masse maigre');
  calculated.formula = calculated.formula.replace('100', '50');
  page = await open('tom', 'Patients?patient=marc&tab=suivi');
  await page.getByRole('button', { name: /^Masse maigre/ }).click();
  await page.getByText('68', { exact: false }).filter({ visible: true }).first().waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('le secrétariat n’a pas les mesures dans ses réglages', async (t) => {
  const { open } = await startApp(t);
  const page = await open('sofia', 'ProfilMedecin?onglet=mesures');
  await page.getByRole('tab', { name: 'Affichage' }).waitFor();
  assert.equal(await page.getByRole('tab', { name: 'Mes mesures' }).count(), 0);
});
