import assert from 'node:assert/strict';
import { test } from 'node:test';
import data from './data.js';
import { eventually, startApp } from '../support/browser.js';

const consent = { has_consented: true, data_processing_consent: true, consent_date: '2026-01-05T10:00:00Z' };
const cabinet = (gdpr) => ({
  CabinetConfig: [{ ...data.CabinetConfig[0], ai_media_enabled: true }],
  Patient: data.Patient.map((p) => (p.id === 'marc' ? { ...p, gdpr_consent: { ...consent, ...gdpr } } : p)),
});
const agreed = cabinet({ ai_media_consent: true, ai_listening_consent: true });

const HEARD = {
  motif: 'Toux',
  anamnese: 'Toux depuis 3 jours. Pas de fièvre.',
  examen_clinique: '',
  diagnostic: 'Bronchite probable',
  traitement: 'Paracétamol 1 g, 3 fois par jour, 5 jours. [inaudible]',
  medicaments: ['Amoxicilline 1 g'],
};

/**
 * Ouvre une consultation avec un faux micro, un son fabriqué par le navigateur, et une fausse IA.
 * `ai.asked` reçoit les demandes ; `ai.answer` est la réponse, ou null pour une panne.
 */
async function openVisit(app, size, mode = 'Écouter la consultation') {
  const page = await app.open('tom', 'Patients?patient=marc', { size });
  const ai = { asked: [], answer: HEARD };
  // L'IA part de la fonction serveur `aiAsk` : c'est sa demande que l'on regarde.
  await page.route(/\/functions\/aiAsk(\?|$)/, (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    ai.asked.push(route.request().postDataJSON());
    const headers = { 'Access-Control-Allow-Origin': '*' };
    return ai.answer ? route.fulfill({ headers, json: { answer: ai.answer } }) : route.fulfill({ status: 500, headers, json: { error: 'panne' } });
  });
  await page.evaluate(() => {
    window.microphones = [];
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const output = context.createMediaStreamDestination();
      const sound = context.createOscillator();
      sound.connect(output);
      sound.start();
      window.microphones.push(output.stream.getTracks()[0]);
      return output.stream;
    };
  });
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  await visit.getByRole('button', { name: mode }).click();
  const microphones = () => page.evaluate(() => window.microphones.map((track) => track.readyState));
  return { page, visit, ai, microphones };
}
const sent = (app, name) => app.server.events.filter(([kind, what]) => kind === 'INT' && what === name).length;
const start = async (visit) => {
  await visit.getByRole('button', { name: "Commencer l'écoute" }).click();
  await visit.getByText(/^Enregistrement en cours, 0:0[1-9]/).waitFor();
};

test('la visite écoutée se range par rubrique, et rien n’entre sans relecture', { timeout: 90_000 }, async (t) => {
  const app = await startApp(t, { changes: agreed });
  const { page, visit, ai, microphones } = await openVisit(app, 'tablet');
  const field = (name) => visit.locator(`#consultation-${name}`);
  // Le motif vient du rendez-vous du jour.
  assert.equal(await field('motif').inputValue(), 'Tension');
  await field('anamnese').fill('Fume 10 cigarettes par jour');
  await visit.getByText(/La voix du patient est enregistrée aussi/).waitFor();

  await start(visit);
  assert.ok(await visit.getByRole('button', { name: 'Dicter une rubrique' }).isDisabled(), 'changer jetterait la voix');
  await visit.getByRole('button', { name: 'Pause' }).click();
  const paused = await visit.getByText(/^En pause, /).textContent();
  await page.waitForTimeout(1500);
  assert.equal(await visit.getByText(/^En pause, /).textContent(), paused, 'la pause ne compte pas');
  await visit.getByRole('button', { name: 'Reprendre' }).click();
  await visit.getByText(/^Enregistrement en cours/).waitFor();
  await visit.getByRole('button', { name: "Arrêter l'enregistrement" }).click();

  // Une rubrique dont on n'a pas parlé n'a pas de carte, un champ inconnu non plus.
  const card = (name) => visit.getByRole('region', { name, exact: true });
  await card('Motif').waitFor();
  assert.equal(await card('Examen clinique').count(), 0);
  assert.equal(await visit.getByText(/Amoxicilline/).count(), 0);
  assert.deepEqual(await microphones(), ['ended'], 'le micro est refermé');
  assert.equal(await field('motif').inputValue(), 'Tension', 'rien n’est ajouté avant le geste');
  assert.equal(await field('anamnese').inputValue(), 'Fume 10 cigarettes par jour');

  // L'accord et la trace d'abord ; la consigne ne contient rien du patient.
  assert.equal(ai.asked.length, 1);
  assert.match(ai.asked[0].prompt, /Ne propose aucun diagnostic/);
  assert.doesNotMatch(ai.asked[0].prompt, /Marc|Delvaux|cigarettes/);
  assert.equal(ai.asked[0].fileUrls.length, 1);
  assert.match(JSON.stringify(app.server.tables.AuditLog), /écoute de la consultation/);

  await card('Traitement et conseils').getByRole('textbox').fill('Paracétamol 1 g, 3 fois par jour, 5 jours');
  await card('Diagnostic').getByRole('button', { name: 'Retirer : Diagnostic' }).click();
  await visit.getByRole('button', { name: 'Ajouter à la consultation' }).click();
  await card('Motif').waitFor({ state: 'detached' });
  assert.match(await field('motif').inputValue(), /^Tension\nToux\n\[Proposé par une IA le .+, relu par le médecin\]$/);
  assert.match(await field('anamnese').inputValue(), /^Fume 10 cigarettes par jour\nToux depuis 3 jours\. Pas de fièvre\.\n\[Proposé par une IA/);
  assert.match(await field('traitement').inputValue(), /^Paracétamol 1 g, 3 fois par jour, 5 jours\n\[Proposé par une IA/);
  assert.equal(await field('diagnostic').inputValue(), '', 'la rubrique écartée n’entre pas');
  assert.equal(await visit.locator('#consultation-medications').count(), 0, 'aucune ordonnance');
  assert.deepEqual([...app.problems, ...app.serverProblems()], []);
});

test('sans l’accord noté du patient, le micro ne s’ouvre pas', { timeout: 60_000 }, async (t) => {
  const app = await startApp(t, { changes: cabinet({ ai_media_consent: true }) }); // une dictée acceptée ne suffit pas
  const { visit, ai, microphones } = await openVisit(app);
  await visit.getByRole('button', { name: "Commencer l'écoute" }).click();
  await visit.getByRole('alert').getByText(/n'a pas donné son accord pour l'écoute de la consultation/).waitFor();
  assert.deepEqual(await microphones(), []);
  assert.equal(sent(app, 'UploadPrivateFile') + ai.asked.length, 0);
  assert.deepEqual([...app.problems, ...app.serverProblems()], []);
});

test('une panne garde la voix pour réessayer ; fermer la jette', { timeout: 90_000 }, async (t) => {
  const app = await startApp(t, { changes: agreed });
  const { page, visit, ai, microphones } = await openVisit(app, 'phone');
  ai.answer = null;
  await start(visit);
  await visit.getByRole('button', { name: "Arrêter l'enregistrement" }).click();
  await visit.getByRole('alert').getByText(/L'IA n'a pas répondu/).waitFor();
  ai.answer = HEARD;
  await visit.getByRole('button', { name: 'Réessayer' }).click();
  await visit.getByRole('button', { name: 'Tout effacer' }).click();

  // Jetée pendant la pause, ou parce que la consultation se ferme : rien ne part.
  const before = sent(app, 'UploadPrivateFile');
  await start(visit);
  await visit.getByRole('button', { name: 'Pause' }).click();
  await visit.getByRole('button', { name: 'Jeter', exact: true }).click();
  await start(visit);
  await visit.getByRole('button', { name: 'Autres outils' }).click();
  await page.getByRole('menuitem', { name: 'Arrêter et garder en brouillon' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Continuer sans' }).click();
  await visit.waitFor({ state: 'detached' });
  await eventually(async () => (await microphones()).every((state) => state === 'ended'), 'micro refermé');
  await page.waitForTimeout(500);
  assert.equal(sent(app, 'UploadPrivateFile'), before);
  assert.equal(ai.asked.length, 2);
  assert.deepEqual(app.serverProblems(), []);
});

test('l’écoute annonce sa fin, puis s’arrête seule à 30 minutes', { timeout: 60_000 }, async (t) => {
  const app = await startApp(t, { changes: agreed });
  const { page, visit } = await openVisit(app);
  await page.clock.install();
  await start(visit);
  assert.equal(await visit.getByText(/Il reste moins de 2 minutes/).count(), 0);
  await page.clock.fastForward('28:00');
  await visit.getByText(/Il reste moins de 2 minutes/).waitFor();
  await page.clock.fastForward('02:00');
  await visit.getByRole('region', { name: 'Motif', exact: true }).waitFor();
  assert.deepEqual([...app.problems, ...app.serverProblems()], []);
});

test('la dictée d’une rubrique marche comme avant, et « Terminer » ne la perd pas sans le dire', { timeout: 60_000 }, async (t) => {
  const app = await startApp(t, { changes: agreed });
  const { page, visit, ai } = await openVisit(app, 'computer', 'Dicter une rubrique');
  ai.answer = { transcription: 'Râles à droite' };
  await visit.getByRole('button', { name: 'Examen clinique' }).click();
  await visit.getByRole('button', { name: 'Commencer la dictée' }).click();
  await visit.getByText(/^Enregistrement en cours, 0:0[1-9]/).waitFor();
  await visit.getByRole('button', { name: "Arrêter l'enregistrement" }).click();
  await visit.getByLabel('Transcription à relire').waitFor();
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  const question = page.getByRole('alertdialog').filter({ hasText: 'Continuer sans la voix ?' });
  await question.getByRole('button', { name: 'Annuler' }).click();
  await question.waitFor({ state: 'detached' });
  await visit.getByRole('button', { name: 'Ajouter à la consultation' }).click();
  assert.match(await visit.locator('#consultation-examen_clinique').inputValue(), /^Râles à droite\n\[Proposé par une IA/);
  assert.deepEqual([...app.problems, ...app.serverProblems()], []);
});