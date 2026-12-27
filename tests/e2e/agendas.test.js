import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'date-fns';
import { eventually, startApp } from '../support/browser.js';

const network = globalThis.fetch;
const LINK = 'https://calendar.google.com/calendar/ical/tom/private-essai/basic.ics';
const today = format(new Date(), 'yyyyMMdd');
const calendar = (...events) => [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Google de Tom',
  ...events.flatMap(([uid, start, end, title]) => [
    'BEGIN:VEVENT', `UID:${uid}@google.com`, `DTSTART;TZID=Europe/Brussels:${today}T${start}00`, `DTEND;TZID=Europe/Brussels:${today}T${end}00`, `SUMMARY:${title}`, 'END:VEVENT',
  ]),
  'END:VCALENDAR',
].join('\r\n');

const openDialog = async (page) => {
  await page.getByRole('button', { name: "Réglages de l'agenda" }).click();
  await page.getByRole('menuitem', { name: 'Relier un agenda externe' }).click();
  return page.getByRole('dialog', { name: 'Relier un agenda externe' });
};

test('la secrétaire relie l’agenda de Tom, note l’arrivée et choisit le patient en un toucher', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const { fetch: official } = globalThis;
  globalThis.fetch = async (url, options) => (String(url) === LINK ? new Response(calendar(['a', '1500', '1520', 'DELVAUX Marc'])) : official(url, options));

  const page = await open('sofia', 'Agenda', { size: 'tablet' });
  const dialog = await openDialog(page);
  await dialog.getByRole('textbox', { name: "Lien de l'autre agenda" }).fill(LINK);
  assert.equal(await dialog.getByRole('button', { name: 'Relier' }).isDisabled(), true, 'il faut d’abord dire de quel médecin');
  await dialog.getByRole('combobox', { name: 'Agenda de' }).click();
  await page.getByRole('option', { name: 'Tom Maes' }).click();
  await dialog.getByRole('button', { name: 'Relier' }).click();
  await dialog.getByText("1 rendez-vous, lu à l'instant").waitFor();
  assert.equal(await dialog.getByText('Google de Tom').count(), 1);
  assert.doesNotMatch(await page.content(), /private-essai/, 'l’adresse ne revient pas à l’écran');
  await page.keyboard.press('Escape');

  const event = page.getByRole('button', { name: /15:00.*autre agenda/ });
  await event.click();
  await page.getByText('Vient de « Google de Tom ». Changez l\'heure là-bas.').waitFor();
  for (const name of ['Déplacer', 'Annuler le rendez-vous']) assert.equal(await page.getByRole('button', { name }).count(), 0, name);
  await page.getByRole('button', { name: /^C'est Marc Delvaux, né le \d\d\/\d\d\/\d{4} \?$/ }).click();
  const external = () => server.tables.RendezVous.find(({ agenda_uid }) => agenda_uid === 'a@google.com');
  await eventually(() => external().patient_id === 'marc', 'patient relié');

  await event.click();
  await page.getByRole('link', { name: 'Ouvrir le dossier' }).waitFor();
  await page.getByRole('button', { name: /^C'est / }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Patient arrivé' }).click();
  await page.getByRole('region', { name: "Salle d'attente" }).getByRole('link', { name: /Marc Delvaux/ }).waitFor();
  assert.match(external().arrive_a, /^\d\d:\d\d$/);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('sur téléphone, Tom crée un lien vers FluxMed, puis le coupe', async (t) => {
  const { open, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Agenda', { size: 'phone' });
  const dialog = await openDialog(page);
  await dialog.getByRole('button', { name: 'Créer le lien' }).click();
  const address = await dialog.getByRole('textbox', { name: "Lien à coller dans l'autre agenda" }).inputValue();
  const read = async () => { const answer = await network(address); return { status: answer.status, text: await answer.text() }; };
  const { status, text } = await read();
  assert.equal(status, 200);
  assert.match(text, /SUMMARY:Rendez-vous/);
  assert.doesNotMatch(text, /Delvaux|Tension/);

  await dialog.getByRole('button', { name: /^Autres actions pour Lien du/ }).click();
  await page.getByRole('menuitem', { name: 'Couper' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Couper' }).click();
  await dialog.getByRole('button', { name: 'Créer le lien' }).waitFor();
  assert.equal((await read()).status, 404);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('retirer un agenda demande confirmation, puis libère la plage', async (t) => {
  const { open, server } = await startApp(t);
  const { fetch: official } = globalThis;
  globalThis.fetch = async (url, options) => (String(url) === LINK ? new Response(calendar(['b', '2358', '2359', 'Suivi'])) : official(url, options));
  const page = await open('tom', 'Agenda');
  const dialog = await openDialog(page);
  await dialog.getByRole('textbox', { name: "Lien de l'autre agenda" }).fill('https://192.168.0.1/agenda.ics');
  await dialog.getByRole('button', { name: 'Relier' }).click();
  await page.getByText(/Collez le lien entier/).waitFor();
  await dialog.getByRole('textbox', { name: "Lien de l'autre agenda" }).fill(LINK);
  await dialog.getByRole('button', { name: 'Relier' }).click();
  await dialog.getByRole('button', { name: 'Autres actions pour Google de Tom' }).click();
  await page.getByRole('menuitem', { name: 'Retirer' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await eventually(() => server.tables.AgendaLink.length === 0, 'agenda retiré');
  assert.equal(server.tables.RendezVous.find(({ agenda_uid }) => agenda_uid === 'b@google.com').statut, 'Annulé');
});
