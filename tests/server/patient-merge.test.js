import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hideMergedPatients } from '../../src/lib/mergedPatients.js';
import { sharePracticeRecords } from '../../src/lib/practice.js';
import { CHILDREN, ERASED, linksOf } from '../../base44/shared/retention.ts';
import { ApiError } from '../support/database.js';
import { call, refused, setUp, stopClock } from '../support/server.js';

// Réunir deux dossiers du même patient : critères eHealth ID_v1.10_00.007 et 00.008.

const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const desk = person('desk', 'user', OAK);
const eva = person('eva', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const solo = person('solo', 'editor');
const owner = person('owner', 'admin');
const PEOPLE = [anne, ben, desk, eva, solo, owner];

const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-05T09:00:00.000Z', cabinet_id: author.cabinet_id || author.id, ...fields });
const SSIN = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';
const [NISS, OTHER_NISS] = ['80050200105', '85073003328'];
const niss = (value) => ({ identifier: [{ system: SSIN, value }] });
const base = { name: [{ use: 'official', family: 'Inventé', given: ['Zoé'] }], birthDate: '1980-05-02', gender: 'female' };
const KEEP = by(anne, 'a', { ...base, ...niss(NISS), allergies: 'Aucune allergie connue', telecom: [{ system: 'phone', use: 'mobile', value: '0470 00 00 10' }], notes_importantes: 'Note de A' });
const OTHER = by(ben, 'b', { ...base, allergies: 'Pénicilline', telecom: [{ system: 'phone', use: 'mobile', value: '0470 00 00 99' }, { system: 'email', value: 'zoe@example.be' }], notes_importantes: 'Note de B' });

function world(data = {}, who = anne) {
  const s = setUp({ User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }], Patient: [KEEP, OTHER], ...data }, who);
  const ask = async (user, body) => { s.signIn(user); return call('patientMerge', { patient_id: 'a', other_id: 'b', ...body }); };
  return {
    ...s, ask, file: (id) => s.database.tables.Patient.find((p) => p.id === id),
    preview: (user = anne, more) => ask(user, { action: 'preview', ...more }),
    merge: async (user = anne, more) => {
      for (let turn = 0; turn < 40; turn += 1) {
        const answer = await ask(user, { action: 'merge', ...more });
        if (answer.data.done !== false) return answer;
      }
      throw new Error('jamais fini');
    },
  };
}
const ok = ({ status, data }) => { assert.equal(status, 200, JSON.stringify(data)); return data; };

test('toutes les fiches liées passent dans le dossier gardé, celles d’un autre patient restent', async () => {
  const data = {};
  for (const entity of ERASED.filter((name) => name !== 'FamilyLink')) {
    data[entity] = linksOf(entity).flatMap((field) => [by(ben, `${entity}-${field}-b`, { [field]: 'b', notes: 'x' }), by(ben, `${entity}-${field}-c`, { [field]: 'c' })]);
  }
  for (const [parent, { entity, field }] of Object.entries(CHILDREN)) data[entity] = [by(ben, `enfant-${entity}`, { [field]: `${parent}-patient_id-b` })];
  const w = world(data);
  ok(await w.merge());
  for (const entity of ERASED.filter((name) => name !== 'FamilyLink')) {
    for (const field of linksOf(entity)) {
      const rows = w.database.tables[entity];
      assert.equal(rows.find((r) => r.id === `${entity}-${field}-b`)[field], 'a', `${entity}.${field}`);
      assert.equal(rows.find((r) => r.id === `${entity}-${field}-c`)[field], 'c', `${entity}.${field}`);
      assert.equal(rows.find((r) => r.id === `${entity}-${field}-b`).cabinet_id, 'oak');
    }
    assert.equal(w.database.tables[entity].length, data[entity].length, entity);
  }
  assert.ok(w.database.tables.InvoiceLine.every((line) => line.invoice_id === 'Invoice-patient_id-b'));
});

test('la fiche gardée est complétée, ce qui est écarté reste lisible, l’autre dossier est archivé', async () => {
  const w = world();
  const seen = ok(await w.preview());
  assert.deepEqual(seen.differences.map(({ key, keep, other }) => [key, keep, other]), [['mobile', '0470 00 00 10', '0470 00 00 99']]);
  assert.deepEqual(seen.joined.map(({ key }) => key), ['allergies', 'notes_importantes']);
  assert.equal(w.file('b').fusionne_dans, undefined, 'l’aperçu n’écrit rien');
  ok(await w.merge());
  const [a, b] = [w.file('a'), w.file('b')];
  assert.equal(a.allergies, 'Aucune allergie connue, Pénicilline');
  assert.deepEqual(a.telecom.map((c) => c.value), ['0470 00 00 10', 'zoe@example.be']);
  assert.match(a.notes_importantes, /^Note de A\nNote de B\nGardé de l'autre dossier, réuni le .*\nGSM : 0470 00 00 99$/);
  assert.deepEqual([b.fusionne_dans, b.fusionne_par, a.fusion_avec, b.allergies], ['a', anne.email, '', 'Pénicilline']);
  // Relancer ne change plus rien.
  const before = structuredClone(w.database.tables);
  ok(await w.merge());
  assert.deepEqual(w.database.tables, before);
});

test('le médecin prend la valeur de l’autre dossier', async () => {
  const w = world();
  ok(await w.merge(anne, { choices: { mobile: 'other', intrus: 'other', email: 'keep' } }));
  assert.deepEqual(w.file('a').telecom.map((c) => c.value), ['0470 00 00 99', 'zoe@example.be']);
  assert.match(w.file('a').notes_importantes, /GSM : 0470 00 00 10$/);
});

test('la même allergie notée deux fois n’apparaît qu’une fois, une autre passe', async () => {
  const latex = { allergen: 'Latex', status: 'ACTIVE' };
  const w = world({ Allergy: [by(anne, '1', { ...latex, patient_id: 'a' }), by(ben, '2', { ...latex, allergen: 'latex ', patient_id: 'b' }), by(ben, '3', { ...latex, severity: 'SEVERE', patient_id: 'b' })] });
  const { counts, same } = ok(await w.preview());
  assert.deepEqual([counts, same], [[{ label: 'Allergies et antécédents', count: 1 }], 1]);
  ok(await w.merge());
  assert.deepEqual(w.database.tables.Allergy.map((r) => [r.id, r.patient_id]), [['1', 'a'], ['2', 'b'], ['3', 'a']]);
});

test('famille : jamais lié à lui-même, ni deux fois à la même personne', async () => {
  const child = by(anne, 'c', { ...base, name: [{ family: 'Inventé', given: ['Max'] }], birthDate: '2010-01-01' });
  const hidden = by(ben, 'h', { ...base, birthDate: '1950-01-01', cabinet_id: '', partage_medecin_id: 'ben' });
  const link = (id, patient_id, related_patient_id, relation, more) => by(anne, id, { patient_id, related_patient_id, relation, ...more });
  const w = world({
    Patient: [KEEP, OTHER, child, hidden],
    FamilyLink: [
      link('ab', 'a', 'b', 'FRATRIE'), link('ac', 'a', 'c', 'ENFANT'), link('cb', 'c', 'b', 'PARENT'), link('bc', 'b', 'c', 'TUTEUR'),
      link('hb', 'h', 'b', 'ENFANT', { cabinet_id: 'ben' }), link('b0', 'b', undefined, 'EPOUX', { related_name: 'Rose' }),
    ],
  });
  assert.match(ok(await w.preview()).warnings.join(), /même famille/);
  ok(await w.merge());
  const links = w.database.tables.FamilyLink.map((l) => [l.id, l.patient_id, l.related_patient_id, l.cabinet_id]);
  assert.deepEqual(links, [['ac', 'a', 'c', 'oak'], ['bc', 'a', 'c', 'oak'], ['hb', 'h', 'a', 'ben'], ['b0', 'a', undefined, 'oak']]);
});

test('refus : secrétariat, autre cabinet, accès à un seul dossier, identifiant falsifié', async () => {
  const theirs = by(eva, 'b', { ...base });
  const left = by(anne, 'b', { ...base, cabinet_id: 'elm' });
  const kept = by(ben, 'b', { ...base, cabinet_id: '', partage_medecin_id: 'ben' });
  const cases = [
    ['secrétariat', desk, [KEEP, OTHER], 403], ['autre cabinet', eva, [KEEP, OTHER], 404], ['sans cabinet', solo, [KEEP, OTHER], 404], ['administrateur hors du cabinet', owner, [KEEP, OTHER], 404],
    ['un seul des deux', anne, [KEEP, theirs], 404], ['créé ici, suivi ailleurs', anne, [KEEP, left], 409, /autre cabinet/], ['gardé par un collègue', anne, [KEEP, kept], 404],
  ];
  for (const [label, who, Patient, status, reason] of cases) {
    for (const action of ['preview', 'merge']) {
      const w = world({ Patient, Allergy: [by(ben, '1', { allergen: 'Latex', patient_id: 'b' })] });
      const before = structuredClone(w.database.tables);
      const answer = await w.ask(who, { action });
      assert.equal(answer.status, status, `${label} : ${JSON.stringify(answer.data)}`);
      if (reason) assert.match(answer.data.error, reason);
      assert.deepEqual(w.database.tables, before, label);
    }
  }
  const w = world();
  for (const id of [{ $ne: null }, ['b'], '', null, 'a', 'inconnu']) assert.ok((await w.ask(anne, { action: 'merge', other_id: id })).status >= 400);
  assert.equal((await w.ask(anne, { action: 'autre' })).status, 400);
});

test('refus expliqués : partage différent, traitement limité, deux numéros, ancien dossier, effacement en cours', async () => {
  const cases = [
    [{ cabinet_id: '', partage_medecin_id: 'anne' }, /refuse le partage dans un seul/], [{ processing_restricted: true }, /limiter l'usage/], [niss(OTHER_NISS), /deux personnes/],
    [{ cabinet_id: 'anne' }, /pas encore rattaché/], [{ partage_en_cours: true }, /en train de changer/], [{ fusionne_dans: 'z' }, /déjà réuni/], [{ fusion_avec: 'z' }, /pas terminée/],
  ];
  for (const [fields, reason] of cases) {
    // Dans un sens comme dans l'autre.
    for (const Patient of [[KEEP, { ...OTHER, ...fields }], [{ ...KEEP, ...fields }, { ...OTHER, ...(fields.identifier && niss(NISS)) }]]) {
      const w = world({ Patient });
      const before = structuredClone(w.database.tables);
      const { status, data } = await w.ask(anne, { action: 'merge' });
      assert.equal(status, 409, String(reason));
      assert.match(data.error, reason);
      assert.doesNotMatch(data.error, /Inventé|Zoé/);
      assert.deepEqual(w.database.tables, before);
    }
  }
  const w = world({ PatientErasure: [{ id: 'e', patient_id: 'b' }] });
  assert.match((await w.ask(anne, { action: 'merge' })).data.error, /effacement/);
  // Un numéro mal écrit ne prouve pas qu'il s'agit de deux personnes : le numéro valide reste, l'autre est noté.
  const typo = world({ Patient: [{ ...KEEP, ...niss('80050200106') }, { ...OTHER, ...niss(NISS) }] });
  ok(await typo.merge());
  assert.equal(typo.file('a').identifier[0].value, NISS);
  assert.match(typo.file('a').notes_importantes, /Numéro national : 80050200106/);
});

const HOME = { address: [{ line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles' }] };
const TWINS = [{ ...KEEP, ...HOME }, { ...OTHER, ...HOME, ...niss(NISS) }];

test('sans rien demander : seulement si nom, prénom, numéro et adresse sont pareils, vérifié par le serveur', async () => {
  const w = world({ Patient: TWINS });
  ok(await w.merge(anne, { auto: true }));
  assert.equal(w.file('b').fusionne_dans, 'a');
  assert.match(w.file('a').allergies, /Pénicilline/);
  assert.match(w.file('a').notes_importantes, /0470 00 00 99/, 'l’autre GSM reste écrit');
  assert.ok(w.database.tables.AuditLog.some(({ action, details }) => action === 'SERVER_PATIENT_MERGE_STARTED' && JSON.parse(details).automatique === true));

  const cases = {
    nom: { name: [{ use: 'official', family: 'Autre', given: ['Zoé'] }] }, prénom: { name: [{ use: 'official', family: 'Inventé', given: ['Max'] }] }, adresse: { address: [{ ...HOME.address[0], line: ['Rue Neuve 3'] }] },
    'sans adresse': { address: [] }, 'sans numéro': { identifier: [] }, 'autre numéro': niss(OTHER_NISS), naissance: { birthDate: '1980-05-03' }, sexe: { gender: 'male' }, 'dit différent': { dossiers_distincts: ['a'] },
  };
  for (const [label, fields] of Object.entries(cases)) {
    const asked = world({ Patient: [TWINS[0], { ...TWINS[1], ...fields }] });
    const before = structuredClone(asked.database.tables);
    const { status, data } = await asked.ask(anne, { action: 'merge', auto: true });
    assert.equal(status, 409, label);
    assert.match(data.error, /comparez-les d'abord/, label);
    assert.deepEqual(asked.database.tables, before, label);
  }
  const family = world({ Patient: TWINS, FamilyLink: [by(anne, 'l', { patient_id: 'a', related_patient_id: 'b', relation: 'CONJOINT' })] });
  assert.equal((await family.ask(anne, { action: 'merge', auto: true })).status, 409, 'notés comme deux personnes de la famille');
  for (const [hours, status] of [[1, 409], [13, 200]]) {
    const draft = by(anne, 'd', { patient_id: 'b', statut: 'Brouillon', updated_date: new Date(Date.now() - hours * 3600_000).toISOString() });
    assert.equal((await world({ Patient: TWINS, Consultation: [draft] }).ask(anne, { action: 'merge', auto: true })).status, status, `brouillon touché il y a ${hours} h`);
  }
  for (const [who, status] of [[desk, 403], [eva, 404]]) assert.equal((await world({ Patient: TWINS }).ask(who, { action: 'merge', auto: true })).status, status);
});

test('tout pareil sauf un numéro valide : le médecin choisit lequel, jamais l’app', async () => {
  const Patient = [TWINS[0], { ...TWINS[1], ...niss(OTHER_NISS) }];
  const { differences, warnings } = ok(await world({ Patient }).preview());
  assert.deepEqual(differences[0], { key: 'identifier', label: 'Numéro national', keep: '80.05.02-001.05', other: '85.07.30-033.28' });
  assert.match(warnings[0], /carte d'identité/);
  const undecided = world({ Patient });
  assert.match((await undecided.ask(anne, { action: 'merge' })).data.error, /Choisissez d'abord le bon numéro/);
  assert.equal(undecided.file('b').fusionne_dans, undefined);
  for (const [choice, kept, dropped] of [['keep', NISS, OTHER_NISS], ['other', OTHER_NISS, NISS]]) {
    const w = world({ Patient });
    ok(await w.merge(anne, { choices: { identifier: choice } }));
    assert.deepEqual(w.file('a').identifier.map(({ value }) => value), [kept]);
    assert.match(w.file('a').notes_importantes, new RegExp(`Numéro national : ${dropped}`));
  }
});

test('« ce sont deux personnes » reste vrai après une réunion avec un troisième dossier', async () => {
  const w = world({ Patient: [{ ...TWINS[0], dossiers_distincts: ['x', 'b'] }, { ...TWINS[1], dossiers_distincts: ['y'] }] });
  ok(await w.merge());
  assert.deepEqual(w.file('a').dossiers_distincts, ['x', 'y']);
});

test('deux dossiers que le même médecin garde seul se réunissent, et restent privés', async () => {
  const alone = { cabinet_id: '', partage_medecin_id: 'anne' };
  const w = world({ Patient: [{ ...KEEP, ...alone }, { ...OTHER, ...alone }], Allergy: [by(anne, '1', { allergen: 'Latex', patient_id: 'b', cabinet_id: 'anne' })] });
  ok(await w.merge());
  assert.deepEqual(w.database.tables.Allergy.map((r) => [r.patient_id, r.cabinet_id]), [['a', 'anne']]);
  assert.equal((await w.database.entity('Allergy', ben).list()).length, 0);
});

test('une panne à n’importe quel moment : relancer termine, sans perte ni double', async (t) => {
  t.mock.method(console, 'error', () => {});
  const labs = Array.from({ length: 1200 }, (_, i) => by(ben, `lab${i}`, { patient_id: 'b', sample_date: '2020-01-01' }));
  const data = { LabResult: labs, Consultation: [by(ben, 'c1', { patient_id: 'b' }), by(anne, 'c2', { patient_id: 'a' })], FamilyLink: [by(ben, 'f', { patient_id: 'b', relation: 'EPOUX', related_name: 'Rose' })], Invoice: [by(ben, 'i', { patient_id: 'b' })] };
  const WRITES = ['update', 'updateMany', 'create', 'bulkCreate', 'delete', 'deleteMany'];
  /** Coupe à la n-ième écriture, avant ou après qu'elle ait eu lieu. */
  const cut = (w, at, isAfter) => {
    const { entitiesFor } = w.database;
    let count = 0;
    w.database.entitiesFor = (user, service) => new Proxy({}, { get: (_, name) => {
      const entity = entitiesFor(user, service)[name];
      return Object.fromEntries(Object.entries(entity).map(([method, run]) => [method, !WRITES.includes(method) ? run : async (...args) => {
        count += 1;
        if (count === at && !isAfter) throw new ApiError(500, 'panne');
        const result = await run(...args);
        if (count === at) throw new ApiError(500, 'panne');
        return result;
      }]));
    } });
    return () => { w.database.entitiesFor = entitiesFor; return count; };
  };
  const clean = (w) => Object.fromEntries(['Patient', 'LabResult', 'Consultation', 'FamilyLink', 'Invoice'].map((name) => [name, w.database.tables[name].map(({ updated_date: _, fusionne_le: __, ...r }) => r)]));
  const smooth = world(data);
  const total = (() => { const stop = cut(smooth, Infinity); return smooth.merge().then((answer) => { ok(answer); return stop(); }); })();
  const writes = await total;
  assert.ok(writes > 50);
  for (let at = 1; at <= writes; at += at < 12 || at > writes - 6 ? 1 : 7) {
    for (const isAfter of [false, true]) {
      const w = world(data);
      const repair = cut(w, at, isAfter);
      assert.equal((await w.merge()).status, 500, `écriture ${at}`);
      repair();
      if (w.file('b').fusionne_dans && w.file('a').fusion_avec !== 'b') assert.ok(w.database.tables.LabResult.every((r) => r.patient_id === 'a'), `écriture ${at} : dossier caché sans que rien ne propose de terminer`);
      ok(await w.merge());
      assert.deepEqual(clean(w), clean(smooth), `écriture ${at}${isAfter ? ', après' : ''}`);
    }
  }
});

test('trop long pour un seul appel : le suivant reprend, même demandé par un collègue', async (t) => {
  const clock = stopClock(t, '2026-12-27T10:00:00.000Z');
  const w = world({ LabResult: [by(ben, 'l', { patient_id: 'b' })], Invoice: [by(ben, 'i', { patient_id: 'b' })] });
  const { entitiesFor } = w.database;
  let time = Date.parse('2026-12-27T10:00:00.000Z');
  w.database.entitiesFor = (user, service) => new Proxy({}, { get: (_, name) => {
    const entity = entitiesFor(user, service)[name];
    return name === 'Patient' ? entity : { ...entity, updateMany: (...args) => { clock.setTime(time += 4_000); return entity.updateMany(...args); } };
  } });
  const first = ok(await w.ask(anne, { action: 'merge' }));
  assert.equal(first.done, false);
  assert.ok(first.step > 0);
  assert.equal(w.file('a').fusion_avec, 'b');
  // Au milieu, ce dossier ne change ni de partage ni de sort.
  assert.equal((await call('cabinet', { action: 'share_patient', patient_id: 'a', shared: false })).status, 409);
  assert.equal((await call('retention', { action: 'erase', patient_id: 'a', confirm: true })).status, 409);
  ok(await w.merge(ben));
  assert.deepEqual([w.database.tables.LabResult[0].patient_id, w.database.tables.Invoice[0].patient_id, w.file('a').fusion_avec], ['a', 'a', '']);
});

test('deux médecins au même instant, chacun dans son sens : aucun dossier ne disparaît', async () => {
  const w = world({ Consultation: [by(anne, 'ca', { patient_id: 'a' }), by(ben, 'cb', { patient_id: 'b' })] });
  const answers = await Promise.all([call('patientMerge', { action: 'merge', patient_id: 'a', other_id: 'b' }), call('patientMerge', { action: 'merge', patient_id: 'b', other_id: 'a' })]);
  const [a, b] = [w.file('a'), w.file('b')];
  assert.ok(!(a.fusionne_dans && b.fusionne_dans));
  const kept = answers.find(({ data }) => data.done);
  if (!kept) assert.deepEqual([a.fusion_avec, b.fusion_avec, a.allergies, b.allergies], ['', '', KEEP.allergies, OTHER.allergies]);
  ok(await (b.fusionne_dans || !a.fusionne_dans ? w.merge() : w.ask(anne, { action: 'merge', patient_id: 'b', other_id: 'a' })));
  assert.equal(new Set(w.database.tables.Consultation.map((c) => c.patient_id)).size, 1);
});

test('le dossier archivé quitte les listes, les recherches et le secrétariat ; son lien mène au bon', async () => {
  const w = world({ Patient: [KEEP, { ...OTHER, ...niss('80.05.02-001.05') }] });
  ok(await w.merge());
  const { entities } = hideMergedPatients({ entities: { Patient: w.database.entity('Patient', anne), Allergy: w.database.entity('Allergy', anne) } });
  const ids = (rows) => rows.map(({ id }) => id);
  assert.deepEqual(ids(await entities.Patient.list('-created_date', 50)), ['a']);
  assert.deepEqual(ids(await entities.Patient.filter({ birthDate: base.birthDate })), ['a']);
  assert.equal((await entities.Patient.filter({ id: 'b' }))[0].fusionne_dans, 'a');
  w.signIn(anne);
  assert.deepEqual((await call('patientLookup', { action: 'by_niss', niss: NISS })).data.matches.map(({ id }) => id), ['a']);
  w.signIn(desk);
  assert.equal((await call('secretariat', { action: 'update_patient', patient_id: 'b', fields: { city: 'Namur' } })).status, 404);
  const again = await call('secretariat', { action: 'create_patient', ref: 'r1', fields: { family: 'Inventé', given: 'Zoé', birthDate: base.birthDate, gender: 'female', niss: NISS } });
  assert.deepEqual([again.data.existing, again.data.patient.id], [true, 'a']);
  w.signIn(anne);
  assert.equal((await call('questionnaire', { action: 'create', kind: 'general', patient_id: 'b' })).status >= 400, true);
});

test('une fiche écrite depuis un écran resté sur l’ancien dossier va dans le bon', async () => {
  const w = world();
  ok(await w.merge());
  const app = sharePracticeRecords({ auth: { me: async () => ben }, entities: { Patient: w.database.entity('Patient', ben), Allergy: w.database.entity('Allergy', ben) }, functions: {} });
  const made = await app.entities.Allergy.create({ patient_id: 'b', allergen: 'Latex', allergen_type: 'MEDICATION', severity: 'SEVERE' });
  assert.deepEqual([made.patient_id, made.cabinet_id], ['a', 'oak']);
});

test('personne n’archive un dossier en écrivant lui-même la marque', async () => {
  const w = world();
  for (const field of ['fusionne_dans', 'fusionne_le', 'fusionne_par', 'fusion_avec']) await refused(w.database.entity('Patient', anne).update('b', { [field]: 'a' }));
  await refused(w.database.entity('Patient', { ...owner, ...OAK }).update('b', { fusionne_dans: 'a' }));
});

test('les traces : qui, quand, quels dossiers, jamais un nom ni un texte médical', async () => {
  const w = world();
  ok(await w.merge());
  const { AuditLog, DataAccessLog } = w.database.tables;
  assert.deepEqual(AuditLog.map((l) => [l.action, l.target_id, l.user_email, l.cabinet_id]).sort(), [['SERVER_PATIENTS_MERGED', 'a', anne.email, 'oak'], ['SERVER_PATIENT_MERGE_STARTED', 'a', anne.email, 'oak']]);
  assert.deepEqual(DataAccessLog.map((l) => [l.patient_id, l.resource_id]).sort(), [['a', 'b'], ['b', 'a']]);
  assert.doesNotMatch(JSON.stringify([AuditLog, DataAccessLog]), /Inventé|Zoé|Pénicilline|0470|Note de|80050200105/);
});

test('le refus du partage, puis la fin de conservation, valent aussi pour le double archivé', async (t) => {
  const old = { created_date: '1990-01-01T09:00:00.000Z', import_ref: 'x' };
  const w = world({ Patient: [{ ...KEEP, ...old }, { ...OTHER, ...old, import_ref: 'y' }], Consultation: [by(ben, 'c', { ...old, patient_id: 'b', date_consultation: '1990-02-01T09:00:00.000Z' })] });
  ok(await w.merge());
  const twin = { allergen: 'Latex' };
  w.database.tables.Allergy.push(by(ben, 'reste', { ...twin, ...old, patient_id: 'b' }));
  w.signIn(anne);
  ok(await call('cabinet', { action: 'share_patient', patient_id: 'a', shared: false }));
  const keeper = w.file('a').partage_medecin_id;
  assert.deepEqual([w.file('b').cabinet_id, w.file('b').partage_medecin_id, w.database.tables.Allergy[0].cabinet_id], ['', keeper, keeper]);
  assert.equal((await w.database.entity('Patient', ben).filter({ id: 'a' })).length, 0);
  w.signIn(PEOPLE.find(({ id }) => id === keeper));
  ok(await call('cabinet', { action: 'share_patient', patient_id: 'a', shared: true }));
  assert.deepEqual([w.file('b').cabinet_id, w.database.tables.Allergy[0].cabinet_id], ['oak', 'oak']);

  stopClock(t, '2026-12-27T10:00:00.000Z');
  w.signIn(anne);
  const { data } = await call('retention', { action: 'list' });
  assert.deepEqual(data.records.map(({ id }) => id), ['a'], 'une seule ligne pour ce patient');
  assert.equal((await call('retention', { action: 'erase', patient_id: 'b', confirm: true })).status, 404);
  ok(await call('retention', { action: 'erase', patient_id: 'a', confirm: true }));
  assert.deepEqual([w.database.tables.Patient, w.database.tables.Consultation, w.database.tables.Allergy], [[], [], []]);
  assert.deepEqual(w.database.tables.AuditLog.filter((l) => l.action === 'PATIENT_ERASED').map((l) => l.target_id).sort(), ['a', 'b']);
});

test('trois dossiers : le premier rangé suit le second', async () => {
  const w = world({ Patient: [KEEP, OTHER, by(anne, 'c', { ...base, import_ref: 'ancien' })], Vaccination: [by(anne, 'v', { patient_id: 'c', vaccine_name: 'Tétanos' })] });
  ok(await w.ask(anne, { action: 'merge', patient_id: 'b', other_id: 'c' }));
  ok(await w.merge());
  assert.deepEqual([w.file('c').fusionne_dans, w.file('b').fusionne_dans, w.database.tables.Vaccination[0].patient_id, w.file('a').import_ref], ['a', 'a', 'a', 'ancien']);
});

/** Joue `act` juste avant la n-ième écriture groupée de `Patient` : un collègue écrit au même instant. */
function during(w, at, act) {
  const { entitiesFor } = w.database;
  let count = 0;
  w.database.entitiesFor = (user, service) => new Proxy({}, { get: (_, name) => {
    const entity = entitiesFor(user, service)[name];
    if (name !== 'Patient' || !service) return entity;
    return { ...entity, updateMany: async (...args) => { count += 1; if (count === at) await act(); return entity.updateMany(...args); } };
  } });
}

test('une allergie ajoutée par un collègue pendant la réunion n’est jamais perdue', async () => {
  for (const [id, at] of [['a', 1], ['b', 1], ['b', 2], ['a', 2]]) {
    const w = world();
    during(w, at, () => { const file = w.file(id); file.allergies = `${file.allergies}, Latex`; });
    const { status, data } = await w.ask(anne, { action: 'merge' });
    if (status !== 200) {
      assert.equal(status, 409);
      assert.match(data.error, /vient de changer/);
      assert.equal(w.file('b').fusionne_dans, undefined);
      assert.ok(!w.file('a').fusion_avec);
      ok(await w.merge());
    }
    for (const known of ['Pénicilline', 'Latex']) assert.match(w.file('a').allergies, new RegExp(known), `${id}, écriture ${at}`);
  }
});

test('coupée avant l’archivage, la réunion relit tout et revérifie les refus', async () => {
  const marked = { ...KEEP, allergies: 'Pénicilline', fusion_avec: 'b', fusion_etape: 0 };
  const w = world({ Patient: [marked, { ...OTHER, allergies: 'Pénicilline, Latex' }] });
  ok(await w.merge());
  assert.equal(w.file('a').allergies, 'Pénicilline, Latex');

  for (const [fields, reason] of [[niss(OTHER_NISS), /deux personnes/], [{ processing_restricted: true }, /limiter/]]) {
    const forged = world({ Patient: [marked, { ...OTHER, ...fields }] });
    const { status, data } = await forged.merge();
    assert.equal(status, 409);
    assert.match(data.error, reason);
    assert.deepEqual([forged.file('a').fusion_avec, forged.file('b').fusionne_dans], ['', undefined], 'rien ne reste bloqué');
  }
});

test('un médecin seul resté sur l’ancien dossier : la fiche va dans le bon, et l’ancien ne change plus', async () => {
  const mine = (id, fields) => ({ ...by(solo, id, { ...base, ...fields }) });
  const w = world({ Patient: [mine('a', { allergies: 'Pénicilline' }), mine('b')] }, solo);
  ok(await w.merge(solo));
  const client = { Patient: w.database.entity('Patient', solo), Allergy: w.database.entity('Allergy', solo) };
  const app = sharePracticeRecords({ auth: { me: async () => solo }, entities: client, functions: {} });
  assert.equal((await app.entities.Allergy.create({ patient_id: 'b', allergen: 'Latex', allergen_type: 'MEDICATION', severity: 'SEVERE' })).patient_id, 'a');
  const { entities } = hideMergedPatients({ entities: client });
  await assert.rejects(entities.Patient.update('b', { allergies: 'Latex' }), /réuni avec un autre/);
  await entities.Patient.update('a', { allergies: 'Pénicilline, Latex' });
  assert.equal(w.file('a').allergies, 'Pénicilline, Latex');
});

test('une consultation récente restée sur le double empêche l’effacement', async (t) => {
  const old = { created_date: '1990-01-01T09:00:00.000Z', import_ref: 'x' };
  const w = world({ Patient: [{ ...KEEP, ...old }, { ...OTHER, ...old, import_ref: 'y' }] });
  ok(await w.merge());
  w.database.tables.Consultation.push(by(ben, 'reste', { patient_id: 'b', created_date: '2026-12-01T09:00:00.000Z', date_consultation: '2026-12-01T09:00:00.000Z' }));
  stopClock(t, '2026-12-27T10:00:00.000Z');
  const { status, data } = await call('retention', { action: 'erase', patient_id: 'a', confirm: true });
  assert.equal(status, 409);
  assert.match(data.error, /30 ans/);
  assert.equal(w.database.tables.Consultation.length, 1);
});
