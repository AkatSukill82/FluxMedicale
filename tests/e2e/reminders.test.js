import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, format } from 'date-fns';
import { eventually, startApp } from '../support/browser.js';
import data from './data.js';

const TOMORROW = format(addDays(new Date(), 1), 'yyyy-MM-dd');
const consent = { has_consented: true, data_processing_consent: true, communication_consent: true };
const withEmail = (id, fields) => ({ ...data.Patient.find((p) => p.id === id), telecom: [{ system: 'email', value: `${id}@example.be` }], gdpr_consent: consent, ...fields });
const visit = (id, patientId, time, fields) => ({ ...data.RendezVous[0], id, patient_id: patientId, date: TOMORROW, heure_debut: time, heure_fin: time.replace('00', '30'), statut: 'Planifié', ...fields });
const changes = {
  CabinetConfig: [{ ...data.CabinetConfig[0], appointment_reminder_enabled: true }],
  Patient: [withEmail('helene'), withEmail('marc', { gdpr_consent: { has_consented: true } })],
  RendezVous: [
    visit('sent', 'helene', '09:00', { rappel_pour: `${TOMORROW} 09:00`, rappel_envoye: true, rappel_envoye_le: '2026-06-10T08:26:00Z' }),
    visit('refused', 'marc', '10:00'), visit('manual', 'helene', '14:00'),
  ],
};

test('l’agenda dit si le rappel est parti, ou pourquoi il ne partira pas', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes });
  const page = await open('claire', `Agenda?date=${TOMORROW}`);
  const details = async (time) => {
    await page.getByRole('button', { name: new RegExp(`^${time}`) }).first().click();
    return page.getByRole('dialog');
  };
  await (await details('09:00')).getByText('Rappel envoyé le 10 juin à 10:26.').waitFor();
  await page.getByRole('button', { name: 'Modifier', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Modifier le rendez-vous' });
  await form.getByRole('combobox').first().click();
  await page.getByRole('option', { name: /Delvaux/ }).click();
  await form.getByRole('button', { name: 'Sauvegarder' }).click();
  await eventually(() => server.tables.RendezVous.some((rdv) => rdv.id === 'sent' && rdv.patient_id === 'marc' && !rdv.rappel_envoye), 'l’autre patient n’a rien reçu');
  await form.waitFor({ state: 'detached' });
  const refused = await details('10:00');
  await refused.getByText('Pas de rappel par e-mail.').waitFor();
  assert.equal(await refused.getByRole('button', { name: /rappel/i }).count(), 0, 'pas de nouveau bouton');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('l’administrateur lit la limite de Base44 avant d’allumer, et le refus se voit', async (t) => {
  const { open, server } = await startApp(t, { changes: { ...changes, CabinetConfig: data.CabinetConfig } });
  const page = await open('claire', 'Utilisateurs?onglet=services');
  await page.getByRole('switch', { name: 'Rappel de rendez-vous par e-mail' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(/une formule payante et un nom de domaine/).waitFor();
  for (const box of await dialog.getByRole('checkbox').all()) await box.click();
  await dialog.getByRole('button', { name: 'Allumer' }).click();
  await eventually(() => server.tables.CabinetConfig[0].appointment_reminder_enabled === true, 'service allumé');

  const register = await open('claire', 'Audit');
  await register.getByRole('tab', { name: 'Registres' }).click();
  await register.getByRole('button', { name: 'Créer les lignes de départ' }).click();
  const line = await eventually(() => server.tables.ProcessingActivity?.find(({ name }) => name === 'Service externe : Rappel de rendez-vous par e-mail'), 'ligne au registre');
  assert.ok(line.data_categories.includes('Date et heure du rendez-vous'));
  assert.equal(server.tables.ProcessingActivity.filter(({ name }) => name.startsWith('Service externe')).length, 1, 'les services éteints n’y sont pas');

  server.tables.CabinetConfig[0].appointment_reminder_blocked_at = new Date().toISOString();
  const services = await open('claire', 'Services');
  const notice = services.getByRole('listitem').filter({ hasText: 'Les rappels de rendez-vous ne partent pas' });
  await notice.getByRole('button', { name: /Voir/ }).click();
  await services.getByText(/Base44 n'accepte plus les e-mails aux patients/).waitFor();
});

test('un rappel envoyé à la main, dans la langue du patient, évite celui de la veille', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes });
  const page = await open('claire', 'Patients?patient=helene&tab=admin');
  await page.getByRole('button', { name: 'Modifier la fiche' }).click();
  await page.getByLabel('Langue', { exact: true }).click();
  await page.getByRole('option', { name: 'Néerlandais' }).click();
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await eventually(() => server.tables.Patient.find((p) => p.id === 'helene').langue === 'nl', 'langue enregistrée');

  await page.getByRole('button', { name: 'Rappel de rendez-vous' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Langue de l\'e-mail : néerlandais.').waitFor();
  await dialog.getByLabel('Rendez-vous concerné').click();
  await page.getByRole('option', { name: /14:00/ }).click();
  await dialog.getByRole('button', { name: 'Envoyer l\'e-mail' }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(server.emails.map(({ to, subject }) => [to, subject]), [['helene@example.be', 'Herinnering aan uw afspraak']]);
  assert.doesNotMatch(server.emails[0].text, /Contrôle|Fontaine/);
  const manual = await eventually(() => server.tables.RendezVous.find((rdv) => rdv.id === 'manual' && rdv.rappel_envoye), 'rendez-vous noté');
  assert.equal(manual.rappel_pour, `${TOMORROW} 14:00`);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
