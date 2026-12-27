import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, subDays } from 'date-fns';
import { antibioticPeriods } from '../../src/components/barometers/barometers.js';
import { barometersToSend } from '../../src/components/barometers/due.js';
import { startApp } from '../support/browser.js';
import data, { people } from './data.js';

/** Hélène a un diabète codé et un labo récent ; Marc a un diabète écrit sans code. */
const by = (id, patient_id, fields) => ({ id, created_by: people.claire.email, created_by_id: 'claire', created_date: `${format(subDays(new Date(), 90), 'yyyy-MM-dd')}T10:00:00.000Z`, cabinet_id: 'oak', patient_id, ...fields });
const period = antibioticPeriods(format(new Date(), 'yyyy-MM-dd')).last;
const changes = {
  Patient: data.Patient.map((p) => ({ ...p, dmg_au_cabinet: true })),
  MedicalHistory: [
    by('h1', 'helene', { type: 'maladie_chronique', title: 'Diabète de type 2', icd10_code: 'E11.9', is_active: true }),
    by('h2', 'marc', { type: 'maladie_chronique', title: 'Diabète de type 2', is_active: true }),
  ],
  Consultation: [...data.Consultation, by('ab', 'marc', { medecin_email: people.claire.email, date_consultation: `${period.to}T09:00:00.000Z`, motif: 'Toux', diagnostic: 'Bronchite\nR78 Bronchite aiguë (CISP2)', statut: 'Completee' })],
  Prescription: [...data.Prescription, by('ab-rx', 'marc', { medecin_email: people.claire.email, date_prescription: `${period.to}T09:05:00.000Z`, tracking_status: 'COMPLETED', medicaments: [{ nom_produit: 'Amoxicilline 1 g', posologie: '3 par jour' }] })],
};

test('les baromètres : les chiffres du cabinet, qui il manque, et rien d’envoyé', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes });
  const page = await open('claire', 'Statistiques', { size: 'tablet' });
  await page.getByRole('tab', { name: 'Baromètres' }).click();
  await page.getByText("FluxMed n'envoie rien lui-même.", { exact: false }).waitFor();
  const row = (name) => page.getByRole('listitem').getByRole('button', { name });
  await row(/^HbA1c.*1 sur 1/).waitFor();
  await row(/^Examen des pieds.*0 sur 1/).waitFor();
  await page.getByText('1 patient n\'est pas compté.', { exact: false }).waitFor();

  await page.getByRole('button', { name: 'Voir qui' }).click();
  await page.getByRole('heading', { name: 'Diabète : sans code' }).waitFor();
  await page.getByRole('button', { name: 'Retour aux baromètres' }).click();
  await row(/^Examen des pieds/).click();
  await page.getByRole('heading', { name: 'Diabète : Examen des pieds' }).waitFor();
  await page.getByRole('button', { name: 'Retour aux baromètres' }).click();

  await page.getByRole('button', { name: /^Antibiotiques/ }).click();
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Bronchite, bronchiolite' }) });
  await card.getByRole('button', { name: 'Âges et patients' }).click();
  await card.getByRole('link', { name: /Marc Delvaux.*Amoxicilline 1 g/ }).waitFor();
  const collection = page.getByRole('region', { name: 'Dernière collecte' });
  await collection.getByText('Pas encore créé').waitFor();
  assert.equal(await collection.getByRole('button', { name: 'Télécharger les totaux' }).count(), 0, 'il faut d’abord le créer');
  await collection.getByRole('button', { name: 'Créer le baromètre' }).click();
  await collection.getByText(/^Créé le .* par Claire Fontaine\. Pas encore envoyé/).waitFor();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger les totaux' }).click()]);
  const text = await (await import('node:fs/promises')).readFile(await file.path(), 'utf8');
  assert.match(text, /"R78";"75 ans et plus";.*"1";"1";"1";"0"/);
  assert.doesNotMatch(text, /Delvaux|Marc/);
  await collection.getByRole('button', { name: 'Noter comme envoyé' }).click();
  await collection.getByText(/^Envoyé le .*, noté par Claire Fontaine/).waitFor();
  const [report] = server.tables.BarometerReport;
  assert.deepEqual([server.tables.BarometerReport.length, report.cabinet_id, report.barometer, report.envoye_par], [1, 'oak', 'antibiotiques', 'Claire Fontaine']);
  assert.doesNotMatch(JSON.stringify(report.totals), /Delvaux|Marc/);
  assert.ok(server.tables.AuditLog.some(({ action }) => action === 'ANALYSIS_PATIENTS_VIEW'), 'voir les noms laisse une trace');

  await page.getByRole('button', { name: /^Qualité du dossier/ }).click();
  await page.getByText('ne sont pas publics', { exact: false }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un spécialiste n’a pas les baromètres de médecine générale', async (t) => {
  const { open, problems } = await startApp(t, { changes: { User: data.User.map((u) => (u.id === 'claire' ? { ...u, specialite: 'Cardiologie' } : u)) } });
  const page = await open('claire', 'Statistiques?onglet=barometres');
  await page.getByRole('button', { name: 'Nouvelle analyse' }).waitFor();
  assert.equal(await page.getByRole('tab', { name: 'Baromètres' }).count(), 0);
  assert.deepEqual(problems, []);
});

test('les baromètres sont pour l’administrateur : lui seul a l’onglet, et le rappel à la connexion', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const waiting = barometersToSend([], format(new Date(), 'yyyy-MM-dd'));
  const reminder = (page) => page.getByRole('alertdialog', { name: /baromètres? à envoyer/ });
  for (const person of ['tom', 'sofia']) {
    const page = await open(person, 'Dashboard', { hasReminder: true });
    await page.waitForLoadState('networkidle');
    assert.equal(await reminder(page).count(), 0, person);
  }
  const doctor = await open('tom', 'Statistiques?onglet=barometres');
  await doctor.getByRole('tab', { name: 'Mes patients DMG' }).waitFor();
  assert.equal(await doctor.getByRole('tab', { name: 'Baromètres' }).count(), 0);

  const page = await open('claire', 'Dashboard', { hasReminder: true, size: 'phone' });
  if (waiting.length) {
    await reminder(page).getByText(waiting[0].name).waitFor();
    await reminder(page).getByRole('button', { name: 'Voir les baromètres' }).click();
    await page.getByRole('region', { name: 'Dernière collecte' }).waitFor();
    assert.equal(await reminder(page).count(), 0);
  } else {
    await page.waitForLoadState('networkidle');
    assert.equal(await reminder(page).count(), 0, 'pas de collecte récente');
  }
  assert.equal((server.tables.BarometerReport || []).length, 0);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
