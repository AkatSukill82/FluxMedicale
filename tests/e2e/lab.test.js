import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

test('encoder un bilan, puis voir la courbe et le résumé', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene&tab=labo');
  await page.getByRole('region', { name: 'Fiche ouverte' }).getByRole('button', { name: /Potassium/ }).click();
  await page.getByRole('img', { name: /Potassium : 2 mesures/ }).waitFor();

  await page.getByRole('button', { name: 'Encoder un résultat' }).click();
  const form = page.getByRole('form');
  await form.getByRole('button', { name: 'Reprendre les analyses du dernier bilan' }).click();
  assert.equal(await form.getByLabel('Potassium : norme max.').inputValue(), '5,1', 'les normes sont reprises');
  await form.getByLabel('Potassium : valeur').fill('4,8');
  await form.getByLabel('HbA1c : valeur').fill('6,8');
  await form.getByText('Trop haut').waitFor();
  await form.getByLabel('Ligne 3 : analyse').fill('CRP');
  await form.getByLabel('CRP : valeur').fill('<1');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.waitFor({ state: 'hidden' });

  const saved = await eventually(() => server.tables.LabResult.find((r) => r.id.includes('-n')), 'bilan enregistré');
  assert.deepEqual(saved.results.map((r) => [r.name, r.value, r.numeric_value, r.flag]), [
    ['Potassium', '4,8', 4.8, 'normal'], ['HbA1c', '6,8', 6.8, 'high'], ['CRP', '<1', undefined, undefined],
  ]);
  assert.equal(saved.cabinet_id, 'oak');
  await page.getByRole('region', { name: 'Fiche ouverte' }).getByRole('button', { name: /Potassium/ }).click();
  await page.getByRole('img', { name: /Potassium : 3 mesures/ }).waitFor();

  await page.getByRole('button', { name: 'Dossier', exact: true }).click();
  await page.getByRole('region', { name: 'Tout le dossier' }).getByRole('button', { name: /HbA1c trop haut/i }).first().waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un résultat sans valeur ou daté de demain est refusé', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc&tab=labo');
  await page.getByRole('button', { name: 'Encoder un résultat' }).click();
  const form = page.getByRole('form');
  await form.getByLabel('Laboratoire').fill('Labo Dinant');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Encodez au moins une valeur, ou joignez le rapport.').waitFor();
  await form.getByLabel('Prélèvement').fill('2999-01-01');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  assert.equal(server.tables.LabResult.filter((r) => r.patient_id === 'marc').length, 0);
});
