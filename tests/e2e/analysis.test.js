import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

test('compter les vaccins chez les 65 ans et plus, garder l’analyse et rappeler les autres', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Statistiques');
  const logs = (action) => (server.tables.AuditLog || []).filter((l) => l.action === action);
  await page.getByRole('button', { name: 'Nouvelle analyse' }).click();

  const add = async (button, choose) => {
    await page.getByRole('button', { name: button }).first().click();
    const form = page.getByRole('dialog');
    await choose(form);
    await form.getByRole('button', { name: 'Ajouter' }).click();
    await form.waitFor({ state: 'hidden' });
  };
  const pick = async (form, label, option) => {
    await form.getByLabel(label, { exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  await add('Critère', async (form) => { await pick(form, 'Critère', 'Âge'); await form.getByLabel('À partir de').fill('60'); });
  await add('Ce que je cherche', async (form) => { await pick(form, 'Critère', 'Vaccin reçu'); await pick(form, 'Vaccin', 'Pneumocoque'); });

  // Hélène (62) et Jeanne (81) sont à Claire ; Marc (77), vacciné, est à Tom.
  await page.getByText('0 sur 2 patients').waitFor();
  assert.equal(logs('ANALYSIS_PRACTICE_VIEW').length, 0);
  await page.getByRole('button', { name: 'Tout le cabinet' }).click();
  await page.getByText('1 sur 3 patients').waitFor();
  await eventually(() => logs('ANALYSIS_PRACTICE_VIEW').length === 1, 'consultation du cabinet notée');

  // Aucun nom avant de le demander, et la demande est notée.
  assert.equal(await page.getByText('Hélène Vandamme').count(), 0);
  await page.getByRole('button', { name: 'Voir les patients' }).click();
  await page.getByText('Prevenar 20').waitFor();
  await page.getByRole('button', { name: 'Non (2)' }).click();
  await page.getByText('Hélène Vandamme').waitFor();
  await eventually(() => logs('ANALYSIS_PATIENTS_VIEW').length === 1, 'lecture des noms notée');

  await page.getByRole('button', { name: 'Enregistrer' }).click();
  const naming = page.getByRole('dialog');
  await naming.getByLabel('Nom').fill('Pneumocoque du cabinet');
  await naming.getByRole('button', { name: 'Enregistrer' }).click();
  await eventually(() => server.tables.User.find((u) => u.id === 'claire').mes_analyses?.length === 1, 'analyse enregistrée');

  await page.getByRole('button', { name: 'À rappeler' }).click();
  const recall = page.getByRole('dialog', { name: 'Rappeler 2 patients' });
  await recall.getByLabel('Que faut-il faire ?').fill('Proposer le vaccin pneumocoque');
  await recall.getByRole('button', { name: 'Ajouter à la liste' }).click();
  await recall.waitFor({ state: 'hidden' });
  const tasks = () => server.tables.FollowUpTask.filter((f) => f.title === 'Proposer le vaccin pneumocoque').map((f) => f.patient_id).sort();
  assert.deepEqual(tasks(), ['helene', 'jeanne']);
  // Une seconde fois : aucun rappel en double.
  await page.getByRole('button', { name: 'À rappeler' }).click();
  await recall.getByLabel('Que faut-il faire ?').fill('Proposer le vaccin pneumocoque');
  await recall.getByRole('button', { name: 'Ajouter à la liste' }).click();
  await recall.waitFor({ state: 'hidden' });
  assert.deepEqual(tasks(), ['helene', 'jeanne']);

  await page.getByRole('button', { name: 'Toutes les analyses' }).click();
  // Les mêmes patients deviennent les destinataires d'une lettre.
  await page.getByRole('button', { name: /Pneumocoque du cabinet.*1 sur 3/ }).click();
  await page.getByRole('button', { name: 'Voir les patients' }).click();
  await page.getByRole('button', { name: 'Non (2)' }).click();
  await page.getByRole('button', { name: 'Écrire', exact: true }).click();
  await page.getByText('Lettre pour 2 patients.').waitFor();
  await page.getByRole('button', { name: /^Lettre à un patient/ }).click();
  await page.getByRole('button', { name: 'Destinataires : 2' }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('le secrétariat n’ouvre pas les analyses', async (t) => {
  const { open } = await startApp(t);
  const page = await open('sofia', 'Statistiques');
  await page.waitForLoadState('networkidle');
  assert.equal(await page.getByRole('button', { name: 'Nouvelle analyse' }).count(), 0);
});

test('le résumé PDF ne contient aucun nom, et la liste Excel demande confirmation', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('claire', 'Statistiques');
  await page.getByRole('button', { name: 'Pneumocoque, 65 ans et plus' }).click();
  await page.getByRole('button', { name: 'Tout le cabinet' }).click();
  await page.getByText('1 sur 2 patients').waitFor();
  const menu = (item) => async () => { await page.getByRole('button', { name: 'Autres actions' }).click(); await page.getByRole('menuitem', { name: item }).click(); };
  const [pdf] = await Promise.all([page.waitForEvent('download'), menu(/PDF/)()]);
  const text = readFileSync(await pdf.path(), 'latin1');
  assert.match(text, /Moins de 5 patients/);
  assert.doesNotMatch(text, /1 sur 2/);
  assert.doesNotMatch(text, /Delvaux|Lambert|Vandamme/);
  await menu(/Excel/)();
  const question = page.getByRole('alertdialog');
  await question.getByText(/données de santé/).waitFor();
  const [csv] = await Promise.all([page.waitForEvent('download'), question.getByRole('button', { name: 'Télécharger' }).click()]);
  assert.match(readFileSync(await csv.path(), 'utf8'), /Marc Delvaux.*Oui/);
  assert.ok(server.tables.AuditLog.some((l) => l.action === 'ANALYSIS_EXPORT_CSV'), 'noté avant le téléchargement');
  assert.deepEqual(server.tables.DataAccessLog.filter((l) => l.resource_type === 'Liste de patients').map((l) => [l.patient_id, l.action]).sort(), [['jeanne', 'EXPORT'], ['marc', 'EXPORT']]);
});
