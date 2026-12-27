import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, addMonths, addYears, format } from 'date-fns';
import { eventually, startApp } from '../support/browser.js';
import data from './data.js';

const today = new Date();
const day = (date) => format(date, 'yyyy-MM-dd');
/** 13 mois et dix jours : les vaccins de 12 mois sont dépassés, ceux de 15 mois viennent. */
const birth = addDays(addMonths(today, -13), -10);
const oneYear = day(addDays(addMonths(birth, 12), 3));
const person = (id, given, birthDate, more) => ({
  id, created_by: 'tom.maes@example.be', created_by_id: 'tom', created_date: '2026-01-10T09:00:00.000Z', cabinet_id: 'oak', statut: 'Actif',
  name: [{ use: 'official', family: 'Peeters', given: [given] }], gender: 'female', birthDate, telecom: [],
  address: [{ line: ['Rue des Tilleuls 3'], postalCode: '5000', city: 'Namur', country: 'BE' }], ...more,
});
const Patient = [
  ...data.Patient, person('mila', 'Mila', day(birth)),
  person('odile', 'Odile', day(addYears(today, -70)), { objections: [{ subject: 'Rappels de vaccins et de dépistages' }] }),
];
const dose = (id, vaccine_name, months, days = 0) => ({ id, patient_id: 'mila', vaccine_name, vaccination_date: day(addDays(addMonths(birth, months), days)), created_by: 'tom.maes@example.be', created_by_id: 'tom', cabinet_id: 'oak' });
const Vaccination = [
  ...data.Vaccination, dose('h1', 'Hexyon', 2), dose('p1', 'Prevenar 13', 2), dose('h2', 'Hexyon', 4), dose('p2', 'Prevenar 13', 4), dose('r1', 'Priorix', 12, 3),
];
const choose = async (scope, page, label, option) => {
  await scope.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
};

for (const size of ['computer', 'phone']) {
  test(`vaccins de base d’un enfant : ce qui manque, encodé en trois gestes (${size})`, async (t) => {
    const { open, server, problems, serverProblems } = await startApp(t, { changes: { Patient, Vaccination } });
    const page = await open('tom', 'Patients?patient=mila&tab=vaccinations', { size });
    const base = page.getByRole('region', { name: 'Vaccins de base' });
    await base.getByText(/^Pas de date encodée ici. Prévu jusqu/).waitFor();
    assert.equal(await base.getByRole('button', { name: /^Encoder/ }).count(), 1, 'seul le rappel hexavalent manque');
    await base.getByText(/37 semaines/).waitFor();
    await base.getByRole('link', { name: 'ONE, calendrier 2026-2027' }).waitFor();

    await base.getByRole('button', { name: 'Encoder : Hexavalent, 12 mois' }).click();
    const dialog = page.getByRole('dialog', { name: 'Hexavalent' });
    assert.equal(await dialog.getByLabel('Vaccin', { exact: true }).inputValue(), 'Hexavalent');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('Indiquez le jour du vaccin.').waitFor();
    await dialog.getByLabel('Fait le').fill(oneYear);
    await dialog.getByLabel('Numéro de lot').fill('TEST-01');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await base.getByRole('button', { name: /^Encoder/ }).waitFor({ state: 'detached' });
    const saved = server.tables.Vaccination.find((v) => v.lot_number === 'TEST-01');
    assert.deepEqual([saved.patient_id, saved.vaccine_name, saved.vaccine_type, saved.vaccination_date, saved.dose_number, saved.administered_by, saved.cabinet_id],
      ['mila', 'Hexavalent', 'HEPATITE_B', oneYear, 3, undefined, 'oak']);

    await choose(base, page, 'Calendrier', 'Flandre');
    await base.getByRole('link', { name: /Departement Zorg/ }).waitFor();
    await base.getByRole('button', { name: 'Voir la suite' }).click();
    await base.getByRole('heading', { name: '14 ans ou 3e secondaire' }).waitFor();
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('à rappeler : les vaccins de base, sauf pour qui s’y oppose', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: { Patient, Vaccination } });
  const page = await open('tom', 'Patients?vue=rappels');
  const row = (name) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name }) });
  await page.getByRole('button', { name: /^Vaccins de base/ }).click();
  await row(/Mila/).getByText('Hexavalent', { exact: true }).waitFor();
  await row(/Mila/).getByText(/^12 mois/).waitFor();
  await row(/Marc/).getByText('Diphtérie, tétanos, coqueluche').waitFor();
  assert.equal(await row(/Odile/).count(), 0);
  await row(/Mila/).getByRole('link', { name: 'Vaccins' }).click();
  await page.getByRole('region', { name: 'Vaccins de base' }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('échelles de Katz et BPCO : le résultat se lit aussitôt et reste dans les mesures', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc&tab=suivi', { size: 'tablet' });
  const show = async (scale) => {
    await page.getByRole('button', { name: 'Échelles' }).click();
    await page.getByRole('menuitem', { name: scale }).click();
    return page.getByRole('dialog', { name: scale });
  };
  const saved = (name) => eventually(() => server.tables.VitalSigns?.flatMap((v) => v.own_values || []).find((v) => v.name === name), name);

  const katz = await show('Katz : forfait INAMI');
  for (const label of ['Se laver', "S'habiller", 'Se lever et se déplacer', 'Aller à la toilette', 'Continence']) await choose(katz, page, label, /^3/);
  await katz.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Répondez aux six premières questions.').nth(1).waitFor();
  await choose(katz, page, 'Manger', /^1/);
  await katz.getByRole('status').getByText('Katz, forfait à domicile').waitFor();
  assert.equal(await katz.getByText('Katz, catégorie en maison de repos').count(), 0, 'sans l’orientation, pas de catégorie');
  await choose(katz, page, "Orientation dans le temps", /^1/);
  await choose(katz, page, "Orientation dans l'espace", /^1/);
  await katz.getByRole('button', { name: 'Enregistrer' }).click();
  await katz.waitFor({ state: 'hidden' });
  assert.deepEqual([(await saved('Katz, forfait à domicile')).text, (await saved('Katz, catégorie en maison de repos')).text], ['B', 'C']);

  const gold = await show('BPCO (GOLD)');
  await gold.getByLabel('VEMS/CVF après bronchodilatateur').fill('58');
  await gold.getByLabel('VEMS après bronchodilatateur', { exact: true }).fill('62');
  await gold.getByLabel('Exacerbations sur 12 mois').fill('0');
  await gold.getByLabel('Questionnaire CAT').fill('12');
  await gold.getByRole('status').getByText('Choisissez le degré et le groupe.').waitFor();
  await choose(gold, page, 'Degré GOLD', /^2/);
  await choose(gold, page, 'Groupe GOLD', /^B/);
  await gold.getByRole('status').getByText('GOLD 2, B').waitFor();
  await gold.getByRole('button', { name: 'Enregistrer' }).click();
  await gold.waitFor({ state: 'hidden' });
  assert.equal((await saved('BPCO, degré et groupe GOLD')).text, 'GOLD 2, B');

  await page.getByRole('button', { name: /^BPCO, degré et groupe GOLD/ }).click();
  await page.getByText(/VEMS\/CVF 58 %/).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});
