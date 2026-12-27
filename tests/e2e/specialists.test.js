import assert from 'node:assert/strict';
import { test } from 'node:test';
import data, { people } from './data.js';
import { eventually, startApp } from '../support/browser.js';

const nora = { id: 'nora', email: 'nora.peeters@example.be', full_name: 'Nora Peeters', role: 'editor', cabinet_id: 'oak', cabinet_membre: 'oui' };
const User = [...Object.values(people), nora];
const Patient = data.Patient.map((p) => (p.id === 'marc' ? { ...p, attending_physician: 'Dr Tom Maes' } : p));

test('un cardiologue commence, facture son code et écrit au médecin traitant', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User, Patient, Consultation: [] } });
  const page = await open('nora', 'Dashboard');
  await page.getByRole('button', { name: 'Commencer' }).click();
  const start = page.getByRole('dialog', { name: 'Pour commencer' });
  await start.getByRole('button', { name: 'Enregistrer' }).click();
  await start.getByText('Le numéro INAMI compte 11 chiffres.').first().waitFor();
  await start.getByLabel('Numéro INAMI').fill('12345625730');
  await start.getByRole('combobox', { name: 'Spécialité' }).getByText('Cardiologie').waitFor();
  await start.getByLabel('Adresse du cabinet').fill('Rue du Chêne 2, 5000 Namur');
  await start.getByLabel('Téléphone du cabinet').fill('081 00 00 00');
  await start.getByText(/Code 102093, 36,83/).waitFor();
  await start.getByLabel('Je suis accrédité par l\'INAMI').click();
  await start.getByText(/Code 102594, 50,33/).waitFor();
  await start.getByRole('button', { name: 'Enregistrer' }).click();
  await start.waitFor({ state: 'detached' });
  await page.getByText('Pour commencer').waitFor({ state: 'detached' });
  const { numero_inami, specialite, accredite, prestations_habituelles } = server.tables.User.find((u) => u.id === 'nora');
  assert.deepEqual({ numero_inami, specialite, accredite, prestations_habituelles }, {
    numero_inami: '1-23456-25-730', specialite: 'Cardiologie', accredite: true, prestations_habituelles: ['102594'],
  });

  await page.goto(page.url().replace(/\/[^/]*$/, '/Patients?patient=marc'));
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  await visit.getByRole('textbox', { name: /Motif/ }).fill('Palpitations');
  await visit.getByRole('button', { name: /cardiologie accrédité/ }).click();
  await visit.getByText(/il lui reste 12,00/).waitFor();
  await visit.getByRole('checkbox', { name: 'Envoyé par son généraliste' }).click();
  await visit.getByText(/il lui reste 7,00/).waitFor();
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  await visit.getByText('Consultation enregistrée').waitFor();
  const bill = await eventually(() => (server.tables.Invoice || []).find((i) => i.patient_id === 'marc'), 'facture');
  // Sans tiers payant, le patient avance tout ; la mutuelle lui rend sa part ensuite.
  assert.deepEqual([bill.total_amount, bill.patient_contribution, bill.insurance_contribution], [5033, 5033, 0]);

  await visit.getByRole('link', { name: 'Écrire au médecin traitant' }).click();
  const text = page.getByRole('textbox', { name: 'Texte de la lettre' });
  await text.getByText('Palpitations').waitFor();
  await text.getByText('Dr Tom Maes').waitFor();
  assert.match(await text.innerText(), /J’ai reçu Marc Delvaux en consultation le \d+(er)? \S+ \d{4}\./);
  assert.match(await text.innerText(), /Dr Nora Peeters\s+Cardiologie/);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('la recherche d’un acte montre d’abord ceux du médecin, et dit pour qui sont les autres', async (t) => {
  const { open } = await startApp(t, { changes: { User: User.map((u) => (u.id === 'nora' ? { ...u, specialite: 'Dermatologie', numero_inami: '1-23456-25-550' } : u)) } });
  const page = await open('nora', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  await visit.getByRole('button', { name: /Sans attestation/ }).click();
  await visit.getByLabel('Ajouter une prestation').fill('consultation cabinet');
  const found = visit.getByRole('button', { name: /^Ajouter le code/ });
  await found.first().waitFor();
  assert.equal(await found.first().getAttribute('aria-label'), 'Ajouter le code 102734');
  await visit.getByLabel('Ajouter une prestation').fill('102093');
  await visit.getByText('En principe pour : cardiologie').waitFor();
});

test('un compte « Secrétariat » ouvert par erreur apprend quoi demander, et l’administrateur invite un médecin', async (t) => {
  const { open, server } = await startApp(t, { changes: { User } });
  const desk = await open('sofia', 'Dashboard');
  await desk.getByText(/Demandez à l’administrateur le rôle « Médecin »/).waitFor();
  await desk.getByRole('button', { name: 'Ne plus afficher' }).click();
  await desk.reload();
  await desk.getByRole('heading', { level: 1 }).first().waitFor();
  await desk.waitForLoadState('networkidle');
  assert.equal(await desk.getByText(/Demandez à l’administrateur/).count(), 0);

  const page = await open('claire', 'Utilisateurs');
  await page.getByRole('button', { name: 'Inviter un utilisateur' }).click();
  await page.getByRole('dialog').getByRole('combobox', { name: /^Rôle/ }).getByText('Médecin').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Modifier le rôle de Nora Peeters' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Numéro INAMI').fill('10000000999');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText(/déjà utilisé par un autre compte/).waitFor();
  await dialog.getByLabel('Numéro INAMI').fill('12345625730');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await eventually(() => server.tables.User.find((u) => u.id === 'nora' && u.numero_inami === '1-23456-25-730'), 'numéro corrigé');
});
