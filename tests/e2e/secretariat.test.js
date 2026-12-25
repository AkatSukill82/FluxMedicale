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
  assert.equal(await before.getByRole('button', { name: 'Attestation', exact: true }).count(), 0);
  assert.equal(await before.getByRole('link', { name: 'Facturation' }).count(), 0);

  const doctor = await open('claire', 'ProfilMedecin?onglet=cabinet');
  await doctor.getByRole('switch', { name: 'Sofia Rossi' }).click();
  await doctor.getByText('Votre certificat et son mot de passe ne lui sont jamais donnés.', { exact: false }).waitFor();
  await doctor.getByRole('button', { name: 'Autoriser' }).click();
  await doctor.getByText(/Facture en votre nom depuis le/).waitFor();

  const desk = await open('sofia', 'Patients?patient=helene', { size: 'tablet' });
  await desk.getByRole('button', { name: 'Attestation', exact: true }).click();
  const form = desk.getByRole('dialog', { name: 'Attestation' });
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
  await doctor.getByRole('dialog').getByText('Encodée par :').waitFor();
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
        invoice('due', 'claire'), invoice('mine', 'tom', { patient_name: 'Marc Delvaux', patient_id: 'marc', encode_par: 'Sofia Rossi', encode_par_id: 'sofia', invoice_lines: [{ id: 'l', description: 'Erreur de saisie', nomenclature_code: '101032', quantity: 1, unit_price: 3000, amount: 3000 }] }),
        invoice('third', 'tom', { patient_name: 'Marc Delvaux', patient_id: 'marc', type: 'EFACT', status: 'PENDING', patient_contribution: 0, insurance_contribution: 3000 }),
      ],
    },
  });
  const page = await open('sofia', 'Dashboard', { size: 'tablet' });
  await page.getByRole('link', { name: 'Facturation' }).click();
  await page.getByRole('button', { name: /Hélène Vandamme/ }).first().waitFor();
  assert.equal(await page.getByText(/^Reçu en/).count(), 0, 'pas les recettes du médecin');
  assert.equal(await page.getByRole('button', { name: /comptable/ }).count(), 0);
  await page.getByText(/Dr Tom Maes/).first().waitFor();

  await page.getByRole('button', { name: 'Noter le paiement de Hélène Vandamme' }).click();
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
  await page.getByRole('button', { name: /transmises|Tout/ }).first().click();
  await eventually(() => server.tables.InvoiceBatch?.[0]?.status === 'SENT', 'envoi classé');
  assert.deepEqual([server.tables.InvoiceBatch[0].medecin_id, server.tables.InvoiceBatch[0].encode_par], ['tom', 'Sofia Rossi']);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('depuis l’agenda, l’attestation prend le médecin du rendez-vous', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: allowed('claire', 'tom') });
  const page = await open('sofia', 'Agenda', { size: 'tablet' });
  await page.getByRole('button', { name: /Marc Delvaux/ }).first().click();
  await page.getByRole('link', { name: 'Attestation' }).click();
  const form = page.getByRole('dialog', { name: 'Attestation' });
  await form.getByRole('combobox', { name: 'Au nom de' }).getByText('Dr Tom Maes').waitFor();
  assert.doesNotMatch(page.url(), /@|attestation/, 'ni e-mail ni action dans l’adresse');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('une demande d’ordonnance passe du secrétariat au médecin, et la réponse revient', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const desk = await open('sofia', 'Patients?patient=marc', { size: 'phone' });
  await desk.getByRole('button', { name: "Demande d'ordonnance" }).click();
  const form = desk.getByRole('dialog', { name: "Demande d'ordonnance" });
  await form.getByLabel('Ce que le patient demande').fill('Son médicament pour la tension');
  await form.getByRole('combobox', { name: 'Pour' }).click();
  await desk.getByRole('option', { name: 'Dr Tom Maes' }).click();
  await form.getByRole('button', { name: 'Transmettre' }).click();
  await desk.getByText('Demande transmise au médecin').waitFor();

  const doctor = await open('tom', 'Prescriptions');
  await doctor.getByText('Demandé au secrétariat : Son médicament pour la tension').waitFor();
  await doctor.getByRole('listitem').filter({ hasText: 'Son médicament pour la tension' }).getByRole('button', { name: 'Décider' }).click();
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
