import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import data, { people } from './data.js';

const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const noor = { id: 'noor', email: 'noor.aziz@example.be', full_name: 'Noor Aziz', role: 'user', fonction: 'infirmier', ...OAK };
const amelie = { id: 'amelie', email: 'amelie.gilles@example.be', full_name: 'Amélie Gilles', role: 'user', fonction: 'secretaire', ...OAK };
/** Sofia est secrétaire médicale et facture pour Tom. */
const team = {
  User: [...data.User.map((user) => (user.id === 'sofia' ? { ...user, fonction: 'secretaire_medicale', facture_pour: ['tom'] } : user.id === 'tom' ? { ...user, prestations_habituelles: ['101032'] } : user)), noor, amelie],
  BillingMandate: [{
    id: 'm-tom', cabinet_id: 'oak', medecin_id: 'tom', medecin_email: people.tom.email, secretaire_id: 'sofia', secretaire_email: people.sofia.email, statut: 'active', debut: '2026-01-05T09:00:00.000Z',
  }],
};
const fits = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rien ne dépasse');

for (const size of ['computer', 'phone']) {
  test(`du rendez-vous à la facture : la secrétaire prépare, le médecin complète, la secrétaire médicale facture (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t, { changes: team });
    const visit = () => server.tables.Consultation.find(({ rendez_vous_id: id }) => id === 'rdv-2');

    const desk = await open('amelie', 'Agenda', { size });
    await desk.getByRole('button', { name: /Marc Delvaux/ }).first().click();
    await desk.getByRole('link', { name: 'Préparer la consultation' }).click();
    const form = desk.getByRole('region', { name: /^Pour le rendez-vous du .* à 10:00$/ });
    assert.equal(await form.getByLabel('Motif').inputValue(), 'Tension', 'le motif du rendez-vous est repris');
    assert.equal(await form.getByLabel(/Examen|Diagnostic|Traitement/).count(), 0, 'elle n’écrit pas la partie du médecin');
    await form.getByLabel('Ce que dit le patient').fill('Vertiges le matin depuis lundi');
    await fits(desk);
    await form.getByRole('button', { name: 'Transmettre au médecin' }).click();
    await desk.getByRole('status').filter({ hasText: 'Transmise à Dr Tom Maes' }).waitFor();
    assert.deepEqual([visit().statut, visit().medecin_email, visit().encode_par, visit().anamnese], ['Brouillon', people.tom.email, 'Amélie Gilles', 'Vertiges le matin depuis lundi']);
    assert.equal(await desk.getByRole('button', { name: 'Facturation', exact: true }).count(), 0, 'elle ne facture pas');
    await desk.goto(desk.url().replace(/Patients.*/, 'Agenda'));
    await desk.getByRole('button', { name: /Marc Delvaux/ }).first().click();
    await desk.getByText('Consultation préparée par Amélie Gilles').waitFor();
    await desk.getByRole('link', { name: 'Corriger la consultation' }).waitFor();

    const doctor = await open('tom', 'Agenda', { size });
    await doctor.getByRole('button', { name: /Marc Delvaux/ }).first().click();
    await doctor.getByRole('link', { name: 'Commencer la consultation' }).click();
    const writing = doctor.getByRole('region', { name: /^Consultation du/ });
    await writing.getByText('Préparée par Amélie Gilles.').waitFor();
    assert.equal(await writing.getByRole('textbox', { name: /Motif/ }).inputValue(), 'Tension');
    await writing.getByRole('textbox', { name: /Diagnostic/ }).first().fill('Hypotension');
    // Le médecin laisse la facture à son secrétariat.
    const bill = writing.getByRole('checkbox', { name: /attestation/i });
    if (await bill.count() && await bill.first().isChecked()) await bill.first().click();
    await writing.getByRole('button', { name: /^Terminer/ }).click();
    await eventually(() => visit().statut === 'Completee', 'consultation terminée');
    assert.equal(server.tables.Consultation.filter(({ patient_id: id, medecin_email: email }) => id === 'marc' && email === people.tom.email).length, 1, 'une seule consultation');

    if (server.tables.Invoice?.length) server.tables.Invoice.length = 0;
    visit().facture_id = '';
    const billing = await open('sofia', 'Facturation', { size });
    const list = billing.getByRole('region', { name: /Visites à facturer/ });
    await list.getByText('Marc Delvaux').waitFor();
    await fits(billing);
    await list.getByRole('button', { name: 'Facturer' }).click();
    const invoiceForm = billing.getByRole('region', { name: 'Nouvelle attestation' });
    await invoiceForm.getByText(/^Visite du .* chez Dr Tom Maes$/).waitFor();
    await invoiceForm.getByText(/Code 101032/).waitFor();
    const print = invoiceForm.getByRole('checkbox', { name: 'Imprimer le reçu' });
    if (await print.isChecked()) await print.click();
    await invoiceForm.getByRole('button', { name: 'Enregistrer' }).click();
    const invoice = await eventually(() => server.tables.Invoice?.[0], 'attestation enregistrée');
    assert.deepEqual([invoice.medecin_id, invoice.encode_par], ['tom', 'Sofia Rossi']);
    assert.equal(visit().facture_id, invoice.id);
    await billing.goto(billing.url().replace(/Patients.*/, 'Facturation'));
    await billing.getByRole('heading', { name: 'À faire' }).waitFor();
    assert.equal(await list.count(), 0, 'la visite facturée quitte la liste');
    assert.deepEqual([...problems, ...serverProblems()], []);
  });

  test(`le médecin demande un soin, l’infirmière le fait et le note, le médecin le lit (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t, { changes: team });
    const doctor = await open('tom', 'Patients?patient=marc&tab=soins', { size });
    const asking = doctor.getByRole('region', { name: 'Demander un soin' });
    await asking.getByRole('button', { name: 'Prise de sang' }).click();
    await asking.getByLabel('Précisions').fill('Ionogramme, à jeun');
    await fits(doctor);
    await asking.getByRole('button', { name: 'Demander le soin' }).click();
    await doctor.getByRole('status').filter({ hasText: "L'équipe infirmière est prévenue." }).waitFor();
    const [order] = server.tables.NursingOrder;
    assert.deepEqual([order.acte, order.medecin_id, order.statut, order.patient_id], ['sang', 'tom', 'active', 'marc']);

    const nurse = await open('noor', 'Dashboard', { size });
    await nurse.getByRole('region', { name: 'Soins à faire' }).getByRole('link', { name: /Marc Delvaux/ }).click();
    const noting = nurse.getByRole('region', { name: 'Noter un soin' });
    await noting.getByRole('checkbox', { name: /Prise de sang/ }).click();
    await noting.getByRole('button', { name: 'Tension et mesures' }).click();
    await noting.getByLabel('Tension, maximum').fill('142');
    await noting.getByLabel('Tension, minimum').fill('88');
    await noting.getByLabel('Observations').fill('Deux tubes, bien supporté');
    await noting.getByRole('checkbox', { name: 'Demander au médecin de le lire' }).click();
    if (!await noting.getByRole('combobox', { name: 'Médecin' }).getByText('Dr Tom Maes').count()) {
      await noting.getByRole('combobox', { name: 'Médecin' }).click();
      await nurse.getByRole('option', { name: 'Dr Tom Maes' }).click();
    }
    await fits(nurse);
    await noting.getByRole('button', { name: 'Enregistrer le soin' }).click();
    await nurse.getByRole('status').filter({ hasText: "C'est dans le dossier." }).waitFor();
    const [care] = server.tables.NursingCare;
    assert.deepEqual([care.actes.toSorted(), care.infirmier_nom, care.a_voir], [['parametres', 'sang'], 'Noor Aziz', true]);
    assert.equal(server.tables.NursingOrder[0].statut, 'faite');
    assert.ok(server.tables.VitalSigns.some(({ patient_id: id }) => id === 'marc'), 'la tension est dans les mesures');
    // Rien de ce qui revient au médecin.
    for (const name of ['Consultation', 'Facturation']) assert.equal(await nurse.getByRole('button', { name, exact: true }).count(), 0);

    const services = await open('tom', 'Services', { size });
    await services.getByRole('listitem').filter({ hasText: 'Soins infirmiers de Marc Delvaux' }).getByRole('button', { name: 'Ouvrir' }).click();
    await services.getByText('Deux tubes, bien supporté').waitFor();
    await services.getByRole('button', { name: "J'ai lu" }).click();
    await eventually(() => server.tables.NursingCare[0].vu_par === 'Tom Maes', 'soin lu');
    const record = await open('tom', 'Patients?patient=marc', { size });
    if (size === 'phone') await record.getByRole('button', { name: 'Consultations et labo' }).click();
    await record.getByRole('button', { name: /Tension et mesures/ }).first().click();
    await record.getByText('Deux tubes, bien supporté').waitFor();
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('l’infirmière note une allergie, vaccine selon la procédure, et reste devant une porte fermée quand le patient refuse', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: team });
  const page = await open('noor', 'Patients?patient=helene', { size: 'tablet' });
  await page.getByRole('button', { name: 'Allergie' }).click();
  const form = page.getByRole('form', { name: 'Nouvelle allergie' });
  await form.getByLabel('Allergique à').fill('Latex');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await eventually(() => server.tables.Allergy.some(({ allergen, patient_id: id }) => allergen === 'Latex' && id === 'helene'), 'allergie notée');
  await page.getByText(/Latex/).first().waitFor();

  await page.getByRole('button', { name: 'Soins', exact: true }).click();
  const noting = page.getByRole('region', { name: 'Noter un soin' });
  await noting.getByRole('button', { name: 'Vaccin', exact: true }).click();
  await noting.getByRole('checkbox', { name: 'Selon la procédure écrite du cabinet' }).click();
  await noting.getByLabel('Vaccin donné').fill('Grippe');
  await noting.getByLabel('Numéro de lot').fill('AB12');
  await noting.getByRole('button', { name: 'Enregistrer le soin' }).click();
  await page.getByRole('status').filter({ hasText: "C'est dans le dossier." }).waitFor();
  assert.ok(server.tables.Vaccination.some(({ lot_number: lot, administered_by: by }) => lot === 'AB12' && by === 'Noor Aziz'));
  assert.equal(server.tables.NursingCare[0].base, 'procedure');

  await page.goto(page.url().replace(/Patients.*/, 'Patients'));
  await page.getByText(/Vandamme/).first().waitFor();
  assert.equal(await page.getByText(/Lambert/).count(), 0, 'le patient qui refuse le partage reste invisible');
  await page.goto(page.url().replace(/Patients.*/, 'Soins'));
  await page.getByRole('heading', { name: 'Soins à faire' }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('l’administrateur choisit le métier en invitant, puis le change', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: team });
  const page = await open('claire', 'Utilisateurs');
  const row = () => page.locator('div.border').filter({ has: page.getByRole('heading', { name: 'Noor Aziz' }) }).last();
  await row().getByText('Infirmier(ère)').waitFor();
  await page.getByRole('button', { name: 'Modifier le rôle de Noor Aziz' }).click();
  await page.getByRole('combobox', { name: 'Nouveau rôle' }).click();
  await page.getByRole('option', { name: 'Secrétaire', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmer' }).click();
  await eventually(() => server.tables.User.find(({ id }) => id === 'noor').fonction === 'secretaire', 'métier changé');
  assert.deepEqual([...problems, ...serverProblems()], []);
});
