import assert from 'node:assert/strict';
import { test } from 'node:test';
import data from './data.js';
import { eventually, startApp } from '../support/browser.js';

test('un collègue ouvre le dossier et voit qui a consulté', async (t) => {
  const { open, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=helene');
  await page.getByText(/Contrôle du diabète/).first().waitFor();
  await page.getByText(/Dr Claire Fontaine/).first().waitFor();

  const list = await open('tom', 'Patients');
  await list.getByText('Vandamme').first().waitFor();
  assert.equal(await list.getByText('Lambert').count(), 0, 'a refusé le partage');
  assert.equal(await list.getByText('Mertens').count(), 0, 'patiente d’un autre médecin');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('les ordonnances sont dans le dossier : plus de page à part, et on peut en arrêter une', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc&tab=ordonnances');
  const row = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Autres actions sur cette ordonnance' }) });
  await row.getByText('Bisoprolol 2,5 mg').waitFor();
  assert.equal(await page.getByRole('link', { name: 'Ordonnances' }).count(), 0);
  await row.getByRole('button', { name: 'Autres actions sur cette ordonnance' }).click();
  await page.getByRole('menuitem', { name: 'Arrêter' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: "Arrêter l'ordonnance" }).click();
  await row.getByText('Arrêtée').waitFor();
  assert.equal(server.tables.Prescription.find(({ id }) => id === 'rx-2').tracking_status, 'DISCONTINUED');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un patient refuse le partage, puis change d’avis', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene&tab=admin');
  const sharing = page.getByRole('switch', { name: 'Partage avec les médecins du cabinet' });
  await sharing.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Noter le refus' }).click();
  await eventually(() => server.tables.Patient.find((p) => p.id === 'helene').cabinet_id === '', 'dossier retiré du partage');
  await eventually(() => server.tables.LabResult.filter((r) => r.patient_id === 'helene').every((r) => r.cabinet_id === 'claire'), 'résultats retirés aussi');
  await sharing.click();
  await eventually(() => server.tables.LabResult.filter((r) => r.patient_id === 'helene').every((r) => r.cabinet_id === 'oak'), 'résultats partagés à nouveau');
});

test('l’administratrice ajoute un médecin au cabinet', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('claire', 'Utilisateurs');
  await page.getByRole('tab', { name: /Cabinets/ }).click();
  await page.getByRole('button', { name: /personnes y travaillent/ }).click();
  await page.getByRole('checkbox', { name: /Lena Vos/ }).click();
  const save = page.getByRole('dialog').getByRole('button', { name: /Enregistrer/ });
  assert.ok(await save.isDisabled(), 'les patients doivent d’abord être informés');
  await page.getByRole('checkbox', { name: /Les patients savent/ }).click();
  await save.click();
  // Lena a déjà une patiente : ses dossiers ne sont partagés qu'avec son accord.
  await eventually(() => server.tables.CabinetEntry.length === 1, 'Lena est invitée');
  assert.equal(server.tables.Patient.find((p) => p.id === 'ines').cabinet_id, 'lena');
  const lena = await open('lena', 'ProfilMedecin?onglet=cabinet', { size: 'phone' });
  await lena.getByText('Rejoindre le cabinet Cabinet du Chêne').waitFor();
  await lena.getByRole('button', { name: 'Accepter' }).click();
  await eventually(() => server.tables.User.find((u) => u.id === 'lena').cabinet_membre === 'oui', 'Lena fait partie du cabinet');
  await eventually(() => server.tables.Patient.find((p) => p.id === 'ines').cabinet_id === 'oak', 'ses patients sont partagés');
  assert.equal(server.tables.Patient.find((p) => p.id === 'jeanne').cabinet_id, '', 'un refus reste un refus');
});

for (const [size, choice] of [['tablet', 'Accepter'], ['phone', 'Refuser']]) {
  test(`l’administrateur s’ajoute au cabinet : un médecin répond « ${choice} » (${size})`, async (t) => {
    const boss = { id: 'boss', email: 'boss@example.be', full_name: 'Rita Peeters', role: 'admin' };
    const { open, server, problems, serverProblems } = await startApp(t, { changes: { User: [...data.User, boss] } });
    const admin = await open('boss', 'Utilisateurs', { size: 'tablet' });
    await admin.getByRole('tab', { name: /Cabinets/ }).click();
    const people = admin.getByRole('button', { name: /personnes y travaillent/ });
    await people.click();
    await admin.getByRole('checkbox', { name: /Rita Peeters/ }).click();
    await admin.getByRole('checkbox', { name: /Les patients savent/ }).click();
    await admin.getByRole('dialog').getByRole('button', { name: /Enregistrer/ }).click();
    await admin.getByText(/Une arrivée attend l'accord d'un médecin/).waitFor();
    await admin.getByRole('dialog').waitFor({ state: 'hidden' });
    await people.click();
    await admin.getByRole('dialog').getByText('En attente').waitFor();

    const doctor = await open('tom', 'ProfilMedecin?onglet=cabinet', { size });
    await doctor.getByText('Rita Peeters, Administrateur').waitFor();
    await doctor.getByText(/Lira tous les dossiers partagés du cabinet, ses factures/).waitFor();
    const isMember = () => server.tables.User.find((u) => u.id === 'boss').cabinet_membre === 'oui';
    assert.equal(isMember(), false);
    await doctor.getByRole('button', { name: choice }).click();
    await doctor.getByText('Attend votre accord').waitFor({ state: 'hidden' });
    assert.equal(isMember(), choice === 'Accepter');
    const list = await open('boss', 'Patients', { size });
    if (choice === 'Accepter') await list.getByText('Vandamme').first().waitFor();
    else {
      await list.waitForLoadState('networkidle');
      assert.equal(await list.getByText('Vandamme').count(), 0);
    }
    assert.deepEqual([...problems, ...serverProblems()], []);
  });
}

test('l’administrateur d’un autre cabinet ne voit aucun patient, et sait pourquoi', async (t) => {
  const boss = { id: 'boss', email: 'boss@example.be', full_name: 'Rita Peeters', role: 'admin', numero_inami: '10000000009', specialite: 'Médecine Générale' };
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User: [...data.User, boss] } });
  const page = await open('boss', 'Dashboard');
  await page.getByText("Vous n'êtes dans aucun cabinet").waitFor();
  const search = page.getByRole('combobox', { name: /patient/i }).first();
  await search.fill('vandamme');
  await page.getByText(/aucun patient/i).first().waitFor();
  assert.equal(await page.getByText('Hélène Vandamme').count(), 0);
  const file = await open('boss', 'Patients?patient=helene');
  await file.waitForLoadState('networkidle');
  assert.equal(await file.getByRole('heading', { name: /Hélène/ }).count(), 0, 'même en tapant l’adresse');
  const billing = await open('boss', 'Facturation');
  await billing.getByText('Rien à faire, tout est en ordre.').waitFor();
  assert.equal(server.tables.DataAccessLog?.length || 0, 0);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
