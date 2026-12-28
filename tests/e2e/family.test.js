import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import data from './data.js';

/** Un dossier du cabinet du Chêne, à la même adresse que les autres. */
const member = (id, family, given, gender, birthDate) => ({
  id, created_by: 'tom@test.be', created_by_id: 'tom', created_date: '2026-01-10T09:00:00.000Z', cabinet_id: 'oak', statut: 'Actif',
  name: [{ use: 'official', family, given: [given] }], gender, birthDate, telecom: [],
  address: [{ line: ['Rue des Tilleuls 14'], postalCode: '5000', city: 'Namur', country: 'BE' }],
});
const Patient = [...data.Patient, member('lea', 'Vandamme', 'Léa', 'female', '2015-03-20'), member('noe', 'Vandamme', 'Noé', 'male', '2018-11-05')];
const motherOf = (id, child) => ({ id, patient_id: child, related_patient_id: 'helene', relation: 'PARENT', cabinet_id: 'oak', created_by_id: 'tom' });

const familyOn = (page) => page.getByRole('region', { name: 'Famille' });
const choose = async (page, label, option) => {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};

for (const size of ['computer', 'phone']) {
  test(`corriger une fiche, puis lier la mère (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient } });
    const page = await open('tom', 'Patients?patient=lea', { size });
    const lea = () => server.tables.Patient.find((p) => p.id === 'lea');

    // Sur téléphone, ce geste est rangé sous « ⋯ ».
    if (size === 'phone') await page.getByRole('button', { name: 'Autres actions' }).click();
    await page.getByRole(size === 'phone' ? 'menuitem' : 'button', { name: 'Modifier la fiche' }).click();
    await page.getByLabel('GSM').fill('0470');
    await page.getByLabel('E-mail').fill('lea@example.be');
    await page.getByLabel('Rue et numéro').fill('Rue Neuve 2');
    await page.getByLabel('Code postal').fill('1000');
    await page.getByLabel('Commune').fill('Bruxelles');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByRole('alert').filter({ hasText: /téléphone|numéro/ }).waitFor();
    assert.deepEqual(lea().telecom, [], 'un numéro incomplet n’est pas enregistré');
    await page.getByLabel('GSM').fill('0470 00 00 11');
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    await page.getByRole('link', { name: '0470 00 00 11' }).waitFor();
    await page.getByRole('link', { name: 'lea@example.be' }).waitFor();
    await page.getByText('Rue Neuve 2, 1000 Bruxelles').waitFor();
    assert.deepEqual(lea().address, [{ line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }]);
    assert.deepEqual(lea().telecom.map((c) => [c.system, c.value]), [['phone', '0470 00 00 11'], ['email', 'lea@example.be']]);

    await familyOn(page).getByRole('button', { name: 'Ajouter' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Qui est cette personne ?').fill('helene');
    await dialog.getByRole('button', { name: /Hélène Vandamme/ }).click();
    await choose(page, /Pour Léa Vandamme/, 'Sa mère');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    const mother = familyOn(page).getByRole('link', { name: /Hélène Vandamme.*Mère/ });
    await mother.waitFor();
    const [link] = server.tables.FamilyLink;
    assert.deepEqual([link.patient_id, link.related_patient_id, link.relation, link.cabinet_id], ['lea', 'helene', 'PARENT', 'oak']);
    assert.doesNotMatch(JSON.stringify(link), /Vandamme/, 'le nom n’est pas recopié');

    await mother.click();
    await page.getByRole('heading', { level: 1, name: 'Hélène Vandamme' }).waitFor();
    await page.getByRole('navigation', { name: 'Dossier du patient' }).getByRole('button', { name: 'Plus' }).click();
    await page.getByRole('menuitem', { name: 'Identité' }).click();
    await familyOn(page).getByRole('link', { name: /Léa Vandamme.*Fille/ }).waitFor();
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('une paire déjà liée et un parent plus jeune sont refusés', async (t) => {
  const { open, server } = await startApp(t, { changes: { Patient, FamilyLink: [motherOf('f1', 'lea')] } });
  const page = await open('tom', 'Patients?patient=helene&tab=admin');
  await familyOn(page).getByRole('link', { name: /Léa Vandamme/ }).waitFor();
  await familyOn(page).getByRole('button', { name: 'Ajouter' }).click();
  const dialog = page.getByRole('dialog');
  const add = dialog.getByRole('button', { name: 'Ajouter' });
  await dialog.getByLabel('Qui est cette personne ?').fill('léa');
  await dialog.getByRole('button', { name: /Léa Vandamme/ }).click();
  await dialog.getByRole('alert').filter({ hasText: /déjà liés/ }).waitFor();
  assert.ok(await add.isDisabled());
  await dialog.getByRole('button', { name: 'Changer de patient' }).click();
  await dialog.getByLabel('Qui est cette personne ?').fill('noé');
  await dialog.getByRole('button', { name: /Noé Vandamme/ }).click();
  await choose(page, /Pour Hélène Vandamme/, 'Son père');
  await dialog.getByRole('alert').filter({ hasText: /n'est pas plus âgé/ }).waitFor();
  assert.ok(await add.isDisabled());
  await choose(page, /Pour Hélène Vandamme/, 'Son petit-fils');
  await add.click();
  await familyOn(page).getByRole('link', { name: /Noé Vandamme.*Petit-fils/ }).waitFor();
  assert.equal(server.tables.FamilyLink.length, 2);
});

test('créer le dossier d’un frère, noter une grand-mère sans dossier, retirer un lien', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient } });
  const page = await open('tom', 'Patients?patient=lea&tab=admin', { size: 'tablet' });
  await familyOn(page).getByRole('button', { name: 'Ajouter' }).click();
  await page.getByRole('button', { name: 'Créer son dossier' }).click();
  const form = page.getByRole('dialog', { name: 'Nouveau patient' });
  assert.equal(await form.getByLabel('Nom', { exact: true }).inputValue(), 'Vandamme');
  assert.equal(await form.getByLabel(/Rue et numéro/).inputValue(), 'Rue des Tilleuls 14');
  await form.getByLabel('Prénom').fill('Max');
  await form.getByLabel('Date de naissance').fill('2020-05-06');
  await form.getByRole('button', { name: 'Créer le dossier' }).click();
  await form.getByText('Indiquez le sexe.').waitFor();
  await choose(page, 'Sexe', 'Homme');
  await form.getByRole('button', { name: 'Créer le dossier' }).click();
  await choose(page, /Pour Léa Vandamme/, 'Son frère');
  await page.getByRole('dialog').getByRole('button', { name: 'Ajouter' }).click();
  await familyOn(page).getByRole('link', { name: /Max Vandamme.*Frère/ }).waitFor();
  const max = server.tables.Patient.find((p) => p.name[0].given[0] === 'Max');
  assert.deepEqual([max.address[0].city, max.gender, max.cabinet_id], ['Namur', 'male', 'oak']);

  await familyOn(page).getByRole('button', { name: 'Ajouter' }).click();
  await page.getByRole('button', { name: 'Pas suivie ici' }).click();
  await page.getByLabel('Nom et prénom').fill('Rose Vandamme');
  await page.getByLabel(/Téléphone/).fill('081 00 00 10');
  await choose(page, /Pour Léa Vandamme/, 'Sa grand-mère');
  await page.getByRole('dialog').getByRole('button', { name: 'Ajouter' }).click();
  await familyOn(page).getByText('Rose Vandamme').waitFor();
  assert.equal(await familyOn(page).getByRole('link', { name: /Téléphoner à Rose/ }).getAttribute('href'), 'tel:081000010');

  await page.getByRole('button', { name: 'Autres choix : Rose Vandamme' }).click();
  await page.getByRole('menuitem', { name: 'Retirer le lien' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await eventually(() => server.tables.FamilyLink.length === 1, 'lien retiré');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('déménager : la même adresse est proposée aux proches qui habitaient là', async (t) => {
  const elsewhere = Patient.map((p) => (p.id === 'noe' ? { ...p, address: [{ ...p.address[0], line: ['Rue Haute 9'] }] } : p));
  const { open, server } = await startApp(t, { changes: { Patient: elsewhere, FamilyLink: [motherOf('f1', 'lea'), motherOf('f2', 'noe')] } });
  const page = await open('tom', 'Patients?patient=helene&tab=admin');
  await familyOn(page).getByText('Noé Vandamme').waitFor();
  const street = (id) => server.tables.Patient.find((p) => p.id === id).address[0].line[0];
  const move = async (to, answer) => {
    await page.getByRole('button', { name: 'Modifier la fiche' }).click();
    await page.getByLabel('Rue et numéro').fill(to);
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    const question = page.getByRole('alertdialog', { name: "Changer aussi l'adresse de Léa Vandamme ?" });
    await question.getByRole('button', { name: answer }).click();
  };
  await move('Rue Neuve 2', 'Changer son adresse');
  await eventually(() => street('lea') === 'Rue Neuve 2', 'adresse de Léa changée');
  assert.deepEqual([street('helene'), street('noe')], ['Rue Neuve 2', 'Rue Haute 9'], 'Noé habitait ailleurs');
  await page.getByText('Adresse de Léa Vandamme changée').waitFor();
  await eventually(async () => page.getByText('Rue Neuve 2, 5000 Namur').isVisible(), 'fiche à jour');
  await move('Rue Longue 3', 'Non');
  await eventually(() => street('helene') === 'Rue Longue 3', 'adresse d’Hélène changée');
  assert.equal(street('lea'), 'Rue Neuve 2');
});

test('quitter une fiche modifiée demande confirmation', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Modifier la fiche' }).click();
  await page.getByLabel('Commune').fill('Liège');
  await page.getByRole('button', { name: 'Documents' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Continuer' }).click();
  assert.equal(await page.getByLabel('Commune').inputValue(), 'Liège');
  await page.getByRole('button', { name: 'Documents' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Quitter' }).click();
  await page.getByLabel('Commune').waitFor({ state: 'detached' });
  assert.equal(server.tables.Patient.find((p) => p.id === 'marc').address[0].city, 'Namur');
});

test('le secrétariat corrige l’identité, pas la famille ni l’entourage', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: { Patient, FamilyLink: [motherOf('f1', 'lea')] } });
  const page = await open('sofia', 'Patients?patient=lea&tab=admin');
  await familyOn(page).getByRole('link', { name: /Hélène Vandamme.*Mère/ }).waitFor();
  await page.getByText('Rue des Tilleuls 14, 5000 Namur').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Ajouter$|Autres choix : |Ajouter : (Médecin traitant|Personne de confiance)/ }).count(), 0);
  await page.getByRole('button', { name: 'Modifier la fiche' }).click();
  const form = page.getByRole('form', { name: 'Fiche du patient' });
  await form.getByLabel('Mutuelle').waitFor();
  for (const label of ['Médecin traitant', 'Personne de confiance', 'Allergies']) assert.equal(await form.getByLabel(label).count(), 0, label);
  assert.equal(await page.getByText('Volontés de soins').count(), 0);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
