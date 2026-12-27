import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, subDays } from 'date-fns';
import data from './data.js';
import { withFullRecord } from './fullRecord.js';
import { startApp } from '../support/browser.js';

const day = (back) => format(subDays(new Date(), back), 'yyyy-MM-dd');
const mine = { created_by: 'tom.maes@example.be', created_by_id: 'tom', cabinet_id: 'oak', patient_id: 'georges' };

/** Georges a rendez-vous aujourd'hui : diabète codé, labo pas encore lu, ordonnance de trois mois presque finie. */
export const expected = {
  ...withFullRecord,
  MedicalHistory: withFullRecord.MedicalHistory.map((h) => (h.id === 'georges-diabete' ? { ...h, icd10_code: 'E11' } : h)),
  LabResult: withFullRecord.LabResult.map((r) => (r.id === 'georges-lab' ? { ...r, sample_date: day(3), read_at: undefined } : r)),
  Prescription: withFullRecord.Prescription.map((p) => (p.id === 'georges-rx' ? { ...p, date_prescription: `${day(80)}T10:00:00Z` } : p)),
  RendezVous: [{ ...data.RendezVous[1], id: 'rdv-georges', patient_id: 'georges', heure_debut: '08:40', heure_fin: '09:00', motif: 'Suivi du diabète' }, ...data.RendezVous],
};

test('la visite préparée : de la liste du jour à l’ordonnance prête, sans rien retaper', { timeout: 120_000 }, async (t) => {
  const app = await startApp(t, { changes: expected });
  const page = await app.open('tom', 'Dashboard', { size: 'computer' });
  const today = page.getByRole('region', { name: /^Visites préparées/ });
  await today.getByRole('link', { name: /08:40.*Lemaire.*1 labo à lire.*5 médicaments à renouveler/ }).click();

  const file = page.getByRole('region', { name: 'Fiche ouverte' });
  await file.getByRole('heading', { name: 'Visite préparée' }).waitFor();
  await file.getByRole('button', { name: /Labo Namur.*HbA1c 7,6 %/ }).waitFor();
  await file.getByText('Albumine dans les urines').waitFor();
  assert.equal(await file.getByRole('checkbox', { checked: true }).count(), 0, 'rien n’est coché d’avance');
  for (const name of [/Bisoprolol 5 mg/, /Metformine 850 mg/]) await file.getByRole('checkbox', { name }).check();
  await file.getByRole('button', { name: /Commencer la consultation 2 médicaments/ }).click();

  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  for (const name of ['Bisoprolol 5 mg', 'Metformine 850 mg']) await visit.getByText(name, { exact: true }).filter({ visible: true }).first().waitFor();
  assert.equal(await visit.getByText('Apixaban 5 mg', { exact: true }).filter({ visible: true }).count(), 0);
  assert.deepEqual([...app.problems, ...app.serverProblems()], []);
});

test('le secrétariat ne voit ni la liste préparée ni la visite', { timeout: 60_000 }, async (t) => {
  const app = await startApp(t, { changes: expected });
  const page = await app.open('sofia', 'Dashboard', { size: 'computer' });
  await page.getByRole('searchbox').or(page.getByRole('combobox')).first().waitFor();
  assert.equal(await page.getByText('Visites préparées').count(), 0);
  assert.deepEqual([...app.problems, ...app.serverProblems()], []);
});
