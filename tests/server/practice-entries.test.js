import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agreeToAll, call, refused, setUp } from '../support/server.js';

// Personne n'entre dans un cabinet sans l'accord d'un de ses médecins, administrateur compris.

const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const ELM = { cabinet_id: 'elm', cabinet_membre: 'oui' };
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const desk = person('desk', 'user', OAK);
const boss = person('boss', 'admin', OAK);
const eva = person('eva', 'editor', ELM);
const elmBoss = person('elmBoss', 'admin', ELM);
const owner = person('owner', 'admin');
const puppet = person('puppet', 'user');
const solo = person('solo', 'editor');
const fresh = person('fresh', 'editor');
const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', name: [{ family: 'Test', given: ['Patient'] }], ...fields });
const ORIGIN = { User: [anne, ben, desk, eva, elmBoss, owner, puppet, solo, fresh], Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }], Patient: [by(anne, 'p', { cabinet_id: 'oak' }), by(solo, 's', { cabinet_id: 'solo' })] };

function world(data = {}, caller = owner) {
  const s = setUp({ ...ORIGIN, ...data }, caller);
  const now = (id) => s.tables.User.find((u) => u.id === id);
  const as = (who, body) => { s.signIn(who); return call('cabinet', body); };
  return {
    ...s, now, as,
    set: (who, cabinet_id, ...user_ids) => as(who, { action: 'set_members', cabinet_id, user_ids, patients_informed: true }),
    entries: async (who) => (await as(who, { action: 'entries' })).data,
    answer: async (who, accept, index = 0) => as(who, { action: 'answer_entry', entry_id: s.tables.CabinetEntry[index]?.id || 'x', accept }),
    seen: async (id) => (await s.database.entity('Patient', now(id)).list()).map((p) => p.id).sort(),
  };
}

test('l’administrateur s’ajoute : rien ne s’ouvre avant l’accord d’un médecin du cabinet', async () => {
  const w = world();
  assert.deepEqual((await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'owner')).data, { members: 3, added: 0, removed: 0, waiting: 1 });
  assert.deepEqual([await w.seen('owner'), w.now('owner').cabinet_id], [[], undefined]);
  assert.deepEqual(w.tables.Notification.map((n) => n.recipient_email).sort(), [anne.email, ben.email]);
  assert.equal((await w.entries(owner)).waiting.length, 1, 'il voit que cela attend');

  // Ni lui, ni le secrétariat, ni un médecin d'ailleurs ne répond à la place du cabinet.
  for (const who of [owner, desk, eva, elmBoss, solo]) {
    assert.deepEqual((await w.entries(who)).entries, [], who.id);
    assert.equal((await w.answer(who, true)).status, 404, who.id);
  }
  assert.deepEqual(await w.seen('owner'), []);
  // Redemander ne crée pas une seconde demande et ne prévient pas deux fois.
  await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'owner');
  assert.deepEqual([w.tables.CabinetEntry.length, w.tables.Notification.length], [1, 2]);

  const { entries: [entry] } = await w.entries(anne);
  assert.deepEqual([entry.name, entry.role, entry.sorte, entry.cabinet, entry.answer], ['owner', 'admin', 'entree', 'Chêne', 'cabinet']);
  assert.deepEqual((await w.answer(anne, true)).data, { accepted: true, waiting: false });
  assert.deepEqual([await w.seen('owner'), w.tables.CabinetEntry.length], [['p'], 0]);
  assert.ok(w.tables.AuditLog.some((l) => l.action === 'CABINET_ENTRY_ACCEPTED' && l.user_email === anne.email));
  assert.equal(w.tables.Cabinet[0].rattachement, 0, 'ses anciennes fiches se rattacheront');
});

test('refusé : rien ne change et l’administrateur l’apprend', async () => {
  const w = world();
  await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'puppet');
  for (const accept of [false, undefined, 'true', 1, { $ne: null }]) {
    if (!w.tables.CabinetEntry.length) await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'puppet');
    assert.deepEqual((await w.answer(ben, accept)).data, { accepted: false });
  }
  assert.equal(w.now('puppet').cabinet_membre, undefined);
  assert.ok(w.tables.Notification.some((n) => n.recipient_email === owner.email && n.title === 'Demande refusée'));
});

test('un médecin ou un administrateur du cabinet qui ajoute quelqu’un donne son accord', async () => {
  const w = world({ User: [...ORIGIN.User, boss] }, boss);
  assert.deepEqual((await w.set(boss, 'oak', 'anne', 'ben', 'desk', 'boss', 'puppet', 'fresh')).data, { members: 6, added: 2, removed: 0, waiting: 0 });
  assert.deepEqual(await w.seen('fresh'), ['p']);
});

test('les dossiers d’un médecin seul ne s’ouvrent pas à un cabinet sans son accord à lui', async () => {
  const w = world({ Cabinet: [...ORIGIN.Cabinet, { id: 'new', nom: 'Neuf' }] });
  // Le détour : un cabinet neuf, l'administrateur, et le médecin dont il veut lire les dossiers.
  assert.deepEqual((await w.set(owner, 'new', 'owner', 'solo')).data, { members: 1, added: 1, removed: 0, waiting: 1 });
  await w.as(owner, { action: 'attach', cabinet_id: 'new' });
  assert.deepEqual([await w.seen('owner'), w.tables.Patient[1].cabinet_id], [[], 'solo']);
  assert.equal((await w.answer(owner, true)).status, 404);
  assert.deepEqual((await w.entries(solo)).entries.map((e) => e.answer), ['personne']);
  assert.equal((await w.answer(solo, true)).data.waiting, false);
  assert.equal(w.now('solo').cabinet_id, 'new');
});

test('les deux accords, dans n’importe quel ordre', async () => {
  for (const order of [[anne, solo], [solo, anne]]) {
    const w = world();
    await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'solo');
    assert.equal((await w.answer(order[0], true)).data.waiting, true);
    assert.equal(w.now('solo').cabinet_membre, undefined);
    assert.equal((await w.answer(order[0], true)).status, 404, 'pas deux fois le même');
    assert.equal((await w.answer(order[1], true)).data.waiting, false);
    assert.equal(w.now('solo').cabinet_membre, 'oui');
  }
});

test('vider un cabinet de ses médecins ne donne pas ses dossiers', async () => {
  const w = world();
  assert.equal((await w.set(owner, 'oak', 'desk')).status, 200, 'il ne reste que le secrétariat');
  assert.deepEqual(w.tables.Cabinet[0].medecins_connus, ['anne', 'ben']);
  assert.equal((await w.set(owner, 'oak', 'desk', 'owner')).status, 400);
  assert.equal((await w.set(owner, 'oak', 'desk', 'owner', 'solo', 'eva')).status, 400);
  assert.equal((await w.set(owner, 'oak', 'desk', 'puppet')).status, 400);
  await refused(w.database.entity('Cabinet', owner).update('oak', { medecins_connus: ['owner'] }));
  // Le secrétariat ne devient pas médecin pour ouvrir la porte.
  assert.equal((await w.as(owner, { action: 'set_role', user_id: 'desk', role: 'editor' })).status, 409);
  // Une médecin d'avant revient : c'est elle qui accepte l'administrateur.
  assert.deepEqual((await w.set(owner, 'oak', 'desk', 'anne', 'owner')).data, { members: 2, added: 1, removed: 0, waiting: 1 });
  assert.deepEqual([await w.seen('anne'), await w.seen('owner')], [['p'], []]);
});

test('retirer leur rôle aux médecins ne donne rien non plus', async () => {
  const w = world();
  for (const id of ['anne', 'ben']) assert.equal((await w.as(owner, { action: 'set_role', user_id: id, role: 'user' })).data.role, 'user');
  assert.equal((await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'owner')).status, 400);
  assert.equal((await w.as(owner, { action: 'set_role', user_id: 'ben', role: 'editor' })).data.role, 'editor', 'le dernier médecin retrouve son rôle');
  assert.equal((await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'owner')).data.waiting, 1);
});

test('cabinet déjà vide à la mise en ligne : un auteur de ses dossiers le rouvre, pas celui qui demande', async () => {
  const gone = person('anne', 'editor');
  const w = world({ User: [gone, owner, solo], Patient: [by(gone, 'p', { cabinet_id: 'oak' }), by(owner, 'q', { cabinet_id: 'oak' })] });
  assert.equal((await w.set(owner, 'oak', 'owner')).status, 400);
  assert.deepEqual((await w.set(owner, 'oak', 'owner', 'anne')).data, { members: 1, added: 1, removed: 0, waiting: 1 });
});

test('un membre ne reçoit pas plus de droits sans l’accord d’un médecin du cabinet', async () => {
  const w = world();
  assert.deepEqual((await w.as(owner, { action: 'set_role', user_id: 'desk', role: 'editor' })).data, { role: 'user', waiting: true });
  assert.equal(w.now('desk').role, 'user');
  for (const who of [owner, desk, eva]) assert.equal((await w.answer(who, true)).status, 404, who.id);
  const { entries: [entry] } = await w.entries(ben);
  assert.deepEqual([entry.sorte, entry.before, entry.role], ['role', 'secretaire_medicale', 'editor']);
  assert.equal((await w.answer(ben, true)).data.waiting, false);
  assert.equal(w.now('desk').role, 'editor');

  // Moins de droits, ou une personne sans cabinet : tout de suite.
  assert.equal((await w.as(owner, { action: 'set_role', user_id: 'desk', role: 'user' })).data.role, 'user');
  assert.equal((await w.as(owner, { action: 'set_role', user_id: 'puppet', role: 'editor' })).data.role, 'editor');
  // Une médecin ne s'accorde pas elle-même le rôle d'administratrice ; une collègue oui.
  await w.as(owner, { action: 'set_role', user_id: 'anne', role: 'admin' });
  assert.equal((await w.answer(anne, true)).status, 404);
  assert.equal((await w.answer(ben, true)).status, 200);
  assert.equal(w.now('anne').role, 'admin');
});

test('le rôle ne s’écrit pas en direct, même par l’administrateur', async () => {
  const w = world();
  for (const role of ['editor', 'admin']) {
    await refused(w.database.entity('User', owner).update('desk', { role }));
    await refused(w.database.updateSelf(w.now('desk'), { role }));
  }
  for (const who of [owner, anne]) await refused(w.database.entity('CabinetEntry', who).create({ cabinet_id: 'oak', user_id: 'owner', sorte: 'entree', role: 'admin', attend: [], demande_par: 'owner' }));
  assert.equal(w.now('desk').role, 'user');
});

test('le rôle change pendant l’attente : la réponse porte sur le nouveau', async () => {
  const w = world();
  await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'puppet');
  await w.as(owner, { action: 'set_role', user_id: 'puppet', role: 'admin' });
  assert.equal((await w.answer(anne, true)).status, 409);
  assert.equal(w.now('puppet').cabinet_membre, undefined);
  assert.equal((await w.entries(anne)).entries[0].role, 'admin');
  // Accepté comme médecin par le cabinet, puis devenu administrateur avant sa propre réponse.
  const v = world();
  await v.set(owner, 'oak', 'anne', 'ben', 'desk', 'solo');
  await v.answer(anne, true);
  await v.as(owner, { action: 'set_role', user_id: 'solo', role: 'admin' });
  assert.equal((await v.answer(solo, true)).status, 409);
  assert.equal((await v.answer(solo, true)).data.waiting, true, 'le cabinet doit accepter à nouveau');
  assert.equal(v.now('solo').cabinet_membre, undefined);
});

test('une demande retirée, un cabinet effacé ou un départ ailleurs : plus rien à accepter', async () => {
  const w = world({ Cabinet: [...ORIGIN.Cabinet, { id: 'new', nom: 'Neuf' }] });
  await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'puppet');
  await w.set(owner, 'oak', 'anne', 'ben', 'desk');
  assert.deepEqual(w.tables.CabinetEntry, []);
  await w.set(owner, 'new', 'solo');
  await w.as(owner, { action: 'delete_cabinet', cabinet_id: 'new' });
  assert.deepEqual(w.tables.CabinetEntry, []);
  await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'puppet');
  Object.assign(w.now('puppet'), ELM);
  assert.equal((await w.answer(anne, true)).status, 409);
  assert.equal(w.now('puppet').cabinet_id, 'elm');
});

test('le choix du patient n’est plus modifiable en direct par un administrateur', async () => {
  const w = world({ User: [...ORIGIN.User, boss] });
  for (const values of [{ partage_medecin_id: 'boss' }, { partage_cabinet_id: 'elm' }, { partage_note_par: 'x' }]) await refused(w.database.entity('Patient', boss).update('p', values));
});

test('un identifiant qui n’est pas un texte ne désigne aucune demande', async () => {
  const w = world();
  await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'puppet');
  for (const entry_id of [{ $ne: null }, ['x'], null, 1, '../x']) assert.equal((await w.as(anne, { action: 'answer_entry', entry_id, accept: true })).status, 404);
  await agreeToAll(w);
  assert.equal(w.now('puppet').cabinet_membre, 'oui');
});

test('changer le rôle d’un médecin seul ne dispense pas de son accord', async () => {
  const w = world({ Patient: [by(solo, 'p-solo'), by(anne, 'p', { cabinet_id: 'oak' })] });
  await w.as(owner, { action: 'set_role', user_id: 'solo', role: 'user' });
  assert.equal((await w.set(owner, 'oak', 'anne', 'ben', 'desk', 'solo')).data.waiting, 1);
  assert.deepEqual(w.tables.CabinetEntry[0].attend, ['cabinet', 'personne']);
  assert.deepEqual(await w.seen('anne'), ['p']);
});

test('une demande faite quand le cabinet était vide redemande l’accord des médecins arrivés depuis', async () => {
  const w = world({ Cabinet: [...ORIGIN.Cabinet, { id: 'fir', nom: 'Sapin' }], Patient: [by(solo, 'p-solo'), by(fresh, 'p-fresh')] });
  await w.set(owner, 'fir', 'solo', 'fresh');
  const [first, second] = w.tables.CabinetEntry.map(({ id, user_id }) => ({ id, who: { id: user_id } }));
  const accept = (who, { id }) => w.as(who, { action: 'answer_entry', entry_id: id, accept: true });
  assert.deepEqual((await accept(first.who, first)).data, { accepted: true, waiting: false });
  assert.deepEqual((await accept(second.who, second)).data, { accepted: true, waiting: true });
  assert.equal(w.now(second.who.id).cabinet_membre, undefined);
  assert.ok(w.tables.Notification.some((n) => n.recipient_email === w.now(first.who.id).email && n.title === 'Une personne attend votre accord'));
  assert.deepEqual((await accept(first.who, second)).data, { accepted: true, waiting: false });
  assert.equal(w.now(second.who.id).cabinet_membre, 'oui');
});
