import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

test('envoyer un retour, puis le traiter', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc&tab=documents', { size: 'tablet' });
  const button = page.getByRole('button', { name: 'Feedback' });
  await button.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Le bouton Payé ne répond pas').waitFor();
  assert.equal(await dialog.getByText('Agrandir les lettres').count(), 0, 'le retour d’une collègue');
  assert.equal(await dialog.getByRole('button', { name: 'Envoyer' }).isDisabled(), true);

  const field = dialog.getByLabel('Qu\'est-ce qui ne va pas ?');
  await field.fill('Le document de Marc Delvaux (0470 00 00 10) reste flou');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await button.click();
  assert.match(await field.inputValue(), /reste flou/, 'fermer sans envoyer garde le texte');
  await dialog.getByRole('button', { name: 'Je suis bloqué' }).click();
  await dialog.getByRole('button', { name: 'Envoyer' }).click();
  await page.getByText('Envoyé, merci.').waitFor();
  const saved = await eventually(() => server.tables.Feedback.find((item) => /reste flou/.test(item.text)), 'le retour est enregistré');
  assert.ok(!/Marc|Delvaux|0470/.test(saved.text), `identité retirée : ${saved.text}`);
  assert.deepEqual([saved.author_id, saved.page, saved.priority, saved.screen], ['tom', 'Patients/documents', 1, '1180x820']);

  await page.goto(page.url().replace(/Patients.*/, 'Facturation'));
  await button.click();
  await field.fill('La facture de Marc DELVAUX est fausse sur un petit écran');
  await dialog.getByRole('button', { name: 'Envoyer' }).click();
  const named = await eventually(() => server.tables.Feedback.find((item) => /est fausse/.test(item.text)), 'le deuxième retour est enregistré');
  assert.equal(named.text, 'La facture de [patient] [patient] est fausse sur un petit écran', 'patient cité hors de son dossier');

  const admin = await open('claire', 'Dashboard');
  await admin.getByRole('button', { name: /^Notifications/ }).click();
  await admin.getByText('Retour urgent').click();
  const row = admin.getByRole('listitem').filter({ hasText: 'reste flou' });
  await row.getByRole('button', { name: 'Pas prévu' }).click();
  await admin.getByLabel('Pourquoi ?').fill('Le document a été numérisé en basse qualité.');
  await admin.getByRole('button', { name: 'Répondre' }).click();
  await row.waitFor({ state: 'detached' });
  await admin.getByRole('listitem').filter({ hasText: 'Imprimer la liste' }).getByRole('button', { name: 'D\'accord' }).click();
  await admin.getByText('Accord donné, à faire').waitFor();
  assert.equal(server.tables.Feedback.find((item) => item.id === 'fb-idea').status, 'valide');

  await page.reload();
  await button.click();
  await dialog.getByText('Réponse : Le document a été numérisé en basse qualité.').waitFor();
  await dialog.getByText('Prévu', { exact: true }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('le numéro de version ouvre les nouveautés, que l’administrateur modifie', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const admin = await open('claire', 'Dashboard');
  await admin.getByRole('link', { name: /^Version .*non lues$/ }).click();
  await admin.getByRole('heading', { name: /^FluxMed, version / }).waitFor();
  await admin.getByRole('link', { name: /^Version .*, nouveautés$/ }).waitFor();

  // Ces lignes sont celles d'une version ancienne : la liste montre d'abord les plus récentes.
  const showAll = (page) => page.getByRole('button', { name: 'Voir les versions plus anciennes' }).click();
  await showAll(admin);
  await admin.getByRole('button', { name: 'Modifier', exact: true }).click();
  await admin.getByRole('button', { name: 'Modifier : Page de connexion propre' }).click();
  await admin.getByLabel('Texte', { exact: true }).fill('Une connexion plus claire.');
  await admin.getByRole('button', { name: 'Enregistrer' }).click();
  await admin.getByText('Une connexion plus claire.').waitFor();
  await admin.getByRole('button', { name: 'Cacher : Icônes, titres' }).click();
  await admin.getByRole('button', { name: 'Afficher : Icônes, titres' }).waitFor();
  await admin.getByRole('button', { name: 'Corrigé', exact: true }).first().click();
  await admin.getByLabel('Nouvelle ligne').fill('Une faute de frappe.');
  await admin.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await admin.getByText('Une faute de frappe.').waitFor();
  assert.equal(server.tables.ReleaseEdit.length, 3);

  const doctor = await open('tom', 'Nouveautes?vue=retours', { size: 'phone' });
  await showAll(doctor);
  await doctor.getByText('Une connexion plus claire.').waitFor();
  await doctor.getByText('Une faute de frappe.').waitFor();
  assert.equal(await doctor.getByText('Icônes, titres').count(), 0, 'ligne cachée');
  assert.equal(await doctor.getByRole('button', { name: 'Modifier', exact: true }).count(), 0);
  assert.equal(await doctor.getByRole('tab', { name: 'Retours reçus' }).count(), 0);

  await admin.getByRole('button', { name: 'Texte d\'origine : Une connexion' }).click();
  await admin.getByText('Page de connexion propre à FluxMed.').waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});
