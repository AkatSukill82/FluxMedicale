import assert from 'node:assert/strict';
import { test } from 'node:test';
import data, { people } from './data.js';
import { eventually, startApp } from '../support/browser.js';

/** Dossier repris d'un ancien logiciel, sans contact depuis 1985. */
const imported = (id, fields) => ({ id, created_by: people.tom.email, created_by_id: 'tom', created_date: '2026-10-01T09:00:00.000Z', cabinet_id: 'oak', import_ref: `ref-${id}`, ...fields });
const changes = {
  Patient: [...data.Patient, imported('albert', { name: [{ use: 'official', family: 'Noirhomme', given: ['Albert'] }], gender: 'male', birthDate: '1920-03-04', statut: 'Actif' })],
  Consultation: [...data.Consultation, imported('visit-1985', { patient_id: 'albert', medecin_email: people.tom.email, date_consultation: '1985-06-07T09:00:00.000Z', motif: 'Toux', statut: 'Completee' })],
  PatientDocument: [imported('scan', { patient_id: 'albert', title: 'Ancien dossier', document_type: 'autre', document_date: '1985-06-07', file_uri: 'prive/scan', file_name: 'scan.pdf' })],
};

for (const size of ['tablet', 'phone']) {
  test(`un médecin efface un dossier de plus de 30 ans (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t, { changes });
    const page = await open('tom', 'ProfilMedecin', { size });
    await page.getByRole('button', { name: 'Autres réglages' }).click();
    await page.getByRole('menuitem', { name: 'Dossiers de plus de 30 ans' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Dernier contact le 07/06/1985').waitFor();
    assert.equal(await dialog.getByRole('listitem').count(), 1, 'aucun dossier récent');
    await dialog.getByRole('button', { name: 'Effacer le dossier de Albert Noirhomme' }).click();
    await dialog.getByRole('heading', { name: 'Effacer le dossier de Albert Noirhomme ?' }).waitFor();
    assert.match(await dialog.getByRole('link', { name: "Exporter d'abord" }).getAttribute('href'), /patient=albert/);
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    assert.ok(server.tables.Patient.some((p) => p.id === 'albert'), 'rien sans confirmation');
    await dialog.getByRole('button', { name: 'Effacer le dossier de Albert Noirhomme' }).click();
    await dialog.getByRole('button', { name: 'Effacer le dossier', exact: true }).click();
    await page.getByText('Un document joint reste chez Base44').waitFor();
    await eventually(() => !server.tables.Patient.some((p) => p.id === 'albert'), 'fiche effacée');
    assert.deepEqual([server.tables.PatientDocument.length, server.tables.FileToErase.map((f) => f.adresse)], [0, ['prive/scan']]);
    await dialog.getByText('Aucun dossier sans contact depuis plus de 30 ans.').waitFor();
    assert.ok(server.tables.Consultation.some((c) => c.patient_id === 'helene'), 'les autres restent');
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('le secrétariat n’a pas cette liste', async (t) => {
  const { open } = await startApp(t, { changes });
  const page = await open('sofia', 'ProfilMedecin?conservation=1');
  await page.getByRole('tab', { name: 'Affichage' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Autres réglages' }).count(), 0);
  assert.equal(await page.getByText('Dossiers de plus de 30 ans').count(), 0);
});
