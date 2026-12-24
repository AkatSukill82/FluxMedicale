import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, DOCTOR, refused, SECRETARY, setUp } from '../support/server.js';

const COLLEAGUE = { id: 'u3', email: 'tom@test.be', full_name: 'Tom Test', role: 'editor' };
const KEY = 'cle-de-l-agent-pour-les-essais-1234567890';
const start = (person = COLLEAGUE, data = {}) => setUp({ User: [DOCTOR, SECRETARY, COLLEAGUE], ...data }, person);
const send = (fields) => call('feedback', { action: 'send', kind: 'probleme', impact: 'gene', text: 'Le bouton ne répond pas', page: 'Agenda', app_version: '0.9', ...fields });
const asAgent = (fields) => call('feedback', { key: KEY, action: 'agent_update', ...fields });

test('un retour arrive chez l’administrateur, avec la page et la version', async () => {
  const { tables } = start();
  assert.equal((await send({ page: 'Patients/labo', screen: '1366x768', browser: 'Chrome 131' })).status, 200);
  const [saved] = tables.Feedback;
  assert.deepEqual(
    [saved.author_id, saved.status, saved.priority, saved.page, saved.app_version, saved.screen, saved.browser],
    ['u3', 'recu', 2, 'Patients/labo', '0.9', '1366x768', 'Chrome 131'],
  );
  assert.deepEqual(tables.Notification.map((n) => [n.recipient_email, n.link]), [[DOCTOR.email, 'Nouveautes?vue=retours']]);
});

test('ce qui bloque ou peut toucher un patient passe devant', async () => {
  const cases = [
    [{ impact: 'bloque' }, 1],
    [{ impact: 'detail', text: 'L’allergie ne s’affiche pas' }, 1],
    [{ impact: 'gene' }, 2],
    [{ impact: 'detail' }, 3],
    [{ kind: 'idee', text: 'Afficher les allergies en grand' }, 3],
  ];
  for (const [fields, expected] of cases) {
    start();
    assert.equal((await send(fields)).data.priority, expected, JSON.stringify(fields));
  }
});

test('l’expéditeur ne choisit ni la priorité, ni l’accord, ni l’auteur', async () => {
  const { tables } = start();
  await send({ impact: 'detail', priority: 1, status: 'valide', author_id: 'u1', proposal: 'x', page: 'Patients?patient=abc', app_version: '<b>' });
  const [saved] = tables.Feedback;
  assert.deepEqual([saved.priority, saved.status, saved.author_id, saved.proposal, saved.page, saved.app_version], [3, 'recu', 'u3', undefined, undefined, undefined]);
});

test('texte vide, type inconnu et envois en rafale sont refusés', async () => {
  const { tables } = start();
  assert.equal((await send({ text: '  ' })).status, 400);
  assert.equal((await send({ kind: 'autre' })).status, 400);
  await send({ text: 'a'.repeat(9000) });
  assert.equal(tables.Feedback[0].text.length, 2000);
  for (let i = 1; i < 30; i += 1) await send();
  assert.equal((await send()).status, 429);
});

test('chacun lit ses retours, l’administrateur les lit tous, personne ne les modifie en direct', async () => {
  const { database, tables } = start();
  await send();
  tables.Feedback[0].proposal = 'Déplacer le bouton';
  const as = (person) => database.entity('Feedback', person);
  assert.equal((await as(SECRETARY).list()).length, 0);
  assert.equal((await as(DOCTOR).list())[0].proposal, 'Déplacer le bouton');
  const [own] = await as(COLLEAGUE).list();
  assert.equal(own.proposal, undefined, 'la proposition de l’agent est pour l’administrateur');
  await refused(as(COLLEAGUE).update(own.id, { status: 'valide' }));
  await refused(as(DOCTOR).update(own.id, { text: 'autre' }));
  await refused(as(COLLEAGUE).create({ author_id: 'u3', kind: 'idee', text: 'xxx', status: 'valide', priority: 1 }));
});

test('l’administrateur répond, et la personne est prévenue', async () => {
  const { tables, signIn } = start();
  const { data: { id } } = await send();
  assert.equal((await call('feedback', { action: 'update', id, status: 'valide' })).status, 403);
  signIn(DOCTOR);
  tables.Notification.length = 0;
  assert.equal((await call('feedback', { action: 'update', id, status: 'refuse' })).status, 400, 'un refus s’explique');
  assert.equal((await call('feedback', { action: 'update', id, status: 'refuse', reply: 'Le bouton existe déjà sous « Plus ».' })).status, 200);
  assert.equal(tables.Feedback[0].status, 'refuse');
  assert.deepEqual(tables.Notification.map((n) => [n.recipient_email, n.message]), [[COLLEAGUE.email, 'Le bouton existe déjà sous « Plus ».']]);
  await call('feedback', { action: 'update', id, priority: 1 });
  assert.equal(tables.Notification.length, 1, 'changer la priorité ne prévient personne');
});

test('l’agent n’entre qu’avec sa clé, et ne voit pas qui a écrit', async () => {
  start();
  await send();
  for (const key of [undefined, '', 'autre', KEY.slice(0, -1)]) {
    assert.equal((await call('feedback', { action: 'agent_list', key })).status, 401);
    assert.equal((await asAgent({ key, id: 'x' })).status, 401);
  }
  const { data } = await call('feedback', { action: 'agent_list', key: KEY });
  assert.equal(data.items[0].text, 'Le bouton ne répond pas');
  assert.ok(!JSON.stringify(data).includes('tom@test.be') && !JSON.stringify(data).includes('Tom Test'));
});

test('l’agent ne se donne jamais l’accord et ne ferme rien à la place de l’administrateur', async () => {
  const { tables, signIn } = start();
  const { data: { id } } = await send();
  assert.equal((await asAgent({ id, status: 'valide' })).status, 403);
  assert.equal((await asAgent({ id, status: 'refuse', reply: 'non' })).status, 403);
  assert.equal((await asAgent({ id, status: 'a_valider' })).status, 400, 'une demande d’accord s’explique');
  await asAgent({ id, text: 'autre texte', author_id: 'u1' });
  assert.deepEqual([tables.Feedback[0].text, tables.Feedback[0].author_id], ['Le bouton ne répond pas', 'u3']);

  assert.equal((await asAgent({ id, status: 'a_valider', proposal: 'Changer les droits du secrétariat' })).status, 200);
  assert.ok(tables.Notification.some((n) => n.title === 'Un retour attend votre accord' && n.recipient_email === DOCTOR.email));
  signIn(DOCTOR);
  const { proposal_id } = tables.Feedback[0];
  assert.equal((await call('feedback', { action: 'update', id, status: 'valide', proposal_id })).status, 200);
  assert.equal((await asAgent({ id, proposal: 'Autre chose' })).status, 409, 'l’accord vaut pour la proposition lue');
  assert.equal(tables.Feedback[0].proposal, 'Changer les droits du secrétariat');
});

test('l’agent signale ce qui est fait, avec la version', async () => {
  const { tables } = start();
  const { data: { id } } = await send();
  assert.equal((await asAgent({ id, status: 'fait' })).status, 400);
  assert.equal((await asAgent({ id, status: 'fait', fixed_in: '0.10', reply: 'Le bouton répond.' })).status, 200);
  assert.deepEqual([tables.Feedback[0].status, tables.Feedback[0].fixed_in], ['fait', '0.10']);
  assert.ok(tables.Notification.some((n) => n.recipient_email === COLLEAGUE.email && n.message === 'Le bouton répond. Disponible dès la version 0.10.'));
  assert.equal((await asAgent({ id, priority: 1 })).status, 409, 'un retour clos ne change plus');
  assert.deepEqual((await call('feedback', { action: 'agent_list', key: KEY })).data.items, []);
});

test('une proposition changée après l’affichage ne reçoit pas l’accord', async () => {
  const { tables, signIn } = start();
  const { data: { id } } = await send();
  const approve = (proposal_id) => call('feedback', { action: 'update', id, status: 'valide', proposal_id });
  await asAgent({ id, status: 'a_valider', proposal: 'Déplacer le bouton' });
  const shown = tables.Feedback[0].proposal_id;
  await asAgent({ id, status: 'a_valider', proposal: 'Ouvrir tous les dossiers', files: ['src/lib/practice.js'] });
  assert.equal(tables.Notification.filter((n) => n.title === 'Un retour attend votre accord').length, 2, 'chaque proposition prévient');
  signIn(DOCTOR);
  assert.equal((await approve(shown)).status, 409);
  assert.equal((await approve(undefined)).status, 409);
  assert.equal(tables.Feedback[0].status, 'a_valider');
  assert.equal((await approve(tables.Feedback[0].proposal_id)).status, 200);
  assert.deepEqual((await call('feedback', { action: 'agent_list', key: KEY })).data.items[0].files, ['src/lib/practice.js']);
  assert.equal((await asAgent({ id, files: ['base44/shared/auth.ts'] })).status, 409, 'la liste acceptée ne s’allonge pas');
  assert.equal((await asAgent({ id, status: 'a_valider', proposal: 'x', files: ['../ailleurs', 'a b'] })).status, 400);
});

test('des envois simultanés ne dépassent pas la limite et ne noient pas l’administrateur', async () => {
  const { tables } = start();
  const answers = await Promise.all(Array.from({ length: 60 }, () => send({ impact: 'bloque' })));
  assert.equal(tables.Feedback.length, 30);
  assert.equal(answers.filter(({ status }) => status === 429).length, 30);
  assert.equal(tables.Notification.length, 1);
});

test('un retour plus urgent prévient quand même', async () => {
  const { tables } = start();
  await send({ impact: 'detail' });
  await send({ impact: 'detail' });
  await send({ impact: 'bloque' });
  assert.deepEqual(tables.Notification.map((n) => n.title).sort(), ['Nouveau retour', 'Retour urgent']);
});

test('un retour urgent ne se perd pas derrière 200 autres', async () => {
  const Feedback = Array.from({ length: 250 }, (_, i) => ({ id: `f${i}`, author_id: 'u3', kind: 'idee', text: 'Idée', status: 'recu', priority: i === 249 ? 1 : 3 }));
  start(COLLEAGUE, { Feedback });
  assert.equal((await call('feedback', { action: 'agent_list', key: KEY })).data.items[0].id, 'f249');
});

test('le serveur retire aussi les numéros et les adresses', async () => {
  const { tables } = start();
  await send({ text: 'Erreur pour 85.01.15-123.45, 0470 12 34 56 et a.b@test.be depuis la version 0.9, 1180x820' });
  assert.equal(tables.Feedback[0].text, 'Erreur pour [numéro], [téléphone] et [e-mail] depuis la version 0.9, 1180x820');
});
