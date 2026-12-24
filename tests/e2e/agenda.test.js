import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

test('le secrétariat note l’arrivée, le médecin la voit et commence', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const statusOf = (id) => server.tables.RendezVous.find((r) => r.id === id).statut;
  const desk = await open('sofia', 'Agenda');
  await desk.getByRole('button', { name: /Vandamme/ }).first().click();
  await desk.getByRole('button', { name: 'Patient arrivé' }).click();
  await desk.getByRole('region', { name: "Salle d'attente" }).getByText(/Vandamme/).waitFor();
  assert.match(server.tables.RendezVous.find((r) => r.id === 'rdv-1').arrive_a, /^\d\d:\d\d$/);

  const doctor = await open('claire', 'Agenda');
  await doctor.getByRole('region', { name: "Salle d'attente" }).getByRole('link', { name: /Vandamme/ }).click();
  await doctor.getByRole('dialog', { name: 'Nouvelle consultation' }).waitFor();
  await eventually(() => statusOf('rdv-1') === 'En cours', 'rendez-vous en cours');

  await doctor.getByRole('textbox', { name: /Motif/ }).fill('Contrôle');
  await doctor.getByRole('button', { name: /^Terminer/ }).click();
  await eventually(() => statusOf('rdv-1') === 'Terminé', 'rendez-vous terminé');
  assert.equal(statusOf('rdv-2'), 'Planifié', 'les autres rendez-vous ne bougent pas');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('une arrivée notée par erreur s’annule', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('sofia', 'Agenda');
  const event = page.getByRole('button', { name: /Delvaux/ }).first();
  await event.click();
  await page.getByRole('button', { name: 'Patient arrivé' }).click();
  await page.getByRole('region', { name: "Salle d'attente" }).waitFor();
  await event.click();
  await page.getByRole('button', { name: 'Pas encore arrivé' }).click();
  await page.getByRole('region', { name: "Salle d'attente" }).waitFor({ state: 'detached' });
  assert.equal(server.tables.RendezVous.find((r) => r.id === 'rdv-2').arrive_a, '');
});
