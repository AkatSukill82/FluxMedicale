import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

const ON = { CabinetConfig: [{ id: 'cfg', cabinet_name: 'Cabinet du Chêne', patient_messages_enabled: true }] };

/** Le médecin ouvre la conversation ; rend le code du lien, lu dans le QR code affiché une fois. */
async function give(doctor) {
  const answer = doctor.waitForResponse((response) => /functions\/patientChat/.test(response.url()) && response.request().postData()?.includes('"start"'));
  await doctor.getByRole('button', { name: 'Donner un lien au patient' }).click();
  await doctor.getByRole('img', { name: 'QR code du patient' }).waitFor();
  return (await (await answer).json()).code;
}

async function visit(app, code, size = 'phone') {
  const page = await app.open(null, 'messages-patient', { size });
  await page.evaluate((hash) => { window.location.hash = hash; }, code);
  await page.reload();
  return page;
}

async function enter(page, birthDate, [day, month, year, button] = ['Jour', 'Mois', 'Année', 'Ouvrir mes messages']) {
  const [y, m, d] = birthDate.split('-');
  for (const [label, value] of [[day, d], [month, m], [year, y]]) await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole('button', { name: button }).click();
}

test('le médecin donne un lien, le patient répond de son téléphone, le médecin le voit ; l’accueil ne voit rien', async (t) => {
  const app = await startApp(t, { changes: ON });
  const { open, server, problems, serverProblems } = app;
  const { birthDate } = server.tables.Patient.find(({ id }) => id === 'helene');
  const doctor = await open('claire', 'Patients?patient=helene&tab=messages');
  assert.ok(await doctor.getByRole('button', { name: 'Donner un lien au patient' }).isDisabled(), 'pas sans l’accord');
  await doctor.getByRole('checkbox', { name: "Je l'ai expliqué au patient, et il est d'accord" }).check();
  const code = await give(doctor);
  await doctor.getByRole('button', { name: "C'est fait" }).click();
  await doctor.getByRole('textbox', { name: 'Votre message' }).fill('Comment va la toux ?');
  await doctor.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await doctor.getByText('pas encore lu').waitFor();

  const phone = await visit(app, code);
  await enter(phone, '1950-01-01');
  assert.equal(await phone.evaluate(() => window.location.hash), '', 'le secret quitte aussitôt l’adresse');
  await phone.getByRole('alert').getByText(/Cette date n'est pas la bonne/).waitFor();
  await enter(phone, birthDate);
  await phone.getByText('Comment va la toux ?').waitFor();
  await phone.getByText('Claire Fontaine, Cabinet du Chêne').waitFor();
  assert.doesNotMatch(await phone.content(), /example\.be|Vandamme|Metformine/, 'ni e-mail, ni nom, ni dossier');
  await phone.getByRole('button', { name: 'Envoyer' }).click();
  await phone.getByRole('alert').getByText("Écrivez d'abord votre message.").waitFor();
  await phone.getByLabel('Votre message').fill('Mieux, merci.');
  await phone.getByRole('button', { name: 'Envoyer' }).click();
  await phone.getByRole('listitem').getByText('Mieux, merci.').waitFor();
  assert.equal(server.tables.PatientChatMessage.length, 2);
  assert.equal(await phone.getByLabel('Votre message').inputValue(), '', 'le champ se vide');

  // Gardé sur ce téléphone : la date reste demandée.
  await phone.getByRole('button', { name: 'Garder sur ce téléphone' }).click();
  await phone.goto(`${server.url}/messages-patient`);
  await enter(phone, birthDate);
  await phone.getByText('Mieux, merci.').waitFor();
  await phone.getByRole('button', { name: 'Ne plus garder' }).click();
  await phone.goto(`${server.url}/messages-patient`);
  await phone.getByText('Ouvrez cette page avec le lien ou le QR code donné par votre médecin.').waitFor();

  const inbox = await open('tom', 'Inbox');
  await inbox.getByRole('tab', { name: /^Patients/ }).click();
  await inbox.getByRole('link', { name: /Vandamme.*À lire/ }).click();
  await inbox.getByText('Mieux, merci.').waitFor();
  await eventually(() => server.tables.PatientChat[0].unread === false, 'lu par un médecin');

  const desk = await open('sofia', 'Inbox');
  await desk.getByRole('tab', { name: 'Chat interne' }).waitFor();
  assert.equal(await desk.getByRole('tab', { name: /^Patients/ }).count(), 0);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('fermée, la conversation reste lisible dans le dossier et le lien du patient ne marche plus', async (t) => {
  const app = await startApp(t, { changes: ON });
  const { birthDate } = app.server.tables.Patient.find(({ id }) => id === 'helene');
  const doctor = await app.open('claire', 'Patients?patient=helene&tab=messages', { size: 'tablet' });
  await doctor.getByRole('checkbox').check();
  const code = await give(doctor);
  await doctor.getByRole('button', { name: "C'est fait" }).click();
  await doctor.getByRole('textbox', { name: 'Votre message' }).fill('À bientôt.');
  await doctor.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await doctor.getByRole('listitem').getByText('À bientôt.').waitFor();
  await doctor.getByRole('button', { name: 'Autres actions' }).last().click();
  await doctor.getByRole('menuitem', { name: 'Fermer la conversation' }).click();
  await doctor.getByRole('button', { name: 'Fermer', exact: true }).click();
  await doctor.getByRole('heading', { name: 'La conversation est fermée' }).waitFor();
  await doctor.getByText('À bientôt.').waitFor();
  const phone = await visit(app, code);
  await enter(phone, birthDate);
  await phone.getByRole('alert').getByText(/ce lien ne marche plus/).waitFor();
});

test('éteint, l’onglet dit pourquoi et ne propose rien', async (t) => {
  const { open } = await startApp(t);
  const doctor = await open('claire', 'Patients?patient=helene&tab=messages');
  await doctor.getByText(/Les messages avec les patients sont éteints/).waitFor();
  assert.equal(await doctor.getByRole('button', { name: 'Donner un lien au patient' }).count(), 0);
});

test('consultation vidéo : le lien est vérifié, part dans l’e-mail, s’ouvre depuis l’agenda et chez le patient', async (t) => {
  const app = await startApp(t, { changes: ON });
  const { open, server, problems, serverProblems } = app;
  const helene = server.tables.Patient.find(({ id }) => id === 'helene');
  Object.assign(helene, { telecom: [{ system: 'email', value: 'helene@example.be' }], gdpr_consent: { ...helene.gdpr_consent, communication_consent: true } });
  const agenda = await open('claire', 'Agenda');
  await agenda.getByRole('button', { name: "Réglages de l'agenda" }).click();
  await agenda.getByRole('menuitem', { name: 'Planifier une consultation vidéo' }).click();
  const form = agenda.getByRole('dialog');
  await form.getByRole('combobox').first().click();
  await agenda.getByRole('option', { name: /Vandamme/ }).click();
  const day = await agenda.evaluate(() => { const d = new Date(Date.now() + 86_400_000); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); });
  await form.locator('input[type=date]').fill(day);
  await form.locator('input[type=time]').fill('17:00');
  await form.getByLabel(/^Lien de la vidéo/).fill('http://video.example.be/salle');
  await form.getByText(/Ce lien ne va pas/).waitFor();
  await form.getByRole('button', { name: 'Planifier la téléconsultation' }).click();
  await agenda.getByText('Corrigez le lien de la vidéo, ou effacez-le.').waitFor();
  await form.getByLabel(/^Lien de la vidéo/).fill('https://video.example.be/salle');
  await form.getByRole('button', { name: 'Planifier la téléconsultation' }).click();
  await form.getByText(/Le lien vidéo est dans l'e-mail du patient/).waitFor();
  const visit_ = server.tables.RendezVous.find((r) => r.type_consultation === 'Téléconsultation' && r.date === day);
  assert.equal(visit_.lien_video, 'https://video.example.be/salle');
  assert.match(server.emails.at(-1).body, /Lien de la vidéo : https:\/\/video\.example\.be\/salle/);

  const doctor = await open('claire', 'Patients?patient=helene&tab=messages');
  await doctor.getByRole('checkbox').check();
  const code = await give(doctor);
  await doctor.getByRole('textbox', { name: 'Votre message' }).fill('À demain, en vidéo.');
  await doctor.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await eventually(() => server.emails.at(-1).subject === 'Un message de votre cabinet', 'e-mail parti');
  assert.ok(!server.emails.at(-1).body.includes(code) && !server.emails.at(-1).body.includes('demain'), 'ni le lien secret, ni le message');

  const phone = await visit(app, code);
  await enter(phone, helene.birthDate);
  await phone.getByText('Le lien de la vidéo apparaît ici le jour même.').waitFor();
  assert.equal(await phone.getByRole('link', { name: 'Rejoindre la vidéo' }).count(), 0);
  visit_.date = await agenda.evaluate(() => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); });
  await phone.reload();
  await enter(phone, helene.birthDate);
  const link = phone.getByRole('link', { name: 'Rejoindre la vidéo' });
  await link.waitFor();
  assert.deepEqual([await link.getAttribute('href'), await link.getAttribute('rel')], ['https://video.example.be/salle', 'noopener noreferrer']);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
