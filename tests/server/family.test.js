import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sharePracticeRecords } from '../../src/lib/practice.js';
import { agreeToAll, call, refused, setUp } from '../support/server.js';

const person = (id, role, fields = {}) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const IN_OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const admin = person('admin', 'admin');
const anne = person('anne', 'editor', IN_OAK);
const ben = person('ben', 'editor', IN_OAK);
const desk = person('desk', 'user', IN_OAK);
const eva = person('eva', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const solo = person('solo', 'editor');
const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', ...fields });
const names = { name: [{ family: 'Test', given: ['Patient'] }], birthDate: '1980-01-01' };

/** Une mère et son enfant, suivis par anne au cabinet, et de quoi agir au nom de chacun. */
function practice(data = {}) {
  const s = setUp({
    User: [admin, anne, ben, desk, eva, solo], Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }],
    Patient: [by(anne, 'child', { ...names, cabinet_id: 'oak' }), by(anne, 'mother', { ...names, cabinet_id: 'oak' })], ...data,
  }, admin);
  const now = ({ id }) => s.tables.User.find((u) => u.id === id);
  const as = async (who, body) => { s.signIn(who); return call('cabinet', body); };
  const links = (who) => s.database.entity('FamilyLink', now(who));
  return {
    ...s, links,
    patients: (who) => s.database.entity('Patient', now(who)),
    see: async (who) => (await links(who).list()).map((l) => l.id),
    share: async (who, patient_id, shared) => { const { status, data: answer } = await as(who, { action: 'share_patient', patient_id, shared }); assert.equal(status, 200, JSON.stringify(answer)); },
    async compose(people) {
      const { status } = await as(admin, { action: 'set_members', cabinet_id: 'oak', user_ids: people.map((u) => u.id), patients_informed: true });
      assert.equal(status, 200);
      await agreeToAll(s);
      for (let next = 0; next !== null;) next = (await as(admin, { action: 'attach', cabinet_id: 'oak', next })).data.next;
    },
    /** Ce que fait l'application : le cabinet du lien est choisi d'après les deux dossiers. */
    add: (who, values = {}) => sharePracticeRecords({
      auth: { me: async () => structuredClone(now(who)) },
      entities: { FamilyLink: links(who), Patient: s.database.entity('Patient', now(who)) },
    }).entities.FamilyLink.create({ patient_id: 'child', related_patient_id: 'mother', relation: 'PARENT', ...values }),
  };
}

test('un lien se lit comme la fiche, et se change par un médecin seulement', async () => {
  const s = practice();
  const { id } = await s.add(anne);
  for (const who of [anne, ben, desk]) assert.deepEqual(await s.see(who), [id], who.id);
  for (const who of [admin, eva, solo]) assert.deepEqual(await s.see(who), [], who.id);
  for (const who of [desk, eva, solo]) {
    await refused(s.links(who).update(id, { relation: 'AUTRE' }));
    await refused(s.links(who).delete(id));
  }
  await refused(s.add(desk));
  await refused(s.links(eva).create({ patient_id: 'child', relation: 'PARENT', cabinet_id: 'oak' }));
  await refused(s.links(ben).update(id, { related_patient_id: 'autre' }));
  await s.links(ben).delete(id);
  assert.deepEqual(await s.see(anne), []);
});

test('un médecin seul note la famille de ses patients', async () => {
  const s = practice({ Patient: [by(solo, 'child', { ...names, cabinet_id: 'solo' }), by(solo, 'mother', names)] });
  const { id } = await s.add(solo);
  const other = await s.add(solo, { related_patient_id: undefined, related_name: 'Rose', related_phone: '081 00 00 10' });
  assert.deepEqual((await s.see(solo)).sort(), [id, other.id].sort());
  assert.deepEqual([await s.see(anne), await s.see(desk)], [[], []]);
  await s.links(solo).delete(id);
});

test('si la mère refuse le partage, les collègues ne voient plus le lien, même celui qui l’a noté', async () => {
  const s = practice();
  const { id } = await s.add(ben);
  await s.share(ben, 'mother', false);
  assert.deepEqual([await s.see(ben), await s.see(desk)], [[], []]);
  assert.deepEqual(await s.see(anne), [id], 'le médecin qui garde le dossier le voit encore');
  await s.share(anne, 'mother', true);
  assert.deepEqual([await s.see(ben), await s.see(desk)], [[id], [id]]);
});

test('le lien se rouvre seulement quand les deux patients acceptent le partage', async () => {
  const s = practice();
  const { id } = await s.add(anne);
  await s.share(anne, 'mother', false);
  await s.share(anne, 'child', false);
  await s.share(anne, 'child', true);
  assert.deepEqual([await s.see(ben), await s.see(anne)], [[], [id]], 'la mère refuse toujours');
  await s.share(anne, 'mother', true);
  assert.deepEqual(await s.see(ben), [id]);
});

test('un lien ajouté après le refus reste chez le médecin du dossier', async () => {
  const s = practice({ Patient: [by(anne, 'child', { ...names, cabinet_id: 'oak' }), by(anne, 'mother', { ...names, cabinet_id: '', partage_medecin_id: 'anne' })] });
  const { id, cabinet_id } = await s.add(anne);
  assert.equal(cabinet_id, 'anne');
  assert.deepEqual([await s.see(anne), await s.see(ben), await s.see(desk)], [[id], [], []]);
  await refused(s.add(ben), 403);
});

test('deux dossiers gardés par deux médecins : personne ne les relie', async () => {
  const s = practice({ Patient: [by(anne, 'child', { ...names, cabinet_id: '' }), by(ben, 'mother', { ...names, cabinet_id: '' })] });
  for (const who of [anne, ben]) await refused(s.add(who));
});

test('entrée au cabinet, puis départ : les liens suivent les dossiers', async () => {
  const s = practice({
    User: [admin, person('anne', 'editor'), person('ben', 'editor'), person('desk', 'user')],
    Patient: ['child', 'mother', 'closed'].map((id) => by(anne, id, { ...names, cabinet_id: id === 'closed' ? '' : 'anne' })),
  });
  const { id } = await s.add(anne);
  const hidden = await s.add(anne, { related_patient_id: 'closed', relation: 'GRAND_PARENT' });
  assert.deepEqual(await s.see(ben), []);
  await s.compose([anne, ben, desk]);
  assert.deepEqual([await s.see(ben), await s.see(desk)], [[id], [id]]);
  assert.deepEqual((await s.see(anne)).sort(), [id, hidden.id].sort());
  await s.compose([ben, desk]);
  assert.deepEqual([await s.see(ben), await s.see(anne)], [[id], [hidden.id]]);
});

test('sauvegarde restaurée : le lien retrouve son cabinet', async () => {
  const s = practice({ User: [{ ...admin, ...IN_OAK }, anne, ben, desk, eva, solo] });
  const { id, cabinet_id } = await s.add(admin, { cabinet_id: 'oak' });
  assert.equal(cabinet_id, 'oak');
  assert.deepEqual(await s.see(ben), [id]);
  await refused(s.add(admin, { cabinet_id: 'elm' }));
});

test('qui peut corriger la fiche d’un patient', async () => {
  const address = [{ line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }];
  const boss = person('boss', 'admin', IN_OAK);
  const s = practice({ User: [admin, boss, anne, ben, desk, eva, solo], Patient: [
    by(anne, 'shared', { ...names, cabinet_id: 'oak' }), by(anne, 'private', { ...names, cabinet_id: '', partage_medecin_id: 'anne' }),
    by(solo, 'own', { ...names, cabinet_id: 'solo' }), by(solo, 'old', names), by(anne, 'oldInPractice', names),
  ] });
  for (const [who, id] of [[anne, 'shared'], [ben, 'shared'], [boss, 'shared'], [anne, 'private'], [solo, 'own'], [solo, 'old']]) {
    assert.deepEqual((await s.patients(who).update(id, { address })).address, address, `${who.id} ${id}`);
  }
  for (const [who, id] of [[desk, 'shared'], [ben, 'private'], [boss, 'private'], [boss, 'own'], [admin, 'shared'], [admin, 'old'], [eva, 'shared'], [solo, 'shared'], [anne, 'own']]) await refused(s.patients(who).update(id, { address }));
  // Dossier d'avant les cabinets, pas encore rattaché : son médecin le lit, puis le corrige une fois le partage terminé.
  await refused(s.patients(anne).update('oldInPractice', { address }));
  await s.compose([anne, ben, desk]);
  await s.patients(anne).update('oldInPractice', { address });
});
