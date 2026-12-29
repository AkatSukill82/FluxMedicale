import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OFFICE_ENTITIES, PATIENT_ENTITIES, practiceStamp, sharePracticeRecords, TEAM_ENTITIES } from '../../src/lib/practice.js';
import * as server from '../../base44/shared/practice.ts';
import { agreeToAll, call, refused, setUp, stopClock } from '../support/server.js';

const person = (id, role, fields = {}) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const IN_OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const admin = person('admin', 'admin');
const anne = person('anne', 'editor', IN_OAK);
const ben = person('ben', 'editor', IN_OAK);
const desk = person('desk', 'user', IN_OAK);
const elm = person('elm', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const solo = person('solo', 'editor');
const solo2 = person('solo2', 'editor');
const deskSolo = person('deskSolo', 'user');
const leaver = person('leaver', 'editor', { cabinet_id: '', cabinet_membre: '' });
const PEOPLE = [admin, anne, ben, desk, elm, solo, solo2, deskSolo, leaver];

const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', ...fields });
const names = { name: [{ family: 'Test', given: ['Patient'] }], birthDate: '1980-01-01', gender: 'female' };
const seesAs = (database, who, name) => database.entity(name, who).list('-created_date', 500);
const ids = async (database, who, name) => (await seesAs(database, who, name)).map((r) => r.id).sort();

const patients = [
  by(anne, 'shared', { ...names, cabinet_id: 'oak', allergies: 'Pénicilline', notes_importantes: 'secret' }),
  by(anne, 'refused', { ...names, cabinet_id: '' }),
  by(solo, 'alone', { ...names, cabinet_id: 'solo' }),
  by(solo, 'old', { ...names }),
  by(elm, 'elsewhere', { ...names, cabinet_id: 'elm' }),
];

test('les listes de fiches partagées sont les mêmes partout', () => {
  assert.deepEqual(PATIENT_ENTITIES, server.PATIENT_ENTITIES);
  assert.deepEqual(TEAM_ENTITIES, server.TEAM_ENTITIES);
  assert.deepEqual(OFFICE_ENTITIES, server.OFFICE_ENTITIES);
  const { database } = setUp();
  const withField = Object.values(database.schemas).filter((s) => s.properties.cabinet_id?.rls && !['User', 'Patient', 'AuditLog', 'DataAccessLog', 'BarometerReport'].includes(s.name)).map((s) => s.name);
  assert.deepEqual(withField.sort(), [...PATIENT_ENTITIES, ...TEAM_ENTITIES, ...OFFICE_ENTITIES].sort());
  PATIENT_ENTITIES.forEach((name) => assert.ok(database.schemas[name].properties.patient_id, `${name}.patient_id`));
});

test('qui voit quel patient', async () => {
  const { database } = setUp({ User: PEOPLE, Patient: patients });
  assert.deepEqual(await ids(database, anne, 'Patient'), ['refused', 'shared']);
  assert.deepEqual(await ids(database, ben, 'Patient'), ['shared'], 'un collègue voit le dossier partagé, pas celui qui a refusé');
  assert.deepEqual(await ids(database, desk, 'Patient'), ['shared']);
  assert.deepEqual(await ids(database, elm, 'Patient'), ['elsewhere'], 'rien ne passe d’un cabinet à l’autre');
  assert.deepEqual(await ids(database, solo, 'Patient'), ['alone', 'old']);
  for (const outsider of [solo2, deskSolo, leaver]) assert.deepEqual(await ids(database, outsider, 'Patient'), [], outsider.id);
});

test('le secrétariat ne reçoit aucun champ médical', async () => {
  const { database } = setUp({ User: PEOPLE, Patient: patients });
  const [patient] = await seesAs(database, desk, 'Patient');
  assert.equal(patient.allergies, undefined);
  assert.equal(patient.notes_importantes, undefined);
  assert.deepEqual(patient.name, names.name);
  assert.equal((await seesAs(database, ben, 'Patient'))[0].allergies, 'Pénicilline');
});

test('fiches médicales : collègues oui, secrétariat, autre cabinet et médecin seul non', async () => {
  // Un lien de parenté se lit comme la fiche d'identité : voir family.test.js.
  for (const name of PATIENT_ENTITIES.filter((entity) => entity !== 'FamilyLink')) {
    const { database } = setUp({
      User: PEOPLE,
      [name]: [
        by(anne, 'shared', { patient_id: 'shared', cabinet_id: 'oak', statut: 'Completee' }),
        by(anne, 'refused', { patient_id: 'refused', cabinet_id: '' }),
        by(anne, 'old', { patient_id: 'shared' }),
      ],
    });
    assert.ok((await ids(database, ben, name)).includes('shared'), `${name} : un collègue doit la lire`);
    assert.deepEqual((await ids(database, ben, name)).filter((id) => id !== 'shared'), [], name);
    for (const outsider of [desk, elm, solo, leaver, deskSolo]) assert.deepEqual(await ids(database, outsider, name), [], `${name} lue par ${outsider.id}`);
  }
});

test('un brouillon de consultation reste à son auteur', async () => {
  const { database } = setUp({ User: PEOPLE, Consultation: [by(anne, 'draft', { patient_id: 'shared', cabinet_id: 'oak', statut: 'Brouillon' })] });
  assert.deepEqual(await ids(database, anne, 'Consultation'), ['draft']);
  assert.deepEqual(await ids(database, ben, 'Consultation'), []);
});

test('un collègue ne réécrit pas ce qu’un autre a signé', async () => {
  const consultation = by(anne, 'c', { patient_id: 'shared', cabinet_id: 'oak', statut: 'Completee' });
  const { database } = setUp({ User: PEOPLE, Consultation: [consultation], MedicalReport: [by(anne, 'r', { patient_id: 'shared', cabinet_id: 'oak' })] });
  await refused(database.entity('Consultation', ben).update('c', { motif: 'modifié' }));
  await refused(database.entity('MedicalReport', ben).update('r', { title: 'modifié' }));
  await database.entity('Consultation', anne).update('c', { motif: 'corrigé' });
});

test('personne ne s’ajoute à un cabinet ni n’y déplace une fiche', async () => {
  const { database } = setUp({ User: PEOPLE, Patient: patients });
  await refused(database.entity('Patient', solo).update('alone', { cabinet_id: 'oak' }));
  await refused(database.entity('Patient', solo).create({ ...names, cabinet_id: 'oak' }));
  await refused(database.entity('User', solo).update('solo', { cabinet_id: 'oak', cabinet_membre: 'oui' }));
});

test('chaque médecin peut créer, seul ou à plusieurs', async () => {
  const { database } = setUp({ User: PEOPLE, Patient: patients });
  for (const doctor of [anne, solo, leaver, elm]) {
    const patient = await database.entity('Patient', doctor).create({ ...names, ...practiceStamp(doctor) });
    await database.entity('Allergy', doctor).create({ patient_id: patient.id, allergen: 'Latex', allergen_type: 'OTHER', severity: 'MILD', ...practiceStamp(doctor, patient) });
  }
  const hidden = await database.entity('Allergy', anne).create({ patient_id: 'refused', allergen: 'Latex', allergen_type: 'OTHER', severity: 'MILD', ...practiceStamp(anne, patients[1]) });
  assert.equal(hidden.cabinet_id, anne.id, 'le refus du patient suit chaque nouvelle fiche');
  assert.ok(!(await ids(database, ben, 'Allergy')).includes(hidden.id));
});

test('l’administrateur compose le cabinet, puis partage les anciennes fiches', async () => {
  const oldPatients = [by(solo, 'p1', names), by(solo2, 'p2', { ...names, cabinet_id: 'solo2' }), by(solo, 'no', { ...names, cabinet_id: '' })];
  const { tables, database, signIn } = setUp({
    User: PEOPLE, Patient: oldPatients, Cabinet: [{ id: 'fir', nom: 'Sapin' }],
    Allergy: [by(solo, 'a1', { patient_id: 'p1' }), by(solo, 'a2', { patient_id: 'no' }), by(elm, 'a3', { patient_id: 'x', cabinet_id: 'elm' })],
  }, solo);
  assert.equal((await call('cabinet', { action: 'set_members', cabinet_id: 'fir', user_ids: ['solo'] })).status, 403);

  signIn(admin);
  const chosen = { action: 'set_members', cabinet_id: 'fir', user_ids: ['solo', 'solo2'], patients_informed: true };
  assert.equal((await call('cabinet', { ...chosen, patients_informed: false })).status, 400, 'les patients doivent être informés');
  assert.equal((await call('cabinet', { ...chosen, user_ids: ['solo', 'elm'] })).status, 400, 'déjà dans un autre cabinet');
  // Chacun a déjà des patients : ils ne sont partagés qu'avec son accord.
  assert.deepEqual((await call('cabinet', chosen)).data, { members: 0, added: 0, removed: 0, waiting: 2 });
  assert.deepEqual(tables.Patient.map((p) => p.cabinet_id), [undefined, 'solo2', '']);
  await agreeToAll({ tables, signIn });
  signIn(admin);
  assert.deepEqual((await call('cabinet', chosen)).data, { members: 2, added: 0, removed: 0, waiting: 0 });

  let next;
  let rounds = 0;
  do {
    const { status, data } = await call('cabinet', { action: 'attach', cabinet_id: 'fir', ...(next != null && { next }) });
    assert.equal(status, 200, JSON.stringify(data));
    next = data.next;
    assert.ok((rounds += 1) < 50, 'le partage doit se terminer');
  } while (next != null);
  assert.deepEqual(tables.Patient.map((p) => [p.id, p.cabinet_id]), [['p1', 'fir'], ['p2', 'fir'], ['no', '']]);
  assert.deepEqual(tables.Allergy.map((a) => [a.id, a.cabinet_id]), [['a1', 'fir'], ['a2', 'solo'], ['a3', 'elm']]);
  const current = tables.User.find((u) => u.id === 'solo2');
  assert.deepEqual(await ids(database, current, 'Allergy'), ['a1']);

  assert.deepEqual((await call('cabinet', { ...chosen, user_ids: ['solo'] })).data.removed, 1);
  assert.deepEqual(await ids(database, tables.User.find((u) => u.id === 'solo2'), 'Allergy'), [], 'qui part ne voit plus rien des autres');
});

test('le patient qui refuse le partage disparaît chez les collègues, avec toutes ses fiches', async () => {
  const { database, signIn } = setUp({
    User: PEOPLE, Patient: patients,
    Allergy: [by(anne, 'a1', { patient_id: 'shared', cabinet_id: 'oak' }), by(ben, 'a2', { patient_id: 'shared', cabinet_id: 'oak' })],
  }, ben);
  // Le patient peut le dire à n'importe quel médecin du cabinet : le dossier reste à celui qui l'a créé.
  assert.equal((await call('cabinet', { action: 'share_patient', patient_id: 'shared', shared: false })).status, 200);
  assert.deepEqual(await ids(database, ben, 'Patient'), []);
  assert.deepEqual(await ids(database, ben, 'Allergy'), ['a2'], 'chacun garde ce qu’il a écrit');
  assert.equal((await call('cabinet', { action: 'share_patient', patient_id: 'shared', shared: true })).status, 403, 'un collègue ne le rouvre pas');
  signIn(anne);
  assert.deepEqual(await ids(database, anne, 'Allergy'), ['a1', 'a2'], 'son médecin garde tout le dossier');
  assert.equal((await call('cabinet', { action: 'share_patient', patient_id: 'shared', shared: true })).status, 200);
  assert.deepEqual(await ids(database, ben, 'Patient'), ['shared']);
  assert.deepEqual(await ids(database, ben, 'Allergy'), ['a1', 'a2']);
});

/* Départs, refus et cabinets voisins : chaque essai rejoue une fuite trouvée à la relecture. */

const IN_ELM = { cabinet_id: 'elm', cabinet_membre: 'oui' };
const eva = person('eva', 'editor', IN_ELM);
const NISS = '85073003328';
const withNiss = { ...names, identifier: [{ system: 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin', value: NISS }] };
const inOak = (author, id, fields) => by(author, id, { patient_id: 'p', cabinet_id: 'oak', ...fields });
const latex = { patient_id: 'p', allergen: 'Latex', allergen_type: 'OTHER', severity: 'MILD' };

/** Deux cabinets voisins, un patient suivi par anne au premier. */
function twoPractices(data = {}) {
  const s = setUp({
    User: [admin, anne, ben, desk, eva], Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }],
    Patient: [by(anne, 'p', { ...withNiss, cabinet_id: 'oak' })], ...data,
  }, admin);
  const now = ({ id }) => s.tables.User.find((u) => u.id === id);
  const as = (who, action) => { s.signIn(who); return call('cabinet', action); };
  return {
    ...s, now, as,
    see: (who, name) => ids(s.database, now(who), name),
    write: (who, name) => s.database.entity(name, now(who)),
    share: (who, shared) => as(who, { action: 'share_patient', patient_id: 'p', shared }),
    async compose(cabinet_id, people) {
      const { status, data: answer } = await as(admin, { action: 'set_members', cabinet_id, user_ids: people.map((u) => u.id), patients_informed: true });
      assert.equal(status, 200, JSON.stringify(answer));
      await agreeToAll(s);
      for (let next = 0; next !== null;) next = (await as(admin, { action: 'attach', cabinet_id, next })).data.next;
    },
    /** L'application d'une personne, avec le cabinet ajouté à chaque création. */
    app: (who) => sharePracticeRecords({
      auth: { me: async () => structuredClone(now(who)) },
      entities: { ...Object.fromEntries(['Patient', 'Allergy', 'RendezVous', 'ChatMessage'].map((name) => [name, s.database.entity(name, now(who))])) },
      functions: { invoke: async (name, body) => { s.signIn(who); return call(name, body); } },
    }),
  };
}

test('un médecin qui change de cabinet n’emporte pas les notes de ses collègues', async () => {
  const s = twoPractices({
    Consultation: [inOak(ben, 'c', { statut: 'Completee', medecin_email: ben.email })], LabResult: [inOak(ben, 'l'), inOak(anne, 'mine')],
  });
  await s.compose('oak', [ben, desk]);
  await s.compose('elm', [eva, anne]);
  assert.equal((await s.share(anne, true)).status, 403);
  assert.equal((await s.share(anne, false)).status, 403, 'ni ne retire le dossier à ceux qui le suivent');
  assert.deepEqual(await s.see(anne, 'LabResult'), ['mine']);
  assert.deepEqual([await s.see(anne, 'Consultation'), await s.see(eva, 'Consultation'), await s.see(eva, 'Patient')], [[], [], []]);
  assert.deepEqual([await s.see(ben, 'Patient'), await s.see(ben, 'LabResult')], [['p'], ['l', 'mine']]);
});

test('après son départ, un médecin ne lit pas les nouvelles fiches et ne change plus rien', async () => {
  const s = twoPractices({ LabResult: [inOak(anne, 'l', { prescriber_email: anne.email })] });
  await s.compose('oak', [ben, desk]);
  s.signIn(ben);
  const { status } = await call('recipE', { action: 'create_prescription', patient_id: 'p', patient_niss: NISS, medications: [{ product_name: 'Sertraline 50', posology: '1x/j' }] });
  assert.equal(status, 200);
  assert.equal(s.tables.Prescription[0].dossier_medecin, anne.email, 'la fiche désigne bien le médecin parti');
  assert.deepEqual(await s.see(anne, 'Prescription'), []);
  assert.deepEqual(await s.see(anne, 'LabResult'), ['l'], 'relit ce qu’il a écrit');
  await refused(s.write(anne, 'LabResult').update('l', { notes: 'x' }));
  await refused(s.write(anne, 'Patient').update('p', { notes_importantes: 'x' }));
});

test('une personne du secrétariat qui part perd l’agenda, même ce qu’elle a encodé', async () => {
  const s = twoPractices({ RendezVous: [inOak(desk, 'r', { date: '2026-12-30', motif: 'suivi', medecin_assigne: anne.email })] });
  await s.compose('oak', [anne, ben]);
  assert.deepEqual(await s.see(desk, 'RendezVous'), []);
  await refused(s.write(desk, 'RendezVous').delete('r'));
  assert.deepEqual(await s.see(anne, 'RendezVous'), ['r']);
});

test('se désigner sur une fiche ne donne aucun accès après un refus ou un départ', async () => {
  const s = twoPractices({
    LabResult: [inOak(anne, 'l')], Prescription: [inOak(anne, 'o', { medecin_email: anne.email })], Allergy: [inOak(anne, 'a')],
    FollowUpTask: [inOak(anne, 't', { title: 'Contrôle', assigned_to: ben.email })], RendezVous: [inOak(anne, 'r', { medecin_assigne: anne.email })],
  });
  await refused(s.write(ben, 'Prescription').update('o', { medecin_email: ben.email }));
  await s.write(ben, 'LabResult').update('l', { prescriber_email: ben.email });
  await s.write(ben, 'Allergy').update('a', { dossier_medecin: ben.email });
  await s.write(desk, 'RendezVous').update('r', { medecin_assigne: desk.email });
  assert.equal((await s.share(anne, false)).status, 200);
  for (const name of ['LabResult', 'Prescription', 'Allergy', 'FollowUpTask']) {
    assert.deepEqual(await s.see(ben, name), [], name);
    assert.equal((await s.see(anne, name)).length, 1, name);
  }
  assert.equal(s.tables.FollowUpTask[0].assigned_to, anne.email, 'la tâche revient au médecin du dossier');
  await s.compose('oak', [anne]);
  assert.deepEqual(await s.see(desk, 'RendezVous'), []);
});

test('un collègue ne réécrit pas une ordonnance', async () => {
  const s = twoPractices({ Prescription: [inOak(anne, 'o', { medecin_email: anne.email, medicaments: [{ nom_produit: 'A' }], tracking_status: 'ACTIVE' })] });
  await refused(s.write(ben, 'Prescription').update('o', { medicaments: [{ nom_produit: 'B' }] }));
  await refused(s.write(anne, 'Prescription').update('o', { medicaments: [{ nom_produit: 'B' }] }));
  await s.write(ben, 'Prescription').update('o', { tracking_status: 'COMPLETED' });
});

test('rattacher un cabinet n’emporte pas les fiches écrites pour un médecin d’ailleurs', async () => {
  const [oldEva, oldBen, oldDesk] = [eva, ben, desk].map((u) => person(u.id, u.role));
  const s = twoPractices({
    User: [admin, oldBen, oldDesk, oldEva], Patient: [by(oldEva, 'p', names)],
    RendezVous: [by(oldDesk, 'r', { patient_id: 'p', medecin_assigne: eva.email }), by(oldDesk, 'r2', { patient_id: 'p', medecin_assigne: ben.email, cabinet_id: '' })],
    Allergy: [by(admin, 'a', { patient_id: 'p', dossier_medecin: eva.email })],
  });
  await s.compose('oak', [admin, ben, desk]);
  assert.deepEqual([await s.see(ben, 'RendezVous'), await s.see(ben, 'Allergy'), await s.see(ben, 'Patient')], [['r2'], [], []]);
  await s.compose('elm', [eva]);
  assert.deepEqual([await s.see(eva, 'RendezVous'), await s.see(eva, 'Allergy'), await s.see(eva, 'Patient')], [['r'], ['a'], ['p']]);
});

test('le chat reste dans le cabinet', async () => {
  const s = twoPractices();
  await s.app(anne).entities.ChatMessage.create({ channel: 'labo', sender_email: anne.email, sender_name: 'Anne', content: 'Bonjour' });
  assert.equal((await s.see(desk, 'ChatMessage')).length, 1);
  assert.deepEqual(await s.see(eva, 'ChatMessage'), []);
  await refused(s.write(eva, 'ChatMessage').create({ channel: 'labo', sender_email: eva.email, sender_name: 'Eva', content: 'x', cabinet_id: 'oak' }));
});

test('un refus noté sur un poste compte aussitôt sur les autres', async (t) => {
  const clock = stopClock(t, '2026-12-24T09:00:00Z');
  const s = twoPractices();
  const [tablet, colleague] = [s.app(anne), s.app(ben)];
  await tablet.entities.Allergy.create(latex);
  await colleague.entities.Allergy.create(latex);
  assert.equal((await s.share(anne, false)).status, 200);
  clock.setTime('2026-12-24T09:00:04Z');
  const made = await tablet.entities.Allergy.create(latex);
  assert.equal(made.cabinet_id, anne.id);
  assert.ok(!(await s.see(ben, 'Allergy')).includes(made.id));
});

test('un retrait interrompu se voit et se termine au second essai', async (t) => {
  t.mock.method(console, 'error', () => {});
  const s = twoPractices({ LabResult: [inOak(anne, 'l')], TreatmentPlan: [inOak(anne, 'plan')] });
  const { entitiesFor } = s.database;
  const broken = (entity) => ({ ...entity, updateMany: async () => { throw new Error('délai dépassé'); } });
  s.database.entitiesFor = (user, isService) => new Proxy({}, { get: (_, name) => (isService && name === 'TreatmentPlan' ? broken : (e) => e)(entitiesFor(user, isService)[name]) });
  assert.equal((await s.share(ben, false)).status, 500);
  assert.equal(s.tables.Patient[0].partage_en_cours, true);
  assert.deepEqual(await s.see(ben, 'Patient'), [], 'le dossier est fermé dès le début');
  s.database.entitiesFor = entitiesFor;
  assert.equal((await s.share(anne, false)).status, 200);
  assert.equal(s.tables.Patient[0].partage_en_cours, false);
  assert.deepEqual([await s.see(ben, 'TreatmentPlan'), await s.see(anne, 'TreatmentPlan')], [[], ['plan']]);
});

test('le choix du patient laisse une trace, avec sa date et son auteur', async () => {
  const s = twoPractices();
  await s.share(ben, false);
  assert.equal(s.tables.Patient[0].partage_note_par, ben.email);
  assert.ok(s.tables.Patient[0].partage_note_le);
  assert.deepEqual(s.tables.DataAccessLog.map((l) => [l.user_email, l.patient_id, l.action]), [[ben.email, 'p', 'UPDATE']]);
  await refused(s.write(anne, 'Patient').update('p', { partage_note_par: 'autre' }));
});

test('un médecin seul peut déjà noter un refus, respecté quand il rejoint un cabinet', async () => {
  const alone = person('anne', 'editor');
  const s = twoPractices({ User: [admin, alone, ben], Patient: [by(alone, 'p', { ...names, cabinet_id: 'anne' })], Allergy: [by(alone, 'a', { patient_id: 'p' })] });
  assert.equal((await s.share(anne, false)).status, 200);
  await s.compose('oak', [anne, ben]);
  assert.deepEqual([await s.see(ben, 'Patient'), await s.see(ben, 'Allergy')], [[], []]);
  assert.deepEqual([await s.see(anne, 'Patient'), await s.see(anne, 'Allergy')], [['p'], ['a']]);
});

test('refus noté quand le dossier a été créé par le secrétariat ou par un médecin parti', async () => {
  for (const creator of [desk, eva]) {
    const s = twoPractices({ Patient: [by(creator, 'p', { ...names, cabinet_id: 'oak' })], Allergy: [inOak(anne, 'a')] });
    assert.equal((await s.share(ben, false)).status, 200);
    assert.deepEqual([await s.see(ben, 'Patient'), await s.see(ben, 'Allergy')], [['p'], ['a']], 'qui note le refus garde le dossier');
    assert.deepEqual(await s.see(anne, 'Patient'), []);
    assert.equal((await s.share(creator, true)).status, 403);
    assert.equal((await s.share(ben, true)).status, 200);
    assert.deepEqual(await s.see(anne, 'Patient'), ['p']);
  }
});

test('un second dossier d’un patient qui refuse le partage reste privé', async () => {
  const s = twoPractices({ Patient: [by(anne, 'p', { ...withNiss, cabinet_id: '' })] });
  const made = await s.app(ben).entities.Patient.create(withNiss);
  assert.equal(made.cabinet_id, '');
  assert.deepEqual([await s.see(ben, 'Patient'), await s.see(anne, 'Patient')], [[made.id], ['p']]);
  s.signIn(desk);
  assert.equal((await call('patientLookup', { action: 'sharing_refusals', numbers: [NISS] })).status, 403);
  s.signIn(eva);
  assert.deepEqual((await call('patientLookup', { action: 'sharing_refusals', numbers: [NISS] })).data, { refused: [] }, 'rien sur les patients d’un autre cabinet');
});

test('une page restée ouverte apprend l’entrée au cabinet', async (t) => {
  const clock = stopClock(t, '2026-12-24T09:00:00Z');
  const s = twoPractices({ User: [admin, person('anne', 'editor'), person('ben', 'editor')], Patient: [by(anne, 'p', names)] });
  const page = s.app(anne);
  await page.auth.me();
  await s.compose('oak', [anne, ben]);
  clock.setTime('2026-12-24T09:01:01Z');
  const made = await page.entities.Allergy.create(latex);
  assert.deepEqual(await s.see(ben, 'Allergy'), [made.id], 'l’allergie est visible en même temps que le patient');
});

test('le secrétariat encode les rendez-vous une fois dans le cabinet, l’administrateur n’écrit pas dans le dossier d’un autre', async () => {
  const people = [admin, person('anne', 'editor'), person('desk', 'user')];
  const s = twoPractices({ User: people, Patient: [by(anne, 'p', { ...names, cabinet_id: 'anne' })] });
  const visit = { patient_id: 'p', date: '2026-12-30', heure_debut: '09:00', heure_fin: '09:15', type_consultation: 'Consultation', medecin_assigne: anne.email };
  await refused(s.app(desk).entities.RendezVous.create(visit));
  await s.app(admin).entities.Allergy.create(latex);
  assert.deepEqual(await s.see(anne, 'Allergy'), []);
  await refused(s.write(admin, 'Allergy').create({ ...latex, cabinet_id: 'anne' }));
  await s.compose('oak', [anne, desk]);
  const made = await s.app(s.now(desk)).entities.RendezVous.create(visit);
  assert.deepEqual(await s.see(anne, 'RendezVous'), [made.id]);
});

test('personne ne change son propre cabinet depuis son compte', async () => {
  const s = twoPractices();
  await refused(s.database.updateSelf(s.now(eva), { cabinet_id: 'oak' }));
  await refused(s.database.updateSelf(s.now(eva), { cabinet_membre: 'oui' }));
});

test('une sauvegarde restaurée par l’administrateur du cabinet rend les dossiers partagés, sans rouvrir un refus', async () => {
  const boss = person('admin', 'admin', IN_OAK);
  const s = twoPractices({ User: [boss, anne, ben], Patient: [] });
  const restore = s.app(boss).entities;
  const shared = await restore.Patient.create({ ...names, cabinet_id: 'oak' });
  await refused(restore.Patient.create({ ...names, cabinet_id: '', partage_medecin_id: anne.id }));
  await restore.Allergy.create({ ...latex, patient_id: shared.id, cabinet_id: 'oak' });
  assert.deepEqual([await s.see(ben, 'Patient'), (await s.see(ben, 'Allergy')).length], [[shared.id], 1]);
  assert.deepEqual(await s.see(anne, 'Patient'), [shared.id], 'un dossier fermé ne revient pas sans ses allergies : son médecin le restaure');
});

test('une lettre reste à son auteur tant qu’il ne la partage pas', async () => {
  const letters = [by(anne, 'mine', { title: 'Brouillon', cabinet_id: 'oak' }), by(anne, 'team', { title: 'Fermeture', cabinet_id: 'oak', is_shared: true }), by(solo, 'alone', { title: 'Seul', cabinet_id: 'solo', is_shared: true })];
  const { database } = setUp({ User: PEOPLE, Letter: letters });
  assert.deepEqual(await ids(database, anne, 'Letter'), ['mine', 'team']);
  for (const colleague of [ben, desk]) assert.deepEqual(await ids(database, colleague, 'Letter'), ['team'], colleague.id);
  for (const outsider of [admin, elm, leaver, deskSolo]) assert.deepEqual(await ids(database, outsider, 'Letter'), [], outsider.id);
  await refused(database.entity('Letter', ben).update('team', { title: 'Changée' }));
  await refused(database.entity('Letter', ben).delete('team'));
  await refused(database.entity('Letter', elm).create({ title: 'Ailleurs', cabinet_id: 'oak' }));
  await database.entity('Letter', desk).create({ title: 'Accueil', cabinet_id: 'oak' });
});

test('l’en-tête des médecins : au cabinet seulement, et rien d’autre de leur compte', async () => {
  const secrets = { full_name: 'annedupont', nom_affiche: 'Anne Dupont', logo_papiers: 'https://example.be/logo.png', iban: 'BE68539007547034', telephone_cabinet: '081 00 00 00', mfa_secret: 'x', google_calendar_id: 'x' };
  const people = PEOPLE.map((p) => (p.id === 'anne' ? { ...p, ...secrets } : p));
  setUp({ User: people }, desk);
  const { data } = await call('cabinet', { action: 'letterheads' });
  assert.deepEqual(data.doctors.map((d) => d.id).sort(), ['anne', 'ben']);
  const card = data.doctors.find((d) => d.id === 'anne');
  assert.equal(card.iban, secrets.iban);
  assert.equal(card.full_name, 'Anne Dupont', 'le nom choisi, pas celui de la connexion');
  assert.deepEqual(Object.keys(card).sort(), ['adresse_cabinet', 'bic', 'email', 'full_name', 'iban', 'id', 'logo_papiers', 'numero_inami', 'site_web', 'specialite', 'telephone_cabinet']);
  setUp({ User: people }, solo);
  assert.deepEqual((await call('cabinet', { action: 'letterheads' })).data.doctors, []);
});
