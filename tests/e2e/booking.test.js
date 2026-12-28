import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookingPage, CODE } from '../support/booking.js';
import { eventually, startApp } from '../support/browser.js';
import { backend } from '../support/functions.js';
import { people } from './data.js';

/** Un jour d'avance : une heure trop proche ne s'annule plus en ligne. */
const OPEN = { CabinetConfig: [{ id: 'cfg', cabinet_name: 'Cabinet du Chêne', online_booking_enabled: true }], BookingPage: [bookingPage(people.tom, { delai_minutes: 1440, accueil: 'Vaccins : appelez-nous.' })] };
const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js';

/** L'application, et un Cloudflare imité des deux côtés : rien ne part vers le vrai. */
async function start(t, changes = {}) {
  const app = await startApp(t, { changes });
  const { fetch: official } = globalThis;
  const { secrets } = backend;
  backend.secrets = { ...secrets, PUBLIC_BOOKING_ALLOWED_ORIGINS: app.server.url };
  globalThis.fetch = async (url, options) => (String(url).startsWith('https://challenges.cloudflare.com/')
    ? Response.json({ success: options.body.get('response') === 'humain' }) : official(url, options));
  t.after(() => { backend.secrets = secrets; globalThis.fetch = official; });
  return {
    ...app,
    visit: async (path, options) => {
      const [address, hash] = path.split('#');
      const page = await app.open(null, address, options);
      await page.route(`${TURNSTILE}*`, (route) => route.fulfill({
        contentType: 'text/javascript', body: "window.turnstile = { render: (_, { callback }) => callback('humain') };",
      }));
      if (hash) {
        await page.evaluate((code) => { window.location.hash = code; }, hash);
        await page.reload();
      }
      return page;
    },
  };
}

/** Le premier jour libre, puis la première heure. */
async function pickFirst(page, day = 0) {
  await page.getByRole('list').getByRole('button', { disabled: false }).nth(day).click();
  const time = page.getByRole('button', { name: /^\d\d:\d\d$/ }).first();
  const chosen = await time.textContent();
  await time.click();
  return chosen;
}

test('sur son téléphone, le patient réserve ; Tom le reconnaît et relie le dossier ; le patient annule', async (t) => {
  const { open, visit, server, problems, serverProblems } = await start(t, OPEN);
  const page = await visit(`rendez-vous/${CODE}`, { size: 'phone' });
  await page.getByText('Avec Tom Maes').waitFor();
  await page.getByText('Vaccins : appelez-nous.').waitFor();
  assert.doesNotMatch(await page.content(), /tom\.maes|example\.be/, 'jamais l’e-mail du médecin');

  const time = await pickFirst(page);
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H1', 'le lecteur d’écran repart du titre');
  await page.getByRole('button', { name: 'Confirmer le rendez-vous' }).click();
  await page.getByRole('alert').getByText('Écrivez votre prénom, sans chiffre.').waitFor();
  await page.getByLabel('Prénom').fill('Marc');
  await page.getByLabel('Nom', { exact: true }).fill('Delvaux');
  await page.getByLabel('Téléphone').fill('0470 00 00 77');
  assert.equal(await page.getByRole('link', { name: 'Confidentialité et vos droits' }).getAttribute('href'), '/confidentialite');
  await page.getByRole('button', { name: 'Confirmer le rendez-vous' }).click();
  await page.getByRole('heading', { name: 'Votre rendez-vous est pris' }).waitFor();
  const rdv = () => server.tables.RendezVous.find(({ source }) => source === 'en_ligne');
  assert.deepEqual([rdv().medecin_assigne, rdv().heure_debut, rdv().patient_id], [people.tom.email, time, undefined]);

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Ajouter à mon calendrier' }).click()]);
  assert.equal(download.suggestedFilename(), 'rendez-vous.ics');
  const link = await page.getByRole('textbox', { name: "Lien d'annulation" }).inputValue();
  const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  for (const secret of ['Delvaux', '0470 00 00 77', link.split('#')[1]]) assert.ok(!kept.includes(secret), `gardé dans l’appareil : ${secret}`);
  const files = await page.evaluate(() => performance.getEntriesByType('resource').map(({ name }) => name.split('/').pop()).filter((name) => /\.js$/.test(name)));
  assert.ok(files.some((name) => name.startsWith('RendezVous-')), files.join());
  assert.deepEqual(files.filter((name) => /^(App|Patients|Agenda|Consultation|sessionPurge|base44Client|Site|Connexion|Questionnaire)-/.test(name)), [], 'aucun code du dossier');

  const doctor = await open('tom', `Agenda?date=${rdv().date}`);
  const event = doctor.getByRole('button', { name: /Marc Delvaux.*pris en ligne/ });
  await event.click();
  await doctor.getByText('Pris en ligne par le patient.').waitFor();
  await doctor.getByRole('button', { name: /^C'est Marc Delvaux/ }).click();
  await eventually(() => rdv().patient_id === 'marc', 'dossier relié');

  const cancel = await visit(link.slice(server.url.length + 1), { size: 'phone' });
  await cancel.getByRole('heading', { name: 'Annuler mon rendez-vous' }).waitFor();
  assert.doesNotMatch(await cancel.locator('body').innerText(), /Delvaux/);
  assert.equal(rdv().statut, 'Planifié', 'ouvrir le lien n’annule rien');
  await cancel.getByRole('button', { name: 'Annuler ce rendez-vous' }).click();
  await cancel.getByRole('heading', { name: 'Votre rendez-vous est annulé' }).waitFor();
  assert.equal(rdv().statut, 'Annulé');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('heure prise entre-temps : le patient en choisit une autre sans réécrire ses coordonnées, en néerlandais', async (t) => {
  const { visit, server, problems } = await start(t, OPEN);
  const page = await visit(`rendez-vous/${CODE}`, { size: 'phone', language: 'nl' });
  await page.getByRole('heading', { name: 'Een afspraak maken' }).waitFor();
  // Le premier jour n'a parfois plus qu'une heure libre : le suivant en a toujours une autre à proposer.
  const time = await pickFirst(page, 1);
  await page.getByLabel('Voornaam').fill('Lou');
  await page.getByLabel('Naam', { exact: true }).fill('Peeters');
  await page.getByLabel('Telefoon').fill('0470 00 00 88');
  const [, { date }] = await page.evaluate(async ([code, address]) => (await (await fetch(address, {
    method: 'POST', body: JSON.stringify({ action: 'page', data: { code } }),
  })).json()).jours.filter(({ complet }) => !complet), [CODE, `${server.url}/api/apps/test/functions/publicBooking`]);
  server.tables.RendezVous.push({ id: 'pris', date, heure_debut: time, duree_estimee: 30, type_consultation: 'Consultation', statut: 'Planifié', medecin_assigne: people.tom.email, cabinet_id: 'oak' });
  await page.getByRole('button', { name: 'De afspraak bevestigen' }).click();
  await page.getByRole('alert').getByText('Dit uur is net ingenomen. Kies een ander uur.').waitFor();
  assert.equal(await page.getByRole('button', { name: time, exact: true }).count(), 0);
  await page.getByRole('button', { name: /^\d\d:\d\d$/ }).first().click();
  assert.equal(await page.getByLabel('Naam', { exact: true }).inputValue(), 'Peeters');
  await page.getByRole('button', { name: 'De afspraak bevestigen' }).click();
  await page.getByRole('heading', { name: 'Uw afspraak is gemaakt' }).waitFor();
  assert.deepEqual(problems, []);
});

test('l’administratrice allume le service, Tom ouvre et règle sa page, puis la coupe', async (t) => {
  const { open, visit, server, problems, serverProblems } = await start(t);
  const doctor = await open('tom', 'Agenda', { size: 'phone' });
  await doctor.getByRole('button', { name: "Réglages de l'agenda" }).click();
  await doctor.getByRole('menuitem', { name: 'Rendez-vous en ligne' }).click();
  const dialog = doctor.getByRole('dialog', { name: 'Rendez-vous en ligne' });
  await dialog.getByText('Le service « Rendez-vous en ligne » est éteint.').waitFor();
  await dialog.getByRole('checkbox', { name: 'Samedi' }).click();
  await dialog.getByRole('switch', { name: 'Les patients peuvent prendre rendez-vous' }).click();
  const address = await dialog.getByRole('textbox', { name: 'Lien de la page' }).inputValue();
  assert.match(address, /\/rendez-vous\/[2-9a-km-np-z]{12}$/);
  await dialog.getByRole('img', { name: 'QR code de la page' }).waitFor();
  assert.deepEqual(server.tables.BookingPage[0].horaires.map(({ jour }) => jour), [1, 2, 3, 4, 5, 6], 'les jours choisis partent avec l’ouverture');

  const path = address.slice(server.url.length + 1);
  const patient = await visit(path, { size: 'phone' });
  await patient.getByRole('heading', { name: "La prise de rendez-vous en ligne n'est pas ouverte" }).waitFor();

  const admin = await open('claire', 'Utilisateurs?onglet=services');
  await admin.getByRole('switch', { name: 'Rendez-vous en ligne' }).click();
  for (const condition of await admin.getByRole('dialog').getByRole('checkbox').all()) await condition.click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Allumer' }).click();
  await eventually(() => server.tables.CabinetConfig[0].online_booking_enabled === true, 'service allumé');
  await patient.reload();
  await patient.getByText('Avec Tom Maes').waitFor();

  await dialog.getByRole('switch', { name: 'Les patients peuvent prendre rendez-vous' }).click();
  await doctor.getByRole('button', { name: 'Couper' }).click();
  await eventually(() => server.tables.BookingPage[0].actif === false, 'page coupée');
  await patient.reload();
  await patient.getByText('Appelez le cabinet pour prendre rendez-vous.').waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});
