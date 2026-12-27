import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import data from './data.js';

const helene = data.Patient.find(({ id }) => id === 'helene');
/** Le même patient, noté une seconde fois par Tom : autre adresse, autre allergie, une consultation. */
const double = {
  ...helene, id: 'helene2', created_by: 'tom.maes@example.be', created_by_id: 'tom', allergies: 'Latex', antecedents_medicaux: 'Asthme', medicaments_actuels: '',
  address: [{ line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }], groupe_sanguin: 'A+',
};
const visit = { ...data.Consultation[0], id: 'consult-2', patient_id: 'helene2', created_by_id: 'tom', created_by: 'tom.maes@example.be', motif: 'Toux', diagnostic: 'Bronchite' };
const Patient = [...data.Patient, double];
const Consultation = [...data.Consultation, visit];

const NOTICE = 'Un autre dossier porte le même nom et la même date de naissance.';
const chooseOther = async (page, search, name) => {
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: 'Réunir avec un autre dossier' }).click();
  const dialog = page.getByRole('dialog', { name: 'Réunir deux dossiers' });
  await dialog.getByLabel("L'autre dossier de ce patient").fill(search);
  await dialog.getByRole('button', { name }).click();
  return dialog;
};

for (const size of ['computer', 'phone']) {
  test(`comparer deux dossiers du même patient, choisir, réunir (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient, Consultation } });
    const page = await open('claire', 'Patients?patient=helene', { size });
    const file = (id) => server.tables.Patient.find((p) => p.id === id);

    await page.getByText(NOTICE).waitFor();
    await page.getByRole('button', { name: 'Comparer' }).click();
    const dialog = page.getByRole('dialog', { name: 'Réunir deux dossiers' });
    const [mine, theirs] = ['Rue des Tilleuls 14, 5000 Namur', 'Rue Neuve 2, 1000 Bruxelles'].map((name) => dialog.getByRole('radio', { name }));
    await theirs.waitFor();
    assert.ok(await mine.isChecked(), 'ce dossier par défaut');
    for (const text of ['Pénicilline', 'Latex', 'Asthme', 'A+']) await dialog.getByText(text, { exact: true }).waitFor();
    await dialog.getByRole('listitem').filter({ hasText: /Consultations\s*1/ }).waitFor();
    assert.equal(file('helene2').fusionne_dans, undefined, 'comparer n’écrit rien');
    const isTooWide = await dialog.evaluate((box) => box.scrollWidth > box.clientWidth + 1);
    assert.equal(isTooWide, false, 'rien ne dépasse');

    await theirs.check();
    await dialog.getByRole('button', { name: 'Réunir les deux dossiers' }).click();
    await page.getByText('Les deux dossiers sont réunis').waitFor();
    await dialog.waitFor({ state: 'detached' });
    await page.getByText(NOTICE).waitFor({ state: 'detached' });
    const kept = file('helene');
    assert.deepEqual([kept.address[0].city, kept.allergies, kept.groupe_sanguin, kept.fusion_avec], ['Bruxelles', 'Pénicilline, Latex', 'A+', '']);
    assert.match(kept.notes_importantes, /Adresse : Rue des Tilleuls 14, 5000 Namur/);
    assert.equal(file('helene2').fusionne_dans, 'helene');
    assert.ok(server.tables.Consultation.every(({ patient_id: id }) => id !== 'helene2'));

    // Un ancien lien mène au dossier gardé.
    const old = await open('tom', 'Patients?patient=helene2', { size });
    await old.waitForURL(/patient=helene(&|$)/);
    await old.getByRole('heading', { level: 1, name: 'Hélène Vandamme' }).waitFor();
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('choisir l’autre dossier : une autre personne est signalée, un partage différent est refusé', async (t) => {
  const { open, server, problems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene');
  const dialog = await chooseOther(page, 'delvaux', /Marc Delvaux/);
  await dialog.getByRole('alert').filter({ hasText: /une seule personne/ }).waitFor();
  await dialog.getByRole('button', { name: 'Changer de patient' }).click();
  await dialog.getByLabel("L'autre dossier de ce patient").fill('lambert');
  await dialog.getByRole('button', { name: /Jeanne Lambert/ }).click();
  await dialog.getByRole('alert').filter({ hasText: /refuse le partage dans un seul/ }).waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Réunir les deux dossiers' }).count(), 0);
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.ok(server.tables.Patient.every((patient) => !patient.fusionne_dans && !patient.fusion_avec));
  assert.deepEqual(problems, []);
});

test('une réunion coupée se termine depuis le dossier gardé', async (t) => {
  const cut = Patient.map((p) => ({ ...p, ...(p.id === 'helene' && { fusion_avec: 'helene2', fusion_etape: 0 }), ...(p.id === 'helene2' && { fusionne_dans: 'helene' }) }));
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient: cut, Consultation } });
  const page = await open('claire', 'Patients?patient=helene');
  const banner = page.getByRole('alert').filter({ hasText: 'Ce dossier est incomplet' });
  await banner.getByRole('button', { name: 'Terminer' }).click();
  await eventually(() => server.tables.Consultation.every(({ patient_id: id }) => id !== 'helene2'), 'consultation déplacée');
  await banner.waitFor({ state: 'detached' });
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('nouveau patient déjà connu : prévenu, sans être bloqué', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('tom', 'Patients');
  await page.getByRole('button', { name: 'Nouveau patient' }).click();
  const form = page.getByRole('dialog', { name: 'Nouveau patient' });
  const field = (label) => form.getByLabel(label, { exact: true });
  await field('Nom').fill('VANDAMME');
  await field('Prénom').fill('Helene');
  await field('Date de naissance').fill(helene.birthDate);
  await field('Sexe').click();
  await page.getByRole('option', { name: 'Femme' }).click();
  await form.getByRole('button', { name: 'Créer le dossier' }).click();
  await form.getByRole('alert').filter({ hasText: 'Un dossier porte déjà ce nom' }).waitFor();
  assert.equal(server.tables.Patient.length, data.Patient.length);
  await form.getByRole('button', { name: 'Créer quand même' }).click();
  await form.waitFor({ state: 'detached' });
  assert.equal(server.tables.Patient.length, data.Patient.length + 1);
  await page.getByText(NOTICE).waitFor();
});

test('le secrétariat ne réunit pas de dossiers', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: { Patient } });
  const page = await open('sofia', 'Patients?patient=helene');
  await page.getByRole('heading', { level: 1, name: 'Hélène Vandamme' }).waitFor();
  assert.equal(await page.getByText(NOTICE).count(), 0);
  const more = page.getByRole('button', { name: 'Autres actions' });
  if (await more.count()) {
    await more.click();
    assert.equal(await page.getByRole('menuitem', { name: 'Réunir avec un autre dossier' }).count(), 0);
  }
  assert.deepEqual([...problems, ...serverProblems()], []);
});
