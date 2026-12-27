import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { addDays, addMonths, addYears, format, subDays } from 'date-fns';
import { readPdfLines } from '../../src/components/import/parse/pdfText.js';
import { eventually, startApp } from '../support/browser.js';

const today = new Date();
const day = (date) => format(date, 'yyyy-MM-dd');
const shown = (date) => format(date, 'dd/MM/yyyy');
/** Commencé il y a 14 mois : la deuxième année court depuis deux mois, et la première est encore dans ses six mois. */
const start = addMonths(today, -14);
const trajectory = (id, patient_id, kind, more) => ({
  id, patient_id, kind, status: 'EN_COURS', start_date: day(start), created_by: 'claire.fontaine@example.be', created_by_id: 'claire', created_date: '2026-01-10T09:00:00.000Z', cabinet_id: 'oak', ...more,
});
const choose = async (scope, page, label, option) => {
  await scope.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
};

for (const size of ['computer', 'phone']) {
  test(`un trajet de soins se note dans la carte, et les échéances se comptent sur le dossier (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t);
    const page = await open('claire', 'Patients?patient=helene', { size });
    const side = page.getByRole('region', { name: 'Résumé du patient' });
    await side.getByText('Aucun trajet en cours.').waitFor();
    await side.getByRole('button', { name: 'Ajouter : Trajet de soins' }).click();
    const form = side.getByRole('region', { name: 'Trajet de soins' });
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.getByRole('alert').getByText('Choisissez le trajet.').waitFor();
    await choose(form, page, 'Trajet', 'Trajet de soins, diabète de type 2');
    await form.getByText('La date que la mutualité vous a confirmée.').waitFor();
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.getByRole('alert').getByText(/^Indiquez la date de début/).waitFor();
    await form.getByLabel('Début').fill(day(start));
    await form.getByLabel('Spécialiste', { exact: true }).fill('Dr Inventé');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });

    const [saved] = server.tables.CareTrajectory;
    assert.deepEqual([saved.patient_id, saved.kind, saved.status, saved.start_date, saved.specialist_name, saved.specialist_seen_on, saved.cabinet_id],
      ['helene', 'DIABETE', 'EN_COURS', day(start), 'Dr Inventé', undefined, 'oak']);
    await side.getByText(`En cours depuis le ${shown(start)}`).waitFor();
    // La consultation d'il y a trente jours compte ; le brouillon et les autres patients, non.
    await side.getByText('1 dans le dossier', { exact: true }).waitFor();
    await side.getByText(`Du ${shown(addYears(start, 1))} au ${shown(subDays(addYears(start, 2), 1))}`).waitFor();
    assert.equal(await side.getByText('Pas trouvée dans le dossier').count(), 2, 'spécialiste : cette année et la précédente');
    await side.getByText(/^Compte encore jusqu/).waitFor();
    await side.getByText(/Rien ne lui est envoyé d.ici\./).waitFor();
    assert.equal(await side.getByText(/manquant|en retard/i).count(), 1, 'seule la tâche du médecin est en retard, jamais un soin');

    await side.getByRole('button', { name: 'Modifier : Trajet de soins' }).click();
    await form.getByLabel('Dernière consultation chez le spécialiste').fill(day(addDays(today, -10)));
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await side.getByText(`Notée le ${shown(addDays(today, -10))}`).first().waitFor();
    assert.equal(await side.getByText('Pas trouvée dans le dossier').count(), 0, 'elle compte aussi pour l’année précédente');
    assert.equal(await side.evaluate((node) => node.scrollWidth > node.clientWidth + 1), false, 'rien ne dépasse');

    await side.getByRole('button', { name: 'Modifier : Trajet de soins' }).click();
    await choose(form, page, 'État', 'Terminé');
    await form.getByLabel('Fin').fill(day(today));
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await side.getByText(`Terminé le ${shown(today)}`).waitFor();
    await side.getByText('Aucun trajet en cours.').waitFor();
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('la mention de l’ordonnance : proposée si le trajet est en cours, cochée par le médecin, imprimée', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, {
    changes: { CareTrajectory: [trajectory('t1', 'helene', 'DIABETE'), trajectory('t2', 'marc', 'DIABETE_DEMARRAGE'), trajectory('t3', 'marc', 'RENAL', { status: 'EN_ATTENTE', start_date: undefined })] },
  });
  const prescribe = async (patient, { ticked }) => {
    const known = new Set(server.tables.Prescription.map(({ id }) => id));
    const page = await open('claire', `Patients?patient=${patient}&tab=ordonnances`);
    const editor = page.getByRole('region', { name: 'Nouvelle ordonnance' });
    await editor.getByLabel('Rechercher un médicament').fill('Produit inventé 10 mg');
    await editor.getByRole('button', { name: 'Ajouter « Produit inventé 10 mg » tel quel' }).click();
    await editor.getByRole('button', { name: '1x/jour (matin)' }).click();
    await editor.getByLabel(/Durée du traitement/).fill('30');
    const box = editor.getByRole('checkbox', { name: 'Imprimer « trajet de soins diabète (TSD) »' });
    if (patient === 'marc') {
      await page.waitForLoadState('networkidle');
      assert.equal(await editor.getByRole('group', { name: 'Mention à imprimer' }).count(), 0, 'ni pour un trajet de démarrage, ni avant l’accord de la mutualité');
    } else assert.equal(await box.isChecked(), false, 'jamais cochée d’avance');
    if (ticked) {
      await box.click();
      await editor.getByText(/ne remplace pas l.accord du médecin-conseil/).waitFor();
    }
    await editor.getByRole('button', { name: "Enregistrer l'ordonnance" }).click();
    const saved = await eventually(() => server.tables.Prescription.find(({ id }) => !known.has(id)), 'ordonnance enregistrée');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger', exact: true }).click()]);
    const { lines } = await readPdfLines(new Uint8Array(fs.readFileSync(await download.path())));
    await page.close();
    return { saved, text: lines.map((line) => line.text).join('\n') };
  };
  const plain = await prescribe('helene', { ticked: false });
  assert.equal(plain.saved.trajectory_mentions, undefined);
  assert.doesNotMatch(plain.text, /trajet de soins/i);
  const marked = await prescribe('helene', { ticked: true });
  assert.deepEqual(marked.saved.trajectory_mentions, ['TSD']);
  assert.match(marked.text, /trajet de soins diabète \(TSD\)/);
  assert.doesNotMatch((await prescribe('marc', { ticked: false })).text, /trajet/i);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('à la fin d’une consultation, la mention se coche avant d’imprimer', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { CareTrajectory: [trajectory('t1', 'marc', 'RENAL')] } });
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  await visit.getByRole('textbox', { name: /Motif/ }).fill('Contrôle');
  await visit.getByRole('button', { name: 'Ordonnance' }).click();
  await visit.getByLabel('Rechercher un médicament').fill('Produit inventé 10 mg');
  await visit.getByRole('button', { name: 'Ajouter « Produit inventé 10 mg » tel quel' }).click();
  await visit.getByRole('button', { name: '1x/jour (matin)' }).click();
  await visit.getByLabel(/Durée du traitement/).fill('30');
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  await page.getByRole('heading', { name: 'Consultation enregistrée' }).waitFor();
  const box = page.getByRole('checkbox', { name: 'Imprimer « trajet de soins insuffisance rénale chronique (TSI) »' });
  await box.waitFor();
  assert.equal(await box.isChecked(), false, 'jamais cochée d’avance');
  await box.click();
  await eventually(() => server.tables.Prescription.find((p) => p.patient_id === 'marc' && p.trajectory_mentions?.[0] === 'TSI'), 'mention gardée avec l’ordonnance');
  await eventually(() => box.isChecked(), 'case cochée une fois enregistrée');
  assert.deepEqual([...problems, ...serverProblems()], []);
});
