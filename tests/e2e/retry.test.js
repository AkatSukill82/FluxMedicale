import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

/** La fiche est enregistrée, mais la réponse se perd : réessayer ne doit rien créer en double. */

const isNew = (row) => row.id.includes('-n');

test('un résultat de labo', async (t) => {
  const { open, server } = await startApp(t, { faults: { lost: ['POST LabResult'] } });
  const page = await open('tom', 'Patients?patient=marc&tab=labo');
  await page.getByRole('button', { name: 'Encoder un résultat' }).click();
  const form = page.getByRole('form');
  await form.getByLabel('Laboratoire').fill('Labo Dinant');
  await form.getByLabel('Ligne 1 : analyse').fill('CRP');
  await form.getByLabel('CRP : valeur').fill('12');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText(/n'a pas été enregistré/).waitFor();
  await form.getByLabel('CRP : valeur').fill('13');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.waitFor({ state: 'hidden' });
  assert.deepEqual(server.tables.LabResult.filter(isNew).map((r) => r.results[0].value), ['13']);
});

test('une ordonnance hors consultation', async (t) => {
  const { open, server } = await startApp(t, { faults: { lost: ['POST Prescription'] } });
  const page = await open('claire', 'Patients?patient=helene&tab=ordonnances');
  const form = page.getByRole('region', { name: 'Nouvelle ordonnance' });
  await form.getByLabel('Rechercher un médicament').fill('Vitamine inventée');
  await form.getByRole('button', { name: 'Ajouter « Vitamine inventée » tel quel' }).click();
  await form.getByRole('button', { name: '1x/jour (matin)' }).click();
  await form.getByLabel(/Durée du traitement/).fill('30');
  const save = form.getByRole('button', { name: "Enregistrer l'ordonnance" });
  await save.click();
  await page.getByText("L'ordonnance n'a pas été enregistrée").waitFor();
  await save.click();
  await save.waitFor({ state: 'detached' });
  assert.equal(server.tables.Prescription.filter(isNew).length, 1);
});

test('une facture faite à la main', async (t) => {
  const { open, server } = await startApp(t, { faults: { lost: ['POST Invoice'] } });
  const page = await open('claire', 'Facturation');
  await page.getByRole('button', { name: /Autres outils/ }).click();
  await page.getByRole('menuitem', { name: /facture/i }).first().click();
  const form = page.getByRole('dialog');
  await form.getByPlaceholder(/patient/i).fill('Vandamme');
  await form.getByText(/Vandamme/).first().click();
  await form.getByPlaceholder(/description|prestation/i).first().fill('Consultation');
  await form.getByPlaceholder(/0[.,]00/).first().fill('30');
  const save = form.getByRole('button', { name: /Créer|Enregistrer/ }).last();
  await save.click();
  await page.getByText(/La facture n'a pas|Erreur/).first().waitFor();
  await save.click();
  await form.waitFor({ state: 'hidden' });
  const created = await eventually(() => server.tables.Invoice.filter(isNew), 'facture créée');
  assert.deepEqual(created.map((i) => i.total_amount), [3000]);
});

test('un vaccin, son attestation et sa facture', async (t) => {
  const { open, server } = await startApp(t, { faults: { lost: ['POST Vaccination', 'POST Invoice'] } });
  const page = await open('tom', 'Patients?patient=marc&tab=antecedents');
  await page.getByRole('button', { name: 'Encoder un vaccin' }).click();
  const form = page.getByRole('dialog', { name: 'Vaccination rapide' });
  await form.getByLabel('Numéro de lot').fill('LOT-1');
  await form.getByLabel(/Préparer une facture/).click();
  const vaccine = form.getByRole('button', { name: 'Grippe (Influenza)' });
  await vaccine.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText(/il ne sera pas enregistré deux fois/).waitFor();
  await vaccine.click();
  await page.getByText(/La vaccination est enregistrée, mais pas/).waitFor();
  // Fermer puis rouvrir la fenêtre ne fait pas oublier ce qui est déjà enregistré.
  await page.keyboard.press('Escape');
  await form.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Encoder un vaccin' }).click();
  await form.getByLabel('Numéro de lot').fill('LOT-1');
  await form.getByLabel(/Préparer une facture/).click();
  await vaccine.click();
  await form.waitFor({ state: 'hidden' });
  const count = (entity) => (server.tables[entity] || []).filter(isNew).length;
  assert.deepEqual(['Vaccination', 'Document', 'Invoice', 'InvoiceLine'].map(count), [1, 1, 1, 1]);
});

test('une page demandée pendant une coupure s’ouvre seule au retour de la connexion', async (t) => {
  const { open, problems } = await startApp(t);
  const page = await open('tom', 'Patients');
  const chunk = /\/assets\/Statistiques[^/]*\.js/;
  await page.route(chunk, (route) => route.abort());
  await page.getByRole('link', { name: 'Facturation' }).first().waitFor();
  await page.context().setOffline(true);
  await page.evaluate(() => { window.history.pushState({}, '', '/Statistiques'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await page.getByRole('heading', { name: 'Pas de connexion' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Recharger la page' }).count(), 0, 'recharger hors connexion fermerait FluxMed');

  await page.unroute(chunk);
  await page.context().setOffline(false);
  await page.getByRole('heading', { name: 'Statistiques', level: 1 }).waitFor();
  assert.deepEqual(problems.filter((text) => !/dynamically imported|Erreur d'affichage/.test(text)), []);
});
