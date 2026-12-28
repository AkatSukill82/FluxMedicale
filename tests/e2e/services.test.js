import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

const HOUR = 3_600_000;
const stopped = { id: 'run-1', created_date: new Date(Date.now() - 50 * HOUR).toISOString(), name: 'notificationScheduler', watched_since: new Date(Date.now() - 50 * HOUR).toISOString(), last_success_at: new Date(Date.now() - 20 * HOUR).toISOString() };

test('le médecin retrouve sa consultation pas terminée et la reprend', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Dashboard');
  await page.getByRole('link', { name: 'Consultation de Marc Delvaux pas terminée' }).click();
  await page.getByRole('button', { name: 'Reprendre' }).click();
  const visit = page.getByRole('region', { name: /^Consultation du/ });
  await visit.getByRole('textbox', { name: /Motif/ }).waitFor();
  assert.equal(await visit.getByRole('textbox', { name: /Motif/ }).inputValue(), 'Brouillon de Claire');
  assert.ok(!page.url().includes('reprise'), 'recharger la page ne rouvre pas la consultation');
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  await eventually(() => server.tables.Consultation.find((c) => c.id === 'consult-draft' && c.statut !== 'Brouillon'), 'consultation terminée');
  assert.equal(server.tables.Consultation.filter((c) => c.patient_id === 'marc').length, 1);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('l’accueil reste vide quand il n’y a rien à régler', async (t) => {
  const { open } = await startApp(t);
  const page = await open('tom', 'Dashboard');
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(await page.getByText(/à régler|pas terminée/).count(), 0);
});

test('des rappels arrêtés se relancent d’un bouton, par l’administrateur seulement', async (t) => {
  const { open, server } = await startApp(t, { changes: { AutomationRun: [stopped], Consultation: [] } });
  const doctor = await open('tom', 'Services');
  await doctor.getByText(/vérifiez vous-même les labos/).waitFor();
  assert.equal(await doctor.getByRole('button', { name: 'Relancer' }).count(), 0);
  const page = await open('claire', 'Services');
  await page.getByRole('button', { name: 'Relancer' }).click();
  await page.getByText('Les rappels sont repassés').waitFor();
  await page.getByText(/Dernier passage aujourd'hui/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Relancer' }).count(), 0);
  assert.equal(server.tables.Notification.filter((n) => n.link === 'Services').length, 1);
});

test('sans internet, la page le dit au lieu d’accuser les services', async (t) => {
  const { open } = await startApp(t);
  const page = await open('tom', 'Services');
  await page.getByText('Pas de panne en Belgique', { exact: true }).waitFor();
  await page.context().setOffline(true);
  await page.getByText('Cet appareil n\'a plus internet').waitFor();
  assert.equal(await page.getByText('Fonctionne', { exact: true }).count(), 0);
  await page.context().setOffline(false);
  await page.getByText('Pas de panne en Belgique', { exact: true }).waitFor();
});

test('une panne de l’app arrive chez l’administrateur sans que le médecin écrive', async (t) => {
  const { open, server } = await startApp(t, { faults: { failOnce: 'LabResult' } });
  const page = await open('tom', 'Patients?patient=marc&tab=labo');
  await page.getByRole('button', { name: 'Encoder un résultat' }).click();
  const form = page.getByRole('form');
  await form.getByLabel('Laboratoire').fill('Labo Dinant');
  await form.getByLabel('Ligne 1 : analyse').fill('CRP');
  await form.getByLabel('CRP : valeur').fill('12');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText(/ce n'est pas vous/).waitFor();
  const fault = await eventually(() => server.tables.Feedback.find((f) => f.kind === 'panne'), 'panne notée');
  assert.deepEqual([fault.page, fault.text], ['Patients/labo', 'Une demande au serveur a échoué : POST LabResult, code 500.']);
  assert.ok(!/marc|delvaux|tom|maes/i.test(JSON.stringify(fault)));

  const admin = await open('claire', 'Nouveautes?vue=retours');
  await admin.getByText(/POST LabResult, code 500/).waitFor();
  await admin.getByRole('button', { name: 'Ne plus signaler' }).click();
  await eventually(() => server.tables.Feedback.find((f) => f.id === fault.id && f.status === 'refuse'), 'panne écartée');
});
