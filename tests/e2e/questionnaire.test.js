import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

const MOTIF = 'Ik heb al drie dagen pijn in mijn rug';

/** Au secrétariat : prépare un questionnaire depuis le rendez-vous et rend le code affiché. */
async function prepare(desk, name = /Vandamme/) {
  await desk.getByRole('button', { name }).first().click();
  await desk.getByRole('button', { name: 'Autres actions' }).click();
  await desk.getByRole('menuitem', { name: 'Questionnaire avant la visite' }).click();
  await desk.getByRole('dialog').getByRole('button', { name: /^Avant la visite/ }).click();
  return (await desk.getByText(/^\d{4} \d{4}$/).textContent()).trim();
}

/** Sur la tablette : le code et la date de naissance. */
async function enter(tablet, code, birthDate, [codeLabel, day, month, year, start]) {
  await tablet.getByLabel(codeLabel).fill(code);
  const parts = birthDate.split('-');
  await tablet.getByLabel(day, { exact: true }).fill(parts[2]);
  await tablet.getByLabel(month, { exact: true }).fill(parts[1]);
  await tablet.getByLabel(year, { exact: true }).fill(parts[0]);
  await tablet.getByRole('button', { name: start }).click();
}
const FR = ['Code à 8 chiffres', 'Jour', 'Mois', 'Année', 'Commencer'];
const NL = ['Code van 8 cijfers', 'Dag', 'Maand', 'Jaar', 'Beginnen'];

test('du secrétariat à l’anamnèse, en passant par une tablette non connectée, en néerlandais', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const patient = server.tables.Patient.find(({ id }) => id === 'helene');
  const desk = await open('sofia', 'Agenda');
  await desk.getByRole('button', { name: /Vandamme/ }).first().click();
  await desk.getByRole('button', { name: 'Patient arrivé' }).click();
  const code = await prepare(desk);
  assert.ok(!JSON.stringify(server.tables).includes(code.replace(' ', '')), 'le code n’est pas gardé');

  const tablet = await open(null, 'questionnaire', { size: 'tablet' });
  await tablet.getByRole('button', { name: 'Nederlands' }).click();
  await enter(tablet, code, '1950-01-01', NL);
  await tablet.getByRole('alert').getByText(/horen niet bij elkaar/).waitFor();
  await enter(tablet, code, patient.birthDate, NL);
  await tablet.getByText('Is het dringend? Verwittig meteen het onthaal.').waitFor();
  const shown = await tablet.locator('body').innerText();
  assert.ok(!/Vandamme|Hélène/.test(shown), 'jamais le nom du patient');
  assert.match(shown, /Verantwoordelijke: Cabinet du Chêne\./);

  await tablet.getByRole('button', { name: 'Versturen' }).click();
  await tablet.getByText('Beantwoord deze vraag.').waitFor();
  await tablet.getByLabel('Waarom komt u?').fill(MOTIF);
  await tablet.getByLabel('Hebt u allergieën?').fill('Penicilline');
  await tablet.getByRole('button', { name: 'Versturen' }).click();
  await tablet.getByRole('heading', { name: 'Bedankt, geef de tablet terug aan het onthaal' }).waitFor();
  const kept = await tablet.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  for (const secret of [code.replace(' ', ''), patient.birthDate, MOTIF, 'Penicilline']) assert.ok(!kept.includes(secret), `gardé dans l’appareil : ${secret}`);
  const files = await tablet.evaluate(() => performance.getEntriesByType('resource').map(({ name }) => name.split('/').pop()).filter((name) => /\.js$/.test(name)));
  assert.ok(files.some((name) => name.startsWith('Questionnaire-')), files.join());
  assert.deepEqual(files.filter((name) => /^(App|Patients|Agenda|Consultation|sessionPurge|base44Client|Site|Connexion)-/.test(name)), [], 'aucun code du dossier');

  await desk.getByText(/Le patient a répondu à \d\d:\d\d/).waitFor({ timeout: 15_000 });
  await desk.getByRole('button', { name: 'Fermer' }).click();
  await desk.reload();
  await desk.getByRole('region', { name: "Salle d'attente" }).getByText(/Questionnaire rempli à/).waitFor();
  assert.ok(!(await desk.locator('body').innerText()).includes(MOTIF), 'le secrétariat ne lit pas les réponses');

  const doctor = await open('claire', 'Patients?patient=helene&action=consultation');
  const card = doctor.getByRole('region', { name: /Questionnaire du patient, rempli à \d\d:\d\d/ });
  await card.getByText(MOTIF).waitFor();
  await card.getByText('Réponses déclarées par le patient, à vérifier').waitFor();
  await card.getByText('Le patient a répondu en néerlandais.').waitFor();
  const anamnesis = doctor.getByRole('textbox', { name: 'Anamnèse' });
  await anamnesis.fill('Déjà noté par le médecin.');
  await card.getByRole('button', { name: "Reprendre dans l'anamnèse" }).click();
  const text = await anamnesis.inputValue();
  assert.ok(text.startsWith('Déjà noté par le médecin.\nDéclaré par le patient le '), text);
  assert.ok(text.includes(`Motif : ${MOTIF}`) && text.endsWith('Allergies : Penicilline'), text);
  assert.ok(await card.getByRole('button', { name: "Repris dans l'anamnèse" }).isDisabled());
  assert.equal(server.tables.Allergy.filter((a) => /penicilline/i.test(a.allergen)).length, 0, 'aucune allergie ajoutée toute seule');
  await eventually(() => server.tables.DataAccessLog?.some((a) => a.resource_type === 'Questionnaire du patient' && a.patient_id === 'helene'), 'accès noté au journal');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('appareil connecté : la page refuse, puis déconnecte sans laisser revenir au dossier', async (t) => {
  const { open } = await startApp(t);
  const page = await open('claire', 'questionnaire', { size: 'tablet' });
  await page.getByRole('heading', { name: 'Cet appareil est connecté à FluxMed' }).waitFor();
  assert.equal(await page.getByLabel(FR[0]).count(), 0);
  await page.getByRole('button', { name: 'Se déconnecter de cet appareil' }).click();
  await page.getByLabel(FR[0]).waitFor();
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('base44_access_token'), localStorage.getItem('token')]), [null, null]);
  await page.goBack().catch(() => {});
  await page.waitForLoadState();
  assert.ok(!/Vandamme|Delvaux/.test(await page.locator('body').innerText()));
});

test('une session ouverte dans un autre onglet arrête le questionnaire', async (t) => {
  const { open, server } = await startApp(t);
  const birthDate = server.tables.Patient.find(({ id }) => id === 'helene').birthDate;
  const code = await prepare(await open('sofia', 'Agenda'));
  const page = await open(null, 'questionnaire');
  await enter(page, code, birthDate, FR);
  await page.getByLabel('Pourquoi venez-vous ?').fill('Toux');
  const other = await page.context().newPage();
  await other.goto(`${server.url}/questionnaire`);
  await other.evaluate(() => localStorage.setItem('base44_access_token', 'claire'));
  await page.getByRole('heading', { name: 'Cet appareil est connecté à FluxMed' }).waitFor();
  assert.equal(await page.getByLabel('Pourquoi venez-vous ?').count(), 0);
});

test('réseau coupé à l’envoi : les réponses restent, et ne sont enregistrées qu’une fois', async (t) => {
  const { open, server } = await startApp(t);
  const birthDate = server.tables.Patient.find(({ id }) => id === 'helene').birthDate;
  const code = await prepare(await open('sofia', 'Agenda'));
  const phone = await open(null, 'questionnaire', { size: 'phone' });
  await enter(phone, code, birthDate, FR);
  const motif = phone.getByLabel('Pourquoi venez-vous ?');
  await motif.fill('Toux');

  // Le serveur enregistre, mais sa réponse se perd.
  await phone.route('**/functions/questionnaire', async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await phone.getByRole('button', { name: 'Envoyer' }).click();
  await phone.getByText(/L'envoi n'a pas abouti/).waitFor();
  assert.equal(await motif.inputValue(), 'Toux');
  await phone.getByRole('button', { name: 'Envoyer' }).click();
  await phone.getByRole('heading', { name: "Merci, rendez la tablette à l'accueil" }).waitFor();
  assert.equal(server.tables.VisitQuestionnaire.length, 1);
  assert.deepEqual(server.tables.VisitQuestionnaire[0].answers, [{ id: 'motif', value: 'Toux' }]);
});

test('sans toucher l’écran, les réponses s’effacent ; après l’envoi, l’écran du code revient', async (t) => {
  const { open, server } = await startApp(t);
  const birthDate = server.tables.Patient.find(({ id }) => id === 'helene').birthDate;
  const desk = await open('sofia', 'Agenda');
  const code = await prepare(desk);
  const tablet = await open(null, 'questionnaire', { size: 'tablet' });
  await tablet.clock.install();
  await tablet.reload();
  await enter(tablet, code, birthDate, FR);
  await tablet.getByLabel('Pourquoi venez-vous ?').fill('Vertiges');
  await tablet.clock.runFor(4.2 * 60_000);
  await tablet.getByText('Vous êtes toujours là ?', { exact: false }).waitFor();
  await tablet.clock.runFor(60_000);
  await tablet.getByLabel(FR[0]).waitFor();
  assert.equal(await tablet.getByLabel(FR[0]).inputValue(), '');
  assert.equal(await tablet.getByText('Vertiges').count(), 0);

  await enter(tablet, code, birthDate, FR);
  assert.equal(await tablet.getByLabel('Pourquoi venez-vous ?').inputValue(), '', 'rien du premier essai');
  await tablet.getByLabel('Pourquoi venez-vous ?').fill('Vertiges');
  await tablet.getByRole('button', { name: 'Envoyer' }).click();
  await tablet.getByRole('heading', { name: /Merci/ }).waitFor();
  await tablet.clock.runFor(61_000);
  await tablet.getByLabel(FR[0]).waitFor();
});

test('« précédent » ne rend ni un dossier après la déconnexion, ni les réponses d’un autre patient', async (t) => {
  const { open } = await startApp(t);
  // Le navigateur d'essai n'a pas de cache « précédent » : l'événement qu'il enverrait est joué.
  const restore = (page) => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));

  const file = await open('claire', 'Patients?patient=helene');
  await file.getByRole('heading', { name: /Vandamme/ }).waitFor();
  await file.evaluate(() => { localStorage.removeItem('base44_access_token'); localStorage.removeItem('token'); window.marque = true; });
  await Promise.all([file.waitForEvent('load'), restore(file)]);
  assert.equal(await file.evaluate(() => window.marque), undefined, 'page rechargée');

  const tablet = await open(null, 'questionnaire');
  await tablet.getByLabel(FR[0]).fill('12345678');
  await Promise.all([tablet.waitForEvent('load'), restore(tablet)]);
  await tablet.getByLabel(FR[0]).waitFor();
  assert.equal(await tablet.getByLabel(FR[0]).inputValue(), '');
});

test('dans le dossier : préparer depuis « Autres actions », relire les réponses, annuler', async (t) => {
  const submitted = new Date(Date.now() - 86_400_000).toISOString();
  const { open, server, problems, serverProblems } = await startApp(t, {
    changes: {
      VisitQuestionnaire: [{
        id: 'vq-1', patient_id: 'helene', cabinet_id: 'oak', kind: 'sport', status: 'rempli', language: 'fr', attempts: 0,
        expires_at: submitted, submitted_at: submitted, answers: [{ id: 'sport', value: 'Natation' }, { id: 'effort', value: 'inconnu' }],
      }],
    },
  });
  const page = await open('tom', 'Patients?patient=helene');
  await page.getByRole('button', { name: /^Sport/ }).click();
  // Les réponses se lisent aussi dans la visite préparée, à droite.
  const summary = page.getByRole('region', { name: 'Résumé du patient' });
  await summary.getByText('Natation').waitFor();
  await summary.getByText('Ne sait pas').waitFor();
  await summary.getByText(/^Sans réponse : Fréquence/).waitFor();

  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: 'Questionnaire avant la visite' }).click();
  await page.getByRole('button', { name: /^Première visite/ }).click();
  await page.getByText('En attente du patient').waitFor();
  await page.getByRole('button', { name: 'Annuler le code' }).click();
  await eventually(() => server.tables.VisitQuestionnaire.some((q) => q.status === 'annule'), 'code annulé');
  assert.deepEqual([...problems, ...serverProblems()], []);
});
