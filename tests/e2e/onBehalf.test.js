import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import data, { people } from './data.js';

for (const size of ['computer', 'phone']) {
  test(`le secrétariat prépare une consultation, le médecin la termine, et on voit qui l’a créée (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t);
    const desk = await open('sofia', 'Patients?patient=marc', { size });
    await desk.getByRole('button', { name: 'Consultation', exact: true }).click();
    const form = desk.getByRole('region', { name: 'Nouvelle consultation' });
    await form.getByLabel('Motif').fill('Toux depuis trois jours');
    await form.getByLabel('Anamnèse').fill('Pas de fièvre');
    await form.getByRole('combobox', { name: 'Médecin' }).getByText('Dr Tom Maes').waitFor(); // celui du rendez-vous du jour
    await form.getByRole('button', { name: 'Transmettre au médecin' }).click();
    await desk.getByRole('status').filter({ hasText: 'Transmise à Dr Tom Maes' }).waitFor();
    const list = desk.getByRole('region', { name: 'Consultations que vous avez préparées' });
    await list.getByText('À terminer par le médecin').waitFor();
    assert.ok(await desk.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rien ne dépasse');
    assert.doesNotMatch(await desk.innerText('body'), /Brouillon de Claire/, 'les consultations du médecin ne se lisent pas');
    const visit = () => server.tables.Consultation.find(({ motif }) => motif === 'Toux depuis trois jours');
    assert.deepEqual([visit().statut, visit().medecin_email, visit().encode_par], ['Brouillon', people.tom.email, 'Sofia Rossi']);

    const doctor = await open('tom', 'Services', { size });
    await doctor.getByRole('listitem').filter({ hasText: 'Consultation de Marc Delvaux à terminer' }).getByRole('button', { name: 'Relire' }).click();
    const writing = doctor.getByRole('region', { name: /^Consultation du/ });
    await writing.getByText('Préparée par Sofia Rossi.').waitFor();
    assert.equal(await writing.getByRole('textbox', { name: /Motif/ }).inputValue(), 'Toux depuis trois jours');
    await writing.getByRole('textbox', { name: /Diagnostic/ }).first().fill('Bronchite');
    await writing.getByRole('button', { name: /^Terminer/ }).click();
    await eventually(() => visit().statut === 'Completee', 'consultation terminée');
    assert.deepEqual([visit().encode_par, visit().diagnostic], ['Sofia Rossi', 'Bronchite']);

    const record = await open('tom', 'Patients?patient=marc', { size });
    if (size === 'phone') await record.getByRole('button', { name: 'Consultations et labo' }).click();
    await record.getByRole('button', { name: /Toux depuis trois jours/ }).first().click();
    await record.getByText(/Créée par Sofia Rossi/).first().waitFor();
    await desk.reload();
    await desk.getByRole('button', { name: 'Consultation', exact: true }).click();
    await list.getByText('Dans le dossier', { exact: true }).waitFor();
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('l’assistant atteste au nom de son maître de stage, avec les deux noms', async (t) => {
  const User = data.User.map((user) => (['claire', 'tom'].includes(user.id) ? { ...user, prestations_habituelles: ['101032'] } : user));
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User } });
  const master = await open('claire', 'ProfilMedecin?onglet=cabinet');
  await master.getByRole('switch', { name: 'Dr Tom Maes' }).click();
  await master.getByRole('alertdialog').getByRole('button', { name: 'Autoriser' }).click();
  await master.getByText(/Votre assistant depuis le/).waitFor();

  const page = await open('tom', 'Patients?patient=marc', { size: 'tablet' });
  await page.getByRole('button', { name: 'Facturation', exact: true }).click();
  const form = page.getByRole('region', { name: 'Nouvelle attestation' });
  await form.getByRole('combobox', { name: 'Au nom de' }).getByText('Dr Claire Fontaine, maître de stage').waitFor();
  await form.getByText(/Code 101032/).waitFor();
  const print = form.getByRole('checkbox', { name: 'Imprimer le reçu' });
  if (await print.isChecked()) await print.click();
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  const invoice = await eventually(() => server.tables.Invoice?.[0], 'attestation enregistrée');
  assert.deepEqual(
    [invoice.medecin_id, invoice.stagiaire_id, invoice.stagiaire_nihii, invoice.maitre_stage_nihii],
    ['claire', 'tom', people.tom.numero_inami, people.claire.numero_inami],
  );
  const billing = await open('claire', 'Facturation');
  await billing.getByRole('button', { name: /Marc Delvaux/ }).first().click();
  const sheet = billing.getByRole('dialog');
  await sheet.getByText('Visite faite par').waitFor();
  await sheet.getByText('Dr Tom Maes').first().waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});
