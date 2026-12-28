import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import { labMessage } from '../support/labMessages.js';
import { withFullRecord } from './fullRecord.js';
import data from './data.js';

const claire = data.User.find((user) => user.id === 'claire');
const box = (page, locator) => page.locator(locator).first().boundingBox();
/** Garde le sens de chaque glissement : une durée de 240 ms passe trop vite pour être vue. */
const spy = (page) => page.evaluate(() => {
  window.slides = [];
  const { animate } = Element.prototype;
  Element.prototype.animate = function slide(frames, options) {
    const x = Number(/translate\((-?\d+)px/.exec(frames?.[0]?.transform || '')?.[1]);
    if (x) window.slides.push(x);
    return animate.call(this, frames, options);
  };
});
const slides = (page) => page.evaluate(() => window.slides.splice(0));

test('téléphone : une ligne par patient, et le haut du dossier reste court', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('claire', 'Patients', { size: 'phone' });
  const rows = page.locator('main li a[href*="patient="]');
  await rows.first().waitFor();
  const heights = await rows.evaluateAll((all) => all.map((row) => Math.round(row.getBoundingClientRect().height)));
  assert.ok(heights.length >= 4 && heights.every((height) => height >= 44 && height <= 76), `lignes de ${heights} px`);
  await page.getByRole('link', { name: /Lemaire Georges.*Pénicilline/ }).click();

  await page.getByRole('heading', { name: 'Georges Lemaire' }).waitFor();
  await page.getByText('Allergies : Pénicilline').waitFor();
  const { height } = await box(page, 'main header');
  assert.ok(height < 230, `haut du dossier de ${Math.round(height)} px`);
  const tops = await page.getByRole('navigation', { name: 'Dossier du patient' }).getByRole('button')
    .evaluateAll((all) => all.filter((tab) => tab.offsetParent).map((tab) => Math.round(tab.getBoundingClientRect().top)));
  assert.equal(new Set(tops).size, 1, 'les onglets tiennent sur une ligne');

  const assistant = await page.getByRole('button', { name: 'Assistant', exact: true }).boundingBox();
  const choice = await page.getByRole('button', { name: 'Consultations et labo' }).boundingBox();
  assert.ok(assistant.x >= choice.x + choice.width && Math.abs(assistant.y - choice.y) < 20, 'l’assistant est à côté du choix, pas sur le texte');

  await spy(page);
  await page.getByRole('button', { name: 'Consultations et labo' }).click();
  await slides(page);
  await page.getByRole('region', { name: 'Tout le dossier' }).getByRole('button', { name: /Contrôle tension et diabète/ }).click();
  await page.getByRole('button', { name: 'Retour à la liste' }).waitFor();
  assert.deepEqual(await slides(page), [72], 'la fiche arrive de la droite');
  await page.getByRole('button', { name: 'Retour à la liste' }).click();
  await page.getByRole('button', { name: /Contrôle tension et diabète/ }).waitFor();
  assert.deepEqual(await slides(page), [-72], 'la liste revient de la gauche');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('la semaine glisse du côté où l’on va, sauf si les animations sont réduites', async (t) => {
  const { open } = await startApp(t);
  const page = await open('claire', 'Agenda', { size: 'tablet' });
  const event = page.getByRole('button', { name: /Vandamme/ }).first();
  await event.waitFor();
  assert.ok((await event.boundingBox()).height >= 40, 'un rendez-vous de 20 minutes se touche du doigt');
  await spy(page);
  await page.getByRole('button', { name: 'Semaine suivante' }).click();
  await eventually(async () => (await page.evaluate(() => window.slides.length)) > 0, 'glissement');
  assert.deepEqual([...new Set(await slides(page))], [56]);
  await page.getByRole('button', { name: 'Semaine précédente' }).click();
  await event.waitFor();
  assert.deepEqual([...new Set(await slides(page))], [-56]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Semaine suivante' }).click();
  await event.waitFor({ state: 'detached' });
  assert.deepEqual(await slides(page), []);
});

test('« Annuler » remet la tâche, l’arrivée et le rendez-vous comme avant', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const task = () => server.tables.FollowUpTask.find((row) => row.id === 'georges-task');
  const visit = () => server.tables.RendezVous.find((row) => row.id === 'rdv-1');

  const page = await open('claire', 'Patients?patient=georges');
  await page.getByText('Revoir la tension').waitFor();
  await page.getByRole('listitem').filter({ hasText: 'Revoir la tension' }).getByRole('button', { name: 'Fait' }).click();
  await page.getByText('Tâche terminée').waitFor();
  assert.equal(task().status, 'COMPLETED');
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByText("C'est remis comme avant").waitFor();
  assert.deepEqual([task().status, task().completed_at ?? null, task().completed_by ?? null], ['PENDING', null, null]);
  await page.getByText('Revoir la tension').waitFor();

  const agenda = await open('claire', 'Agenda');
  const event = agenda.getByRole('button', { name: /Vandamme/ }).first();
  await event.click();
  await agenda.getByRole('button', { name: 'Patient arrivé' }).click();
  await agenda.getByText('Arrivée notée').waitFor();
  await agenda.getByRole('button', { name: 'Annuler', exact: true }).click();
  await eventually(() => !visit().arrive_a, 'arrivée effacée');
  assert.equal(visit().statut, 'Confirmé');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('Messagerie : un seul bouton de filtres, et un message archivé se remet', async (t) => {
  const mail = (id, subject, more) => ({ ...labMessage(claire, id, new Date().toISOString(), { sender: 'Secrétariat Fictif' }), subject, message_type: 'OTHER', attachments: [], content: `Texte de ${subject}`, ...more });
  const { open, server, problems, serverProblems } = await startApp(t, {
    changes: { EHealthBoxMessage: [mail('avis', 'Avis de cardiologie', { priority: 'URGENT' }), mail('numero', 'Nouveau numéro', { status: 'READ' })] },
  });
  const status = (id) => server.tables.EHealthBoxMessage.find((row) => row.id === id).status;
  const page = await open('claire', 'Inbox', { size: 'phone' });
  const list = page.getByRole('region', { name: 'Messages reçus' });
  await list.getByRole('button', { name: /Avis de cardiologie/ }).waitFor();
  assert.equal(await list.getByRole('combobox').count(), 0, 'les filtres restent rangés');
  await page.getByRole('button', { name: 'Filtres', exact: true }).click();
  await page.getByRole('combobox', { name: 'Priorité' }).click();
  await page.getByRole('option', { name: 'Urgent' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Filtres, 1 choisi(s)' }).waitFor();
  await list.getByRole('button', { name: /Nouveau numéro/ }).waitFor({ state: 'detached' });

  await list.getByRole('button', { name: /Avis de cardiologie/ }).click();
  await page.getByText('Texte de Avis de cardiologie').waitFor();
  await eventually(() => status('avis') === 'READ', 'message lu');
  await page.getByRole('button', { name: 'Archiver le message' }).click();
  await eventually(() => status('avis') === 'ARCHIVED', 'message archivé');
  await page.getByText('Aucun message ne correspond').waitFor();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await eventually(() => status('avis') === 'READ', 'message remis');
  await list.getByRole('button', { name: /Avis de cardiologie/ }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('Garde et Stock vides : une phrase et le bouton pour commencer', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const duty = await open('claire', 'Garde');
  await duty.getByText("Aucune garde pour l'instant").waitFor();
  assert.equal(await duty.getByRole('button', { name: 'Planifier une garde' }).count(), 1);
  await duty.getByRole('button', { name: 'Planifier une garde' }).click();
  await duty.getByRole('dialog').waitFor();

  const stock = await open('claire', 'Stock', { size: 'phone' });
  await stock.getByText('Votre armoire est encore vide').waitFor();
  assert.equal(await stock.getByRole('button', { name: 'Ajouter un produit' }).count(), 1);
  await stock.getByRole('button', { name: 'Ajouter un produit' }).click();
  await stock.getByRole('dialog').waitFor();
  assert.equal(server.tables.Stock?.length ?? 0, 0);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
