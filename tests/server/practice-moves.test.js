import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sharePracticeRecords } from '../../src/lib/practice.js';
import { agreeToAll, call, setUp } from '../support/server.js';

// Départs, refus, retours et sauvegardes restaurées : personne ne garde un accès de trop, personne n'en perd un.

const person = (id, role, fields = {}) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const ELM = { cabinet_id: 'elm', cabinet_membre: 'oui' };
const admin = person('admin', 'admin');
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const carl = person('carl', 'editor', OAK);
const desk = person('desk', 'user', OAK);
const eva = person('eva', 'editor', ELM);
const lone = (p) => person(p.id, p.role);
const by = (a, id, f) => ({ id, created_by: a.email, created_by_id: a.id, created_date: '2026-01-01T00:00:00.000Z', ...f });
const NISS = '85073003328';
const names = { name: [{ family: 'Test', given: ['Patient'] }], birthDate: '1980-01-01', gender: 'female' };
const withNiss = { ...names, identifier: [{ system: 'x/ssin', value: NISS }] };
const latex = { patient_id: 'p', allergen: 'Latex', allergen_type: 'OTHER', severity: 'SEVERE' };
const oak = (a, id, f) => by(a, id, { patient_id: 'p', cabinet_id: 'oak', ...f });

function world(data = {}) {
  const s = setUp({
    User: [admin, anne, ben, carl, desk, eva], Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }],
    Patient: [by(anne, 'p', { ...withNiss, cabinet_id: 'oak' })], ...data,
  }, admin);
  const now = ({ id }) => s.tables.User.find((u) => u.id === id);
  const as = (who, action) => { s.signIn(who); return call('cabinet', action); };
  const w = {
    ...s, now, as,
    see: async (who, name) => (await s.database.entity(name, now(who)).list('-created_date', 500)).map((r) => r.id).sort(),
    write: (who, name) => s.database.entity(name, now(who)),
    share: (who, shared) => as(who, { action: 'share_patient', patient_id: 'p', shared }),
    async members(cabinet_id, people) {
      const r = await as(admin, { action: 'set_members', cabinet_id, user_ids: people.map((u) => u.id), patients_informed: true });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      await agreeToAll(s);
    },
    async attach(cabinet_id) { for (let next = 0; next !== null;) { const r = await as(admin, { action: 'attach', cabinet_id, next }); assert.equal(r.status, 200); next = r.data.next; } },
    async compose(cabinet_id, people) { await w.members(cabinet_id, people); if (people.length) await w.attach(cabinet_id); },
    app: (who) => sharePracticeRecords({
      auth: { me: async () => structuredClone(now(who)) },
      entities: Object.fromEntries(['Patient', 'Allergy', 'LabResult', 'RendezVous', 'ChatMessage'].map((n) => [n, s.database.entity(n, now(who))])),
      functions: { invoke: async (n, body) => { s.signIn(who); return call(n, body); } },
    }),
  };
  return w;
}
const ok = (r) => assert.equal(r.status, 200, JSON.stringify(r.data));
const isRefused = async (p) => { try { await p; return false; } catch (e) { return e.status === 403; } };

test('dossier restauré jadis par l’administrateur : reste à eva (médecin seul) quand l’admin compose SON cabinet', async () => {
  const w = world({ User: [admin, lone(ben), lone(eva)], Patient: [by(admin, 'p', { ...names, cabinet_id: 'eva' })], Allergy: [by(admin, 'a', { ...latex, cabinet_id: 'eva' })] });
  assert.deepEqual([await w.see(eva, 'Patient'), await w.see(eva, 'Allergy')], [['p'], ['a']], 'départ');
  await w.compose('oak', [admin, ben]);
  assert.deepEqual({ evaP: await w.see(eva, 'Patient'), evaA: await w.see(eva, 'Allergy'), benP: await w.see(ben, 'Patient'), benA: await w.see(ben, 'Allergy') },
    { evaP: ['p'], evaA: ['a'], benP: [], benA: [] });
});

test('une sauvegarde ne se restaure pas dans le cabinet d’un autre', async () => {
  const w = world();
  for (const home of ['oak', 'eva']) assert.equal(await isRefused(w.app(admin).entities.Patient.create({ ...names, cabinet_id: home })), true, home);
});

test('allergie encodée jadis par l’admin (dossier_medecin eva, sans cabinet_id) : eva seule la voit encore', async () => {
  const w = world({ User: [admin, lone(ben), lone(eva)], Patient: [by(eva, 'p', names)], Allergy: [by(admin, 'a', { ...latex, dossier_medecin: eva.email })] });
  assert.deepEqual(await w.see(eva, 'Allergy'), ['a'], 'départ');
  await w.compose('oak', [admin, ben]);
  assert.deepEqual([await w.see(eva, 'Patient'), await w.see(eva, 'Allergy')], [['p'], ['a']]);
});

test('consultation : après son départ, l’auteur ne modifie plus', async () => {
  const w = world({ Consultation: [oak(anne, 'c', { statut: 'Completee', medecin_email: anne.email })] });
  await w.compose('oak', [ben, carl]);
  assert.equal(await isRefused(w.write(anne, 'Consultation').update('c', { diagnostic: 'réécrit' })), true);
});

test('consultation : un brouillon resté ouvert au départ peut encore être terminé par son auteur', async () => {
  const w = world({ Consultation: [oak(anne, 'c', { statut: 'Brouillon', medecin_email: anne.email })] });
  await w.compose('oak', [ben, carl]);
  assert.deepEqual(await w.see(ben, 'Consultation'), []);
  await w.write(anne, 'Consultation').update('c', { diagnostic: 'fini', statut: 'Completee' });
  assert.deepEqual(await w.see(ben, 'Consultation'), ['c']);
  assert.equal(await isRefused(w.write(anne, 'Consultation').update('c', { diagnostic: 'réécrit' })), true);
});

test('chat : après son départ, l’auteur ne modifie ni n’efface', async () => {
  const w = world({ ChatMessage: [by(anne, 'm', { cabinet_id: 'oak', channel: 'labo', sender_email: anne.email, sender_name: 'A', content: 'x' })] });
  await w.compose('oak', [ben]);
  assert.deepEqual([await isRefused(w.write(anne, 'ChatMessage').update('m', { content: 'y' })), await isRefused(w.write(anne, 'ChatMessage').delete('m'))], [true, true]);
});

test('refus : le gardien, s’il est administrateur, lit encore les consultations du collègue', async () => {
  const boss = person('admin', 'admin', OAK);
  const w = world({ User: [boss, ben], Patient: [by(boss, 'p', { ...names, cabinet_id: 'oak' })], Consultation: [oak(ben, 'c', { statut: 'Completee' })] });
  assert.deepEqual(await w.see(admin, 'Consultation'), ['c'], 'départ');
  ok(await w.share(ben, false));
  assert.equal(w.tables.Patient[0].partage_medecin_id, 'admin');
  assert.deepEqual(await w.see(admin, 'Consultation'), ['c']);
});

test('refus noté par l’administrateur hors cabinet, créateur parti : un médecin du cabinet garde le dossier', async () => {
  const w = world({ Patient: [by(eva, 'p', { ...names, cabinet_id: 'oak' })], Allergy: [oak(anne, 'a', latex)], Consultation: [oak(anne, 'c', { statut: 'Completee' })] });
  const r = await w.share(admin, false);
  const seen = { status: r.status, anne: await w.see(anne, 'Patient'), ben: await w.see(ben, 'Patient'), keeper: w.tables.Patient[0].partage_medecin_id, consultAdmin: await w.see(admin, 'Consultation') };
  assert.ok(r.status !== 200 || seen.anne.length + seen.ben.length > 0, JSON.stringify(seen));
});

test('refus : le créateur parti ne modifie pas la fiche gardée par un autre', async () => {
  const w = world({ Patient: [by(eva, 'p', { ...names, cabinet_id: 'oak', allergies: 'Pénicilline' })] });
  assert.equal(await isRefused(w.write(eva, 'Patient').update('p', { allergies: '' })), true, 'avant le refus');
  ok(await w.share(ben, false));
  assert.equal(await isRefused(w.write(eva, 'Patient').update('p', { allergies: '' })), true, 'après le refus');
});

test('second dossier : refus reconnu même si le créateur est parti', async () => {
  const w = world({ Patient: [by(eva, 'p', { ...withNiss, cabinet_id: 'oak' })] });
  ok(await w.share(ben, false));
  const made = await w.app(anne).entities.Patient.create(withNiss);
  assert.deepEqual([made.cabinet_id, (await w.see(carl, 'Patient')).includes(made.id)], ['', false]);
});

test('second dossier : refus reconnu sur un dossier restauré par l’administrateur', async () => {
  const w = world({ Patient: [by(admin, 'p', { ...withNiss, cabinet_id: '', partage_medecin_id: 'ben' })] });
  const made = await w.app(anne).entities.Patient.create(withNiss);
  assert.equal(made.cabinet_id, '');
});

test('refus, départ de ben, nouvel accord : carl revoit l’allergie écrite par ben au cabinet', async () => {
  const w = world({ Allergy: [oak(ben, 'a', latex)] });
  assert.deepEqual(await w.see(carl, 'Allergy'), ['a'], 'départ');
  ok(await w.share(anne, false));
  await w.compose('oak', [anne, carl]);
  await w.compose('elm', [eva, ben]);
  ok(await w.share(anne, true));
  assert.deepEqual([await w.see(carl, 'Patient'), await w.see(carl, 'Allergy')], [['p'], ['a']]);
});

for (const next of ['seule', 'elm']) test(`notes écrites par anne APRES son départ (${next}) : un refus au cabinet ne les ouvre pas`, async () => {
  const w = world();
  await w.compose('oak', [ben, carl]);
  if (next === 'elm') await w.compose('elm', [eva, anne]);
  const lab = await w.app(anne).entities.LabResult.create({ patient_id: 'p', laboratory_name: 'L', sample_date: '2026-12-20', status: 'complete' });
  assert.deepEqual(await w.see(ben, 'LabResult'), [], 'départ');
  ok(await w.share(ben, false));
  const afterRefusal = await w.see(ben, 'LabResult');
  ok(await w.share(ben, true));
  assert.deepEqual({ cabinet: lab.cabinet_id, benApresRefus: afterRefusal, carlApresAccord: await w.see(carl, 'LabResult') }, { cabinet: lab.cabinet_id, benApresRefus: [], carlApresAccord: [] });
});

test('notes d’anne seule sur un patient resté à oak : pas ouvertes à elm sans le patient', async () => {
  const w = world();
  await w.compose('oak', [ben, carl]);
  await w.app(anne).entities.LabResult.create({ patient_id: 'p', laboratory_name: 'L', sample_date: '2026-12-20', status: 'complete' });
  await w.compose('elm', [eva, anne]);
  assert.deepEqual([await w.see(eva, 'Patient'), await w.see(eva, 'LabResult')], [[], []]);
});

test('rattachement coupé puis anne retirée : elle garde les allergies de ses patients', async (t) => {
  t.mock.method(console, 'error', () => {});
  const w = world({ User: [admin, lone(anne), lone(ben)], Patient: [by(anne, 'p', { ...names, cabinet_id: 'anne' })], Allergy: [by(admin, 'a', { ...latex, dossier_medecin: anne.email, cabinet_id: 'anne' })], Vaccination: [by(anne, 'v', { patient_id: 'p', cabinet_id: 'anne' })] });
  assert.deepEqual(await w.see(anne, 'Allergy'), ['a'], 'départ');
  await w.members('oak', [anne, ben]);
  const { entitiesFor } = w.database;
  w.database.entitiesFor = (u, svc) => new Proxy({}, { get: (_, n) => (svc && n === 'Vaccination' ? { ...entitiesFor(u, svc)[n], updateMany: async () => { throw new Error('délai'); } } : entitiesFor(u, svc)[n]) });
  assert.equal((await w.as(admin, { action: 'attach', cabinet_id: 'oak', next: 0 })).status, 500);
  w.database.entitiesFor = entitiesFor;
  await w.compose('oak', [ben]);
  assert.deepEqual([await w.see(anne, 'Patient'), await w.see(anne, 'Allergy')], [['p'], ['a']]);
});

test('rappels : un médecin parti ne reçoit plus le nom des patients du cabinet', async () => {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const w = world({ RendezVous: [oak(desk, 'r', { date: tomorrow, heure_debut: '09:00', statut: 'Planifié', type_consultation: 'Consultation', medecin_assigne: anne.email })] });
  await w.compose('oak', [ben, desk]);
  assert.deepEqual(await w.see(anne, 'RendezVous'), [], 'départ');
  w.signIn(admin);
  ok(await call('notificationScheduler', {}));
  assert.deepEqual((await w.write(anne, 'Notification').list()).map((n) => n.title), ['Votre cabinet a changé']);
});

test('rappels : eva ne lit pas le nom d’un patient d’oak en créant un résultat à son identifiant', async () => {
  const w = world({ Patient: [by(anne, 'p', { ...names, name: [{ family: 'Secret', given: ['Zoé'] }], cabinet_id: 'oak' })] });
  await w.write(eva, 'LabResult').create({ patient_id: 'p', laboratory_name: 'L', sample_date: '2026-12-20', status: 'complete', prescriber_email: eva.email, cabinet_id: 'elm' });
  w.signIn(admin);
  ok(await call('notificationScheduler', {}));
  assert.deepEqual((await w.write(eva, 'Notification').list()).map((n) => n.message), []);
});

test('patient_id modifiable : ben n’emporte pas le résultat d’un collègue en le rattachant à son patient', async () => {
  const w = world({ Patient: [by(anne, 'p', { ...names, cabinet_id: 'oak' }), by(ben, 'z', { ...names, cabinet_id: 'oak' })], LabResult: [oak(anne, 'l')], Allergy: [oak(anne, 'a', latex)] });
  const moved = !(await isRefused(w.write(ben, 'LabResult').update('l', { patient_id: 'z' }))) && !(await isRefused(w.write(ben, 'Allergy').update('a', { patient_id: 'z' })));
  ok(await w.as(ben, { action: 'share_patient', patient_id: 'z', shared: false }));
  await w.compose('oak', [anne, carl]);
  assert.deepEqual({ moved, ben: [await w.see(ben, 'LabResult'), await w.see(ben, 'Allergy')], carl: await w.see(carl, 'Allergy') }, { moved: false, ben: [[], []], carl: ['a'] });
});

test('dossier gardé par anne puis repris seule : il ne part pas avec son créateur ben', async () => {
  const w = world({ Patient: [by(ben, 'p', { ...names, cabinet_id: 'oak' })], Allergy: [oak(anne, 'a', latex)] });
  await w.compose('oak', [anne, carl]);
  ok(await w.share(anne, false));
  await w.compose('oak', [carl]);
  ok(await w.share(anne, true));
  assert.deepEqual([await w.see(anne, 'Patient'), await w.see(anne, 'Allergy')], [['p'], ['a']], 'départ');
  await w.compose('elm', [eva, ben]);
  assert.deepEqual([await w.see(anne, 'Patient'), await w.see(eva, 'Patient'), await w.see(eva, 'Allergy')], [['p'], [], []]);
});

test('refus noté pendant le rattachement : les fiches ne repartent pas au cabinet', async () => {
  const w = world({ User: [admin, lone(anne), lone(ben)], Patient: [by(anne, 'p', { ...names, cabinet_id: 'anne' })], Allergy: [by(anne, 'a', { ...latex, cabinet_id: 'anne' })], ChatMessage: [by(anne, 'c', { cabinet_id: 'anne' })] });
  await w.members('oak', [anne, ben]);
  const { entitiesFor } = w.database;
  let done = false;
  w.database.entitiesFor = (u, svc) => new Proxy({}, { get: (_, n) => {
    const e = entitiesFor(u, svc)[n];
    if (!svc || n !== 'ChatMessage') return e;
    return { ...e, updateMany: async (...args) => { if (!done) { done = true; w.database.entitiesFor = entitiesFor; ok(await w.share(anne, false)); w.signIn(admin); } return e.updateMany(...args); } };
  } });
  ok(await w.as(admin, { action: 'attach', cabinet_id: 'oak', next: 0 }));
  assert.equal(done, true);
  assert.deepEqual([w.tables.Patient[0].cabinet_id, await w.see(ben, 'Patient'), await w.see(ben, 'Allergy')], ['', [], []]);
});

test('le gardien n’a plus de compte : seul l’administrateur de ce cabinet rend le dossier au cabinet', async () => {
  const boss = person('boss', 'admin', OAK);
  const w = world({ User: [admin, boss, anne, ben, eva], Consultation: [oak(anne, 'c', { statut: 'Completee' })] });
  ok(await w.share(anne, false));
  assert.equal((await w.share(boss, true)).status, 403, 'tant que son médecin est là, lui seul décide');
  w.tables.User.splice(w.tables.User.findIndex((u) => u.id === 'anne'), 1);
  for (const who of [admin, ben, eva]) assert.equal((await w.share(who, true)).status, 403, who.id);
  ok(await w.share(boss, true));
  assert.deepEqual(await w.see(ben, 'Patient'), ['p']);
});

test('second dossier privé (sans partage_medecin_id) restauré : revient à son médecin', async () => {
  const w = world({ Patient: [by(anne, 'p', { ...withNiss, cabinet_id: '', partage_medecin_id: 'anne' })] });
  const made = await w.app(ben).entities.Patient.create(withNiss);
  assert.equal(made.cabinet_id, '');
  const saved = Object.fromEntries(Object.entries(w.tables.Patient.find((x) => x.id === made.id)).filter(([k]) => !/^(id|created_|updated_)/.test(k)));
  w.tables.Patient.length = 0;
  assert.equal(await isRefused(w.app(admin).entities.Patient.create(saved)), true, 'pas par quelqu’un d’autre');
  const back = await w.app(ben).entities.Patient.create(saved);
  assert.deepEqual(await w.see(ben, 'Patient'), [back.id]);
});

test('départ puis retour : anne retrouve tout, ben aussi', async () => {
  const w = world({ Allergy: [oak(ben, 'a', latex)] });
  await w.compose('oak', [ben, carl]);
  await w.compose('oak', [anne, ben, carl]);
  for (const who of [anne, ben, carl]) assert.deepEqual([await w.see(who, 'Patient'), await w.see(who, 'Allergy')], [['p'], ['a']]);
});

test('création directe : rien dans un autre cabinet, ni au nom d’un autre', async () => {
  const w = world({ Patient: [] });
  for (const cabinet_id of ['oak', 'anne', null, undefined]) assert.equal(await isRefused(w.write(eva, 'Patient').create({ ...names, ...(cabinet_id !== undefined && { cabinet_id }) })), true, String(cabinet_id));
  for (const partage_medecin_id of ['anne', undefined]) {
    assert.equal(await isRefused(w.write(eva, 'Patient').create({ ...names, cabinet_id: '', ...(partage_medecin_id && { partage_medecin_id }) })), true, 'dossier placé chez un autre médecin');
  }
});

test('secrétariat hors cabinet : ne voit ni patient ni fiche ni agenda', async () => {
  const out = person('desk', 'user');
  const w = world({ User: [admin, anne, ben, out], Allergy: [oak(anne, 'a', latex), by(anne, 'b', latex)], RendezVous: [oak(anne, 'r', {}), by(anne, 'r2', {})], ChatMessage: [by(anne, 'm', { cabinet_id: 'oak' }), by(anne, 'm2', {})] });
  for (const n of ['Patient', 'Allergy', 'RendezVous', 'ChatMessage']) assert.deepEqual(await w.see(out, n), [], n);
});

test('créateur retrouvé par son identifiant quand son e-mail n’est pas donné', async () => {
  const w = world();
  delete w.tables.Patient[0].created_by;
  ok(await w.share(ben, false));
  assert.equal(w.tables.Patient[0].partage_medecin_id, 'anne');
});

test('rappels : un médecin seul les reçoit, sans le nom d’un patient qu’il ne peut pas ouvrir', async () => {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const visit = { cabinet_id: '', date: tomorrow, heure_debut: '09:00', statut: 'Planifié', type_consultation: 'Consultation', medecin_assigne: anne.email };
  const w = world({
    User: [admin, lone(anne)], Patient: [by(anne, 'p', { ...names, cabinet_id: 'anne' }), by(admin, 'q', { name: [{ family: 'Secret', given: ['Zoé'] }], cabinet_id: 'admin' })],
    RendezVous: [by(admin, 'r1', { ...visit, patient_id: 'p' }), by(admin, 'r2', { ...visit, patient_id: 'q' })],
  });
  w.signIn(admin);
  ok(await call('notificationScheduler', {}));
  const titles = (await w.write(anne, 'Notification').list()).map((n) => n.title).sort();
  assert.equal(titles.length, 2);
  assert.ok(titles.some((title) => title.includes('Patient Test')), titles.join());
  assert.ok(!titles.join().includes('Secret'), titles.join());
});
