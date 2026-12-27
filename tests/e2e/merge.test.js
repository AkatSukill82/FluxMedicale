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

const NOTICE = 'Ce patient semble avoir 2 dossiers. Les fusionner ?';
const chooseOther = async (page, search, name) => {
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: 'Fusionner avec un autre dossier' }).click();
  const dialog = page.getByRole('dialog', { name: 'Fusionner 2 dossiers' });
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
    for (const text of ['Numéro national manquant', 'Adresse différente']) await page.getByText(text, { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Comparer' }).click();
    const dialog = page.getByRole('dialog', { name: 'Fusionner 2 dossiers' });
    const [mine, theirs] = ['Rue des Tilleuls 14, 5000 Namur', 'Rue Neuve 2, 1000 Bruxelles'].map((name) => dialog.getByRole('radio', { name }));
    await theirs.waitFor();
    assert.ok(await mine.isChecked(), 'ce dossier par défaut');
    for (const text of ['Pénicilline', 'Latex', 'Asthme', 'A+']) await dialog.getByText(text, { exact: true }).waitFor();
    await dialog.getByRole('listitem').filter({ hasText: /Consultations\s*1/ }).waitFor();
    assert.equal(file('helene2').fusionne_dans, undefined, 'comparer n’écrit rien');
    const isTooWide = await dialog.evaluate((box) => box.scrollWidth > box.clientWidth + 1);
    assert.equal(isTooWide, false, 'rien ne dépasse');

    await theirs.check();
    await dialog.getByRole('button', { name: 'Fusionner ces 2 dossiers' }).click();
    await page.getByText('Les dossiers sont fusionnés').waitFor();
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
  assert.equal(await dialog.getByRole('button', { name: 'Fusionner ces 2 dossiers' }).count(), 0);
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
    assert.equal(await page.getByRole('menuitem', { name: 'Fusionner avec un autre dossier' }).count(), 0);
  }
  assert.deepEqual([...problems, ...serverProblems()], []);
});

const SSIN = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';
const niss = (value) => ({ identifier: [{ system: SSIN, value }] });
const marc = { ...data.Patient.find(({ id }) => id === 'marc'), ...niss('80050200105') };
const others = data.Patient.filter(({ id }) => id !== 'marc');
const elsewhere = { address: [{ line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }] };

test('quatre points pareils : fusionné sans question, depuis la liste ou depuis le dossier', async (t) => {
  const twin = { ...marc, id: 'marc2', name: [{ use: 'official', family: 'DELVAUX', given: ['Marc'] }], allergies: 'Latex' };
  for (const [path, kept, gone] of [['Patients', 'marc', 'marc2'], ['Patients?patient=marc2', 'marc2', 'marc']]) {
    const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient: [...others, marc, twin] } });
    const page = await open('tom', path);
    await page.getByText('1 dossier en double a été fusionné').waitFor();
    const file = (id) => server.tables.Patient.find((p) => p.id === id);
    assert.equal(file(gone).fusionne_dans, kept);
    assert.match(file(kept).allergies, /Aspirine/);
    assert.match(file(kept).allergies, /Latex/);
    await eventually(async () => await page.getByText(/plusieurs dossiers|semble avoir/).count() === 0, 'aucune question');
    assert.deepEqual([...problems, ...serverProblems()], []);
  }
});

for (const size of ['computer', 'phone']) {
  test(`trois dossiers, une adresse différente : l’app demande, puis les fusionne ensemble (${size})`, async (t) => {
    const Three = [...others, marc, { ...marc, id: 'marc2', ...elsewhere, groupe_sanguin: 'A+' }, { ...marc, id: 'marc3', identifier: [], allergies: 'Latex' }];
    const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient: Three } });
    const page = await open('tom', 'Patients', { size });
    await page.getByText('1 patient semble avoir plusieurs dossiers. Les fusionner ?').waitFor();
    assert.ok(server.tables.Patient.every((p) => !p.fusionne_dans), 'rien sans réponse');
    await page.getByRole('link', { name: 'Vérifier' }).click();
    const card = page.getByRole('region', { name: /Delvaux/ });
    for (const text of ['Numéro national manquant', 'Adresse différente']) await card.getByRole('rowheader', { name: text }).waitFor();
    assert.equal(await card.getByRole('cell', { name: 'Rue Neuve 2, 1000 Bruxelles' }).count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'rien ne dépasse');
    assert.equal(await card.getByRole('table').evaluate((table) => table.offsetWidth > table.parentElement.clientWidth), false, 'le tableau tient dans sa carte');
    await card.getByRole('button', { name: 'Fusionner ces 3 dossiers' }).click();

    const dialog = page.getByRole('dialog', { name: 'Fusionner 3 dossiers' });
    await dialog.getByRole('radio', { name: 'Rue Neuve 2, 1000 Bruxelles' }).check();
    assert.equal(await dialog.evaluate((box) => box.scrollWidth > box.clientWidth + 1), false, 'rien ne dépasse');
    await dialog.getByRole('button', { name: 'Fusionner ces 3 dossiers' }).click();
    await page.getByText('Les dossiers sont fusionnés').waitFor();
    await page.getByText('Aucun dossier en double.').waitFor();
    const file = (id) => server.tables.Patient.find((p) => p.id === id);
    assert.deepEqual(['marc2', 'marc3'].map((id) => file(id).fusionne_dans), ['marc', 'marc']);
    assert.deepEqual([file('marc').address[0].city, file('marc').groupe_sanguin], ['Bruxelles', 'A+']);
    assert.match(file('marc').allergies, /Latex/);
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('« ce sont deux personnes » : la question ne revient plus, et le mauvais numéro est signalé', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient: [...others, marc, { ...marc, id: 'marc2', name: [{ use: 'official', family: 'Delvaux', given: ['Luc'] }] }] } });
  const page = await open('tom', 'Patients?vue=doublons');
  await page.getByRole('rowheader', { name: 'Prénom différent' }).waitFor();
  await page.getByRole('button', { name: 'Ce sont deux personnes' }).click();
  await page.getByText(/Un des deux numéros nationaux est faux/).waitFor();
  await page.getByText('Aucun dossier en double.').waitFor();
  assert.deepEqual(server.tables.Patient.find(({ id }) => id === 'marc').dossiers_distincts, ['marc2']);
  const other = await open('claire', 'Patients?patient=marc2');
  await other.getByRole('heading', { level: 1, name: 'Luc Delvaux' }).waitFor();
  await other.waitForTimeout(500);
  assert.equal(await other.getByText(NOTICE).count(), 0);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('deux numéros valides : il faut choisir avant de fusionner', async (t) => {
  const { open, server } = await startApp(t, { changes: { Patient: [...others, marc, { ...marc, id: 'marc2', ...niss('85073003328') }] } });
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByText('Numéro national différent', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Comparer' }).click();
  const dialog = page.getByRole('dialog', { name: 'Fusionner 2 dossiers' });
  const merge = dialog.getByRole('button', { name: 'Fusionner ces 2 dossiers' });
  await dialog.getByRole('alert').filter({ hasText: "Regardez la carte d'identité" }).waitFor();
  assert.ok(await merge.isDisabled());
  await dialog.getByRole('radio', { name: '85.07.30-033.28' }).check();
  await merge.click();
  await page.getByText('Les dossiers sont fusionnés').waitFor();
  assert.deepEqual(server.tables.Patient.find(({ id }) => id === 'marc').identifier.map(({ value }) => value), ['85073003328']);
});

test('créer un patient dont le numéro existe : pareil, son dossier s’ouvre ; nouvelle adresse, l’app demande', async (t) => {
  const known = { ...marc, birthDate: '1980-05-02' };
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient: [...others, known] } });
  const page = await open('tom', 'Patients');
  const fill = async (street, postalCode, city) => {
    await page.getByRole('button', { name: 'Nouveau patient' }).click();
    const form = page.getByRole('dialog', { name: 'Nouveau patient' });
    for (const [label, value] of [['Nom', 'Delvaux'], ['Prénom', 'Marc'], ['Date de naissance', '1980-05-02'], ['Rue et numéro (facultatif)', street], ['Code postal', postalCode], ['Commune', city], ['Numéro national (facultatif)', '80.05.02-001.05']]) await form.getByLabel(label, { exact: true }).fill(value);
    await form.getByLabel('Sexe', { exact: true }).click();
    await page.getByRole('option', { name: 'Homme' }).click();
    await form.getByRole('button', { name: 'Créer le dossier' }).click();
    return form;
  };
  await fill('Rue des Tilleuls 14', '5000', 'Namur');
  await page.getByText('Ce patient avait déjà un dossier : le voici').waitFor();
  await page.getByRole('heading', { level: 1, name: 'Marc Delvaux' }).waitFor();

  await page.goto(page.url().replace(/\?.*/, ''));
  const form = await fill('Rue Neuve 2', '1000', 'Bruxelles');
  await form.getByText('Un dossier porte déjà ce numéro national.').waitFor();
  await form.getByRole('rowheader', { name: 'Adresse différente' }).waitFor();
  assert.equal(await form.getByRole('button', { name: /Créer/ }).count(), 0, 'pas de second dossier');
  await form.getByRole('button', { name: 'Mettre ce dossier à jour' }).click();
  await page.getByText('Dossier mis à jour').waitFor();
  assert.equal(server.tables.Patient.length, data.Patient.length);
  assert.equal(server.tables.Patient.find(({ id }) => id === 'marc').address[0].city, 'Bruxelles');
  assert.deepEqual([...problems, ...serverProblems()], []);
});
