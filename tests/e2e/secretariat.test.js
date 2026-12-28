import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import data, { people } from './data.js';

const doctors = data.User.map((user) => (['claire', 'tom'].includes(user.id) ? { ...user, prestations_habituelles: ['101032'] } : user));
/** Sofia facture déjà pour ces médecins. */
const allowed = (...ids) => ({
  User: doctors.map((user) => (user.id === 'sofia' ? { ...user, facture_pour: ids } : user)),
  BillingMandate: ids.map((id) => ({
    id: `m-${id}`, cabinet_id: 'oak', medecin_id: id, medecin_email: people[id].email, secretaire_id: 'sofia', secretaire_email: people.sofia.email, statut: 'active', debut: '2026-01-05T09:00:00.000Z',
  })),
});

test('le médecin autorise son secrétariat, qui facture alors en son nom', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User: doctors } });
  const before = await open('sofia', 'Patients?patient=helene', { size: 'tablet' });
  await before.getByRole('heading', { name: 'Hélène Vandamme' }).waitFor();
  assert.equal(await before.getByRole('button', { name: 'Facturation', exact: true }).count(), 0);
  assert.equal(await before.getByRole('link', { name: 'Facturation' }).count(), 0);

  const doctor = await open('claire', 'ProfilMedecin?onglet=cabinet');
  await doctor.getByRole('switch', { name: 'Sofia Rossi' }).click();
  await doctor.getByText('Votre certificat et son mot de passe ne lui sont jamais donnés.', { exact: false }).waitFor();
  await doctor.getByRole('button', { name: 'Autoriser' }).click();
  await doctor.getByText(/Facture en votre nom depuis le/).waitFor();

  const desk = await open('sofia', 'Patients?patient=helene', { size: 'tablet' });
  await desk.getByRole('button', { name: 'Facturation', exact: true }).click();
  const form = desk.getByRole('region', { name: 'Nouvelle attestation' });
  await form.getByText('au nom de Dr Claire Fontaine', { exact: false }).waitFor();
  await form.getByText(/Code 101032/).waitFor();
  assert.equal(await form.getByText(/Me proposer ceci d'office/).count(), 0, 'les habitudes du médecin ne se changent pas d’ici');
  await form.getByRole('checkbox', { name: 'Patient BIM' }).click();
  await eventually(() => server.tables.Patient.find((p) => p.id === 'helene' && p.bim), 'BIM retenu dans la fiche');
  await form.getByRole('checkbox', { name: 'Imprimer le reçu' }).click();
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await desk.getByText('Attestation enregistrée au nom de Dr Claire Fontaine').waitFor();
  const [invoice] = server.tables.Invoice;
  assert.deepEqual([invoice.medecin_id, invoice.provider_id, invoice.encode_par, invoice.patient_name], ['claire', people.claire.email, 'Sofia Rossi', 'Hélène Vandamme']);
  assert.equal(server.tables.Payment.length, 1);

  await doctor.goto(doctor.url().replace(/ProfilMedecin.*/, 'Facturation'));
  await doctor.getByRole('button', { name: /Hélène Vandamme/ }).click();
  await doctor.getByRole('dialog').getByText('Créée par').waitFor();
  await doctor.getByRole('dialog').getByText('Sofia Rossi').waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('la page Facturation du secrétariat : payer, annuler, envoyer, sans les recettes du médecin', async (t) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date());
  const invoice = (id, doctor, fields) => ({
    id, created_by: people[doctor].email, created_by_id: doctor, created_date: `${today}T06:00:00.000Z`, cabinet_id: 'oak', medecin_id: doctor, provider_id: people[doctor].email,
    invoice_number: id, patient_id: 'helene', patient_name: 'Hélène Vandamme', invoice_date: today, type: 'EATTEST', payment_method: 'CARD', status: 'NOT_SENT', total_amount: 3000, amount_paid: 0,
    invoice_lines: [{ id: 'l', description: 'Consultation', nomenclature_code: '101032', quantity: 1, unit_price: 3000, amount: 3000 }], ...fields,
  });
  const { open, server, problems, serverProblems } = await startApp(t, {
    changes: {
      ...allowed('claire', 'tom'),
      Invoice: [
        invoice('due', 'claire'), invoice('dear', 'claire', { type: 'EFACT', status: 'PENDING', patient_contribution: 1250, insurance_contribution: 1750 }), invoice('mine', 'tom', { patient_name: 'Marc Delvaux', patient_id: 'marc', encode_par: 'Sofia Rossi', encode_par_id: 'sofia', invoice_lines: [{ id: 'l', description: 'Erreur de saisie', nomenclature_code: '101032', quantity: 1, unit_price: 3000, amount: 3000 }] }),
        invoice('third', 'tom', { patient_name: 'Marc Delvaux', patient_id: 'marc', type: 'EFACT', status: 'PENDING', total_amount: 2350, patient_contribution: 600, insurance_contribution: 1750, invoice_lines: [{ id: 'l', description: 'Consultation', nomenclature_code: '101032', quantity: 1, unit_price: 2350, amount: 2350 }] }),
      ],
    },
  });
  const page = await open('sofia', 'Dashboard', { size: 'tablet' });
  await page.getByRole('link', { name: 'Facturation' }).click();
  await page.getByRole('button', { name: /Hélène Vandamme/ }).first().waitFor();
  assert.equal(await page.getByText(/^Reçu en/).count(), 0, 'pas les recettes du médecin');
  assert.equal(await page.getByRole('button', { name: /comptable/ }).count(), 0);
  await page.getByText(/Dr Tom Maes/).first().waitFor();

  await page.getByRole('button', { name: 'Noter le paiement de Hélène Vandamme' }).first().click();
  await page.getByRole('button', { name: 'Bancontact' }).click();
  await eventually(() => server.tables.Invoice.find(({ id, amount_paid }) => id === 'due' && amount_paid === 3000), 'paiement noté');

  await page.getByRole('button', { name: /Marc Delvaux.*Erreur de saisie/ }).click();
  const details = page.getByRole('dialog');
  await details.getByText('Dr Tom Maes').waitFor();
  assert.equal(await details.getByRole('button', { name: 'Modifier' }).count(), 0);
  await details.getByRole('button', { name: "Annuler l'attestation" }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: "Annuler l'attestation" }).click();
  await eventually(() => server.tables.Invoice.find(({ id, status }) => id === 'mine' && status === 'CANCELLED'), 'annulée');

  await page.getByRole('button', { name: 'Voir', exact: true }).click();
  await page.getByText("l'envoi utilisera le certificat de chaque médecin, sans vous le donner", { exact: false }).waitFor();
  await page.getByText('Rien ne part encore', { exact: false }).waitFor();
  assert.equal(await page.getByRole('checkbox', { name: /Hélène Vandamme/ }).count(), 2, 'celle qui attend, et celle donnée sur papier');
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 2, 'le papier ne part pas sans être choisi');
  await page.getByRole('button', { name: 'Marquer comme transmises' }).click();
  const summary = page.getByRole('dialog');
  await summary.getByText('FluxMed n\'envoie rien aux mutuelles.', { exact: false }).waitFor();
  assert.equal(await summary.getByRole('button', { name: /numéros de lot/ }).count(), 0);
  await summary.getByRole('button', { name: /transmises/ }).click();
  await eventually(() => server.tables.InvoiceBatch?.[0]?.status === 'SENT', 'envoi classé');
  assert.deepEqual([server.tables.InvoiceBatch.length, server.tables.InvoiceBatch[0].medecin_id, server.tables.InvoiceBatch[0].encode_par], [1, 'tom', 'Sofia Rossi']);
  // Un prix au-dessus du tarif officiel ne part pas : la raison est écrite sous le nom du patient.
  await page.getByRole('listitem').filter({ hasText: 'Hélène Vandamme' }).getByText(/30,00\s€ demandés, le tarif officiel est de .* Un médecin conventionné garde le tarif officiel\./).waitFor();
  assert.equal(server.tables.Invoice.find(({ id }) => id === 'dear').status, 'PENDING');
  await page.getByRole('button', { name: /^Envoyé/ }).click();
  await page.getByRole('listitem').filter({ hasText: 'Marc Delvaux' }).getByText(/Notée envoyée le .* par Sofia Rossi/).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('depuis l’agenda, l’attestation prend le médecin du rendez-vous', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: allowed('claire', 'tom') });
  const page = await open('sofia', 'Agenda', { size: 'tablet' });
  await page.getByRole('button', { name: /Marc Delvaux/ }).first().click();
  await page.getByRole('link', { name: 'Attestation' }).click();
  const form = page.getByRole('region', { name: 'Nouvelle attestation' });
  await form.getByRole('combobox', { name: 'Au nom de' }).getByText('Dr Tom Maes').waitFor();
  assert.doesNotMatch(page.url(), /@|attestation/, 'ni e-mail ni action dans l’adresse');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('une demande d’ordonnance passe du secrétariat au médecin, et la réponse revient', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const desk = await open('sofia', 'Patients?patient=marc', { size: 'phone' });
  await desk.getByRole('button', { name: 'Autres actions' }).click();
  await desk.getByRole('menuitem', { name: "Demande d'ordonnance" }).click();
  const form = desk.getByRole('dialog', { name: "Demande d'ordonnance" });
  await form.getByLabel('Ce que le patient demande').fill('Son médicament pour la tension');
  await form.getByRole('combobox', { name: 'Pour' }).click();
  await desk.getByRole('option', { name: 'Dr Tom Maes' }).click();
  await form.getByRole('button', { name: 'Transmettre' }).click();
  await desk.getByText('Demande transmise au médecin').waitFor();

  const other = await open('claire', 'Services');
  await other.getByRole('heading', { name: 'État des services' }).waitFor();
  await other.waitForLoadState('networkidle');
  assert.equal(await other.getByText('Son médicament pour la tension').count(), 0, 'la demande est pour Tom');
  // Un ancien favori de la page Ordonnances mène à la même liste.
  const doctor = await open('tom', 'Prescriptions');
  const request = doctor.getByRole('listitem').filter({ hasText: 'Demandé au secrétariat : Son médicament pour la tension' });
  await request.filter({ hasText: 'Médicaments de Marc Delvaux' }).getByRole('button', { name: 'Ouvrir' }).click();
  await doctor.getByRole('region', { name: 'Demandes pour ce patient' }).getByRole('button', { name: 'Décider' }).click();
  const review = doctor.getByRole('dialog', { name: 'Marc Delvaux' });
  await review.getByText(/Transmis par Sofia Rossi/).waitFor();
  await review.getByLabel(/Mot pour le secrétariat/).fill('Prenez rendez-vous');
  await review.getByRole('button', { name: 'Ne pas prescrire' }).click();
  await doctor.getByText('Le secrétariat est prévenu').waitFor();
  assert.equal(server.tables.PrescriptionRenewalRequest.find((r) => r.transmise_par_id).status, 'DENIED');
  const note = server.tables.Notification.find((n) => n.recipient_email === people.sofia.email);
  assert.match(note.message, /^Marc Delvaux : Dr Tom Maes ne fait pas l'ordonnance\. Prenez rendez-vous$/);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

const field = (scope, label) => scope.getByLabel(label, { exact: true });
/** Fichier de l'eID Viewer, avec une personne inventée. */
const eidFile = ({ niss, family, given, born, street, zip, city }) => ({
  name: 'carte.eid', mimeType: 'application/xml',
  buffer: Buffer.from(`<?xml version="1.0"?><eid><identity nationalnumber="${niss}" dateofbirth="${born}" gender="female"><name>${family}</name><firstname>${given}</firstname></identity><address><streetandnumber>${street}</streetandnumber><zip>${zip}</zip><municipality>${city}</municipality></address></eid>`),
});
const validNiss = (base) => `${base}${String(97 - (Number(base) % 97)).padStart(2, '0')}`;

for (const size of ['tablet', 'phone']) {
  test(`le secrétariat crée un patient, puis corrige sa fiche (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t);
    const page = await open('sofia', 'Patients', { size });
    await page.getByRole('button', { name: 'Nouveau patient' }).click();
    const form = page.getByRole('dialog', { name: 'Nouveau patient' });
    await field(form, 'Nom').fill('Peeters');
    await field(form, 'Prénom').fill('Nora');
    await field(form, 'Date de naissance').fill('1991-04-12');
    await field(form, 'Sexe').click();
    await page.getByRole('option', { name: 'Femme' }).click();
    await field(form, 'GSM (facultatif)').fill('0470 00 00 21');
    await form.getByRole('button', { name: 'Créer le dossier' }).click();
    await page.getByRole('heading', { name: 'Nora Peeters' }).waitFor();
    const [nora] = server.tables.Patient;
    assert.deepEqual([nora.cabinet_id, nora.created_by_id, nora.statut, nora.telecom[0].value], ['oak', undefined, 'Actif', '0470 00 00 21']);

    await page.getByRole('button', { name: 'Modifier la fiche' }).click();
    const file = page.getByRole('form', { name: 'Fiche du patient' });
    await field(file, 'Mutuelle').fill('Mutualité inventée');
    await field(file, 'Rue et numéro').fill('Rue Neuve 2');
    await field(file, 'Code postal').fill('5000');
    await field(file, 'Commune').fill('Namur');
    assert.equal(await file.getByLabel(/Allergies|Volontés|Médecin traitant/).count(), 0);
    await file.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('Fiche enregistrée').waitFor();
    await page.getByText('Rue Neuve 2, 5000 Namur').waitFor();
    assert.deepEqual([nora.mutuelle, nora.address[0].city, nora.name[0].family], ['Mutualité inventée', 'Namur', 'Peeters']);
    assert.deepEqual(server.tables.AuditLog.filter(({ action }) => /PATIENT_(BY|CORRECTED)/.test(action)).map(({ action }) => action), ['SERVER_PATIENT_CORRECTED_BY_SECRETARIAT', 'SERVER_PATIENT_BY_SECRETARIAT']);

    const doctor = await open('tom', `Patients?patient=${nora.id}`);
    await doctor.getByRole('heading', { name: 'Nora Peeters' }).waitFor();
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('la carte eID remplit la fiche pour le secrétariat, et ne remplace jamais une adresse connue', async (t) => {
  const known = validNiss('640210002');
  const Patient = data.Patient.map((patient) => (patient.id === 'helene' ? { ...patient, identifier: [{ system: 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin', value: known }] } : patient));
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient } });
  const page = await open('sofia', 'Dashboard', { size: 'tablet' });
  const read = async (card) => {
    await page.locator('input[type=file][accept*=".eid"]').first().setInputFiles(eidFile(card));
    await page.getByRole('alertdialog').getByRole('button', { name: 'Lire la carte' }).click();
  };
  await read({ niss: validNiss('910412002'), family: 'Peeters', given: 'Nora', born: '19910412', street: 'Rue Neuve 2', zip: '5000', city: 'Namur' });
  await page.getByRole('heading', { name: 'Nora Peeters' }).waitFor();
  const [nora] = server.tables.Patient;
  assert.deepEqual([nora.birthDate, nora.gender, nora.address[0].city, nora.identifier[0].value, nora.created_by_id], ['1991-04-12', 'female', 'Namur', validNiss('910412002'), undefined]);

  await page.goto(page.url().replace(/Patients.*/, 'Dashboard'));
  await read({ niss: known, family: 'Vandamme', given: 'Hélène', born: '19640210', street: 'Ailleurs 1', zip: '1000', city: 'Bruxelles' });
  await page.getByRole('heading', { name: 'Hélène Vandamme' }).waitFor();
  assert.deepEqual(server.tables.Patient.find(({ id }) => id === 'helene').address, data.Patient[0].address);
  assert.equal(server.tables.Patient.length, data.Patient.length + 1);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

for (const size of ['tablet', 'phone']) {
  test(`un prix trop haut est refusé par le serveur, et l’écran dit pourquoi (${size})`, async (t) => {
    const { User, BillingMandate } = allowed('claire', 'tom');
    const { open, server, problems, serverProblems } = await startApp(t, { changes: { BillingMandate, User: User.map((user) => (user.id === 'claire' ? { ...user, is_conventionne: false } : user)) } });
    const page = await open('sofia', 'Patients?patient=helene', { size });
    await page.getByRole('button', { name: 'Facturation', exact: true }).click();
    const form = page.getByRole('region', { name: 'Nouvelle attestation' });
    const choose = async (name) => { await form.getByRole('combobox', { name: 'Au nom de' }).click(); await page.getByRole('option', { name }).click(); await form.getByText(/Code 101032/).waitFor(); };
    await choose('Dr Tom Maes');
    await form.getByText('Tiers payant, frais fixes', { exact: true }).click();
    assert.equal(await form.getByRole('checkbox', { name: /Tarif libre/ }).count(), 0, 'Tom est conventionné : pas de prix libre au secrétariat');

    await choose('Dr Claire Fontaine');
    await form.getByRole('button', { name: /^Changer le prix/ }).click();
    await form.getByLabel('Honoraire en euros').fill('50');
    await form.getByRole('checkbox', { name: 'Imprimer le reçu' }).click();
    // Claire devient conventionnée pendant la saisie.
    server.tables.User.find(({ id }) => id === 'claire').is_conventionne = true;
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText(/50,00\s€ demandés, le tarif officiel est de .* Un médecin conventionné garde le tarif officiel\./).waitFor();
    assert.equal(server.tables.Invoice.length, 0);

    server.tables.User.find(({ id }) => id === 'claire').is_conventionne = false;
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('Attestation enregistrée au nom de Dr Claire Fontaine').waitFor();
    assert.equal(server.tables.Invoice[0].total_amount, 5000);
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('sans autorisation, le secrétariat la demande au médecin, qui trouve où décider', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('sofia', 'ProfilMedecin?onglet=cabinet', { size: 'phone' });
  await page.getByRole('listitem').filter({ hasText: 'Dr Tom Maes' }).getByRole('button', { name: "Demander l'accord" }).click();
  await page.getByRole('listitem').filter({ hasText: 'Dr Tom Maes' }).getByText('Demandé').waitFor();
  await eventually(() => server.tables.Notification?.some((n) => n.recipient_email === people.tom.email && n.link === 'ProfilMedecin?onglet=cabinet'), 'demande reçue');
  const doctor = await open('tom', 'ProfilMedecin?onglet=cabinet');
  await doctor.getByRole('switch', { name: 'Sofia Rossi' }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});
