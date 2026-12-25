import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import { loadFunction } from '../support/functions.js';
import { code } from '../support/totp.js';

/** Active la double authentification d'une personne, comme elle le ferait dans ses réglages. */
async function enroll(server, person) {
  const run = await loadFunction('mfa');
  const mfa = async (body) => (await run(new Request('https://essai.test', { method: 'POST', headers: { authorization: `Bearer ${person}` }, body: JSON.stringify(body) }))).json();
  const { secret } = await mfa({ action: 'enroll_start' });
  const { seance } = await mfa({ action: 'enroll_confirm', code: code(secret) });
  await mfa({ action: 'close', jeton: seance.jeton });
  // Un code ne sert qu'une fois : l'essai n'attend pas trente secondes le suivant.
  const next = () => { server.tables.MFADevice.forEach((device) => { device.last_used_counter = 0; }); return code(secret); };
  return { next };
}

const account = (server, id) => server.tables.User.find((u) => u.id === id);
const enterCode = async (page, value) => {
  await page.getByRole('heading', { name: 'Code de vérification' }).waitFor();
  await page.getByRole('textbox').last().fill(value);
  await page.getByRole('button', { name: 'Ouvrir FluxMed' }).click();
};
/** L'accès se ferme sans que ce navigateur le sache : séance finie, ou code activé ailleurs. */
const shut = (server, id) => {
  account(server, id).acces_dossiers = '';
  server.tables.AccessSession.filter((s) => s.user_id === id).forEach((s) => { s.fin = new Date().toISOString(); });
};

for (const size of ['tablet', 'phone']) {
  test(`l’accès se ferme pendant une consultation : le code, puis rien n’est perdu (${size})`, async (t) => {
    const { open, server, problems } = await startApp(t);
    const { next } = await enroll(server, 'tom');
    const page = await open('tom', 'Patients?patient=marc', { size });
    await page.getByRole('heading', { name: 'Code de vérification' }).waitFor();
    assert.equal(await page.getByText('Delvaux').count(), 0, 'rien avant le code');
    await enterCode(page, next());
    await page.getByRole('button', { name: 'Nouvelle consultation' }).first().click();
    const visit = page.getByRole('dialog', { name: 'Nouvelle consultation' });
    await visit.getByRole('textbox', { name: /Motif/ }).fill('Douleur au genou');

    shut(server, 'tom');
    await visit.getByRole('button', { name: /^Terminer/ }).click();
    await page.getByText('Votre saisie vous attend.').waitFor();
    await enterCode(page, '000000');
    await page.getByRole('alert').filter({ hasText: "Ce code n'est pas le bon" }).waitFor();
    await enterCode(page, next());
    const saved = await eventually(() => server.tables.Consultation.find((c) => c.motif?.endsWith('Douleur au genou') && c.statut === 'Completee'), 'consultation enregistrée après le code');
    assert.equal(saved.patient_id, 'marc');
    assert.ok(!server.tables.Feedback.some((f) => f.kind === 'panne'), 'une séance finie n’est pas une panne');
    assert.deepEqual(problems, []);
  });
}

test('le même médecin sur le PC et la tablette : se déconnecter de l’un ne ferme pas l’autre', async (t) => {
  const { open, server, serverProblems } = await startApp(t);
  const { next } = await enroll(server, 'tom');
  const desk = await open('tom', 'Patients?patient=helene');
  await enterCode(desk, next());
  await desk.getByText(/Contrôle du diabète/).first().waitFor();
  const tablet = await open('tom', 'Patients?patient=helene', { size: 'tablet' });
  await enterCode(tablet, next());
  await tablet.getByText(/Contrôle du diabète/).first().waitFor();

  // Recharger, ou ouvrir un second onglet, ne redemande rien.
  await desk.goto(`${server.url}/Patients?patient=marc`);
  await desk.getByText(/Delvaux/).first().waitFor();
  const jeton = await desk.evaluate(() => JSON.parse(localStorage.getItem('fluxmed_seance')).jeton);
  await desk.evaluate(() => { localStorage.setItem('fluxmed_last_activity', '1'); });
  await desk.reload();
  await desk.waitForURL(/connexion/);
  await eventually(() => server.events.some(([kind, name, action]) => kind === 'FN' && name === 'mfa' && action === 'close'), 'séance fermée sur le serveur');
  assert.equal(await desk.evaluate((value) => JSON.stringify(localStorage).includes(value), jeton), false);
  assert.equal(account(server, 'tom').acces_dossiers, 'ouvert');
  await tablet.goto(`${server.url}/Patients?patient=helene`);
  await tablet.getByText(/Contrôle du diabète/).first().waitFor();
  assert.deepEqual(serverProblems(), []);
});

test('la double authentification ne répond pas : rien ne s’ouvre, et le médecin sait quoi faire', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open(null, 'connexion');
  let isDown = true;
  await page.route(/\/functions\/mfa/, (route) => (isDown ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"x"}' }) : route.fallback()));
  await page.goto(`${server.url}/Patients?patient=helene&app_id=test&server_url=${server.url}&access_token=claire`);
  await page.getByRole('heading', { name: 'La double authentification ne répond pas' }).waitFor();
  assert.equal(await page.getByText('Vandamme').count(), 0);
  assert.notEqual(account(server, 'claire').acces_dossiers, 'ouvert');
  isDown = false;
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await page.getByText(/Contrôle du diabète/).first().waitFor();
});
