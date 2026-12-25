import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../support/database.js';
import { call, setUp } from '../support/server.js';

// Le partage envoie des centaines de demandes à Base44 : trop de demandes ou une panne ne doivent pas l'empêcher d'aboutir.

const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const IN = { cabinet_id: 'new', cabinet_membre: 'oui' };
const boss = person('boss', 'admin');
const desk = person('desk', 'user');
const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', ...fields });
const patient = by(boss, 'p', { name: [{ family: 'Test', given: ['Patient'] }], birthDate: '1980-01-01', gender: 'female', cabinet_id: 'boss' });
const allergy = by(boss, 'a', { patient_id: 'p', allergen: 'Latex', allergen_type: 'OTHER', severity: 'SEVERE', cabinet_id: 'boss' });

/** `before(entité, méthode)` passe avant chaque demande du serveur, et peut la refuser. */
function world(data, before = () => {}) {
  const s = setUp({ User: [boss, desk], Cabinet: [{ id: 'new', nom: 'Neuf' }], ...data }, boss);
  const { entitiesFor } = s.database;
  const w = { ...s, before, requests: 0 };
  s.database.entitiesFor = (user, isService) => new Proxy({}, { get: (_, name) => new Proxy(entitiesFor(user, isService)[name], {
    get: (entity, method) => async (...args) => {
      w.requests += 1;
      await w.before(name, method);
      return entity[method](...args);
    },
  }) });
  w.set = (...user_ids) => call('cabinet', { action: 'set_members', cabinet_id: 'new', user_ids, patients_informed: true });
  w.attach = () => call('cabinet', { action: 'attach', cabinet_id: 'new' });
  return w;
}
const quiet = (t) => t.mock.method(console, 'error', () => {});
const outage = () => { throw new ApiError(500, 'panne'); };

test('créer son cabinet avec une secrétaire aboutit même quand Base44 demande de ralentir', async (t) => {
  let left = 25;
  const pauses = [];
  t.mock.method(globalThis, 'setTimeout', (go, ms) => { pauses.push(ms); left = 25; queueMicrotask(go); });
  const w = world({ Patient: [patient], Allergy: [allergy] }, () => {
    if (left <= 0) throw new ApiError(429, 'Rate limit exceeded');
    left -= 1;
  });
  assert.deepEqual((await w.set('boss', 'desk')).data, { members: 2, added: 2, removed: 0, waiting: 0 });
  assert.equal((await w.attach()).data.next, null);
  assert.ok(pauses.length > 0 && pauses.every((ms) => ms >= 1000), `${pauses}`);
  assert.deepEqual([w.tables.Patient[0].cabinet_id, w.tables.Allergy[0].cabinet_id], ['new', 'new']);
});

test('Base44 refuse toujours : la demande s’arrête au lieu d’insister sans fin', async (t) => {
  quiet(t);
  let pauses = 0;
  t.mock.method(globalThis, 'setTimeout', (go) => { pauses += 1; queueMicrotask(go); });
  const w = world({}, (name, method) => { if (method === 'list') throw new ApiError(429, 'Rate limit exceeded'); });
  assert.equal((await w.set('boss', 'desk')).status, 500);
  assert.ok(pauses < 10, `${pauses} pauses`);
});

test('partage coupé par une panne : l’essai suivant reprend où il en était', async (t) => {
  quiet(t);
  const w = world({ User: [{ ...boss, ...IN }, { ...desk, ...IN }], Patient: [patient], Allergy: [allergy] });
  w.before = (name) => name === 'Allergy' && outage();
  assert.equal((await w.attach()).status, 500);
  assert.ok(w.tables.Cabinet[0].rattachement_suivi.etape > 0);
  assert.equal(w.tables.Patient[0].cabinet_id, 'boss', 'le dossier ne s’ouvre pas avant ses allergies');

  const again = [];
  w.before = (name, method) => { if (method === 'updateMany') again.push(name); if (name === 'RendezVous') outage(); };
  assert.equal((await w.attach()).data.next, null);
  assert.equal(again[0], 'Allergy');
  assert.deepEqual([w.tables.Patient[0].cabinet_id, w.tables.Allergy[0].cabinet_id], ['new', 'new']);
});

test('partage coupé, puis un médecin part et revient : ses fiches ne sont pas sautées', async (t) => {
  quiet(t);
  const appointment = by(boss, 'r', { date: '2026-12-20', heure_debut: '09:00', statut: 'Planifié', type_consultation: 'Consultation', cabinet_id: 'boss' });
  const w = world({ User: [{ ...boss, ...IN }, { ...desk, ...IN }], Patient: [patient], Allergy: [allergy], RendezVous: [appointment] });
  w.before = (name, method) => name === 'Patient' && method === 'updateMany' && outage();
  assert.equal((await w.attach()).status, 500);
  w.before = () => {};
  assert.equal((await w.set('desk')).status, 200);
  assert.equal(w.tables.Allergy[0].cabinet_id, 'boss', 'elles repartent avec lui');
  assert.equal((await w.set('boss', 'desk')).status, 200);
  assert.equal((await w.attach()).data.next, null);
  assert.deepEqual([w.tables.Patient[0].cabinet_id, w.tables.Allergy[0].cabinet_id], ['new', 'new']);
});

test('un cabinet sans anciennes fiches se partage en peu de demandes', async () => {
  const w = world({ User: [{ ...boss, ...IN }, { ...desk, ...IN }] });
  assert.equal((await w.attach()).data.next, null);
  assert.ok(w.requests < 80, `${w.requests} demandes`);
});
