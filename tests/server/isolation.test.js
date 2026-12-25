import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OFFICE_ENTITIES, PATIENT_ENTITIES, sharePracticeRecords, TEAM_ENTITIES } from '../../src/lib/practice.js';
import { allows } from '../support/rules.js';
import { agreeToAll, call, refused, setUp, stopClock, stubNetwork } from '../support/server.js';

/** Ce qui est encodé dans un cabinet ne se lit et ne se change que dans ce cabinet, administrateur compris. */
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, acces_dossiers: 'ouvert', ...fields });
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const ELM = { cabinet_id: 'elm', cabinet_membre: 'oui' };
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const desk = person('desk', 'user', OAK);
const boss = person('boss', 'admin', OAK);
const OTHERS = [
  person('elmDoctor', 'editor', ELM), person('elmDesk', 'user', ELM), person('elmBoss', 'admin', ELM),
  person('solo', 'editor'), person('owner', 'admin'), person('half', 'admin', { cabinet_id: 'oak', cabinet_membre: '' }),
];
const [elmDoctor, elmDesk, elmBoss, solo, owner, half] = OTHERS;
const PEOPLE = [anne, ben, desk, boss, ...OTHERS];
const NISS = '85073003328';
const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', ...fields });
const patient = by(anne, 'p', {
  cabinet_id: 'oak', name: [{ family: 'Test', given: ['Patient'] }], birthDate: '1980-02-03', gender: 'female',
  identifier: [{ system: 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin', value: NISS }],
});

/** Aucune fiche de patient ici. Une nouvelle table ne s'ajoute à ces listes qu'après réflexion. */
const REFERENCES = [
  'Cabinet', 'CabinetConfig', 'Drug', 'ExternalDoctor', 'MemoCode', 'MutuelleConvention', 'NomenCode', 'Nomenclature', 'NomenclatureAuto', 'ReleaseEdit', 'Tarif',
];
/** Gestion des comptes, incidents et modèles, pour l'administrateur de l'application. */
const ADMIN_ONLY = [
  'AccountingExportLog', 'ActivityStats', 'AgendaACL', 'AnonymousEpiData', 'CarePathway', 'DataBreach', 'Feedback', 'FormationCredit', 'LiaisonHistory',
  'MedecinSecretaireLiaison', 'ProcessingActivity', 'TherapeuticScheme',
];

test('aucune fiche d’un cabinet ne s’ouvre ni ne se change ailleurs, table par table', () => {
  const { schemas } = setUp({ User: PEOPLE }).database;
  const record = by(anne, 'r', {
    ...OAK, is_shared: true, statut: 'Completee', status: 'open', medecin_email: anne.email, medecin_assigne: anne.email, prescriber_email: anne.email,
    dossier_medecin: anne.email, recipient_email: anne.email, participants: [anne.email], sender_email: anne.email, assigned_to: anne.email, uploaded_by: anne.email,
  });
  const reach = (who, operation) => Object.values(schemas).filter(({ name, rls }) => name !== 'User' && allows(rls?.[operation], record, who)).map(({ name }) => name).sort();
  for (const who of OTHERS) {
    const isAdmin = who.role === 'admin';
    assert.deepEqual(reach(who, 'read').filter((name) => !REFERENCES.includes(name) && !(isAdmin && ADMIN_ONLY.includes(name))), [], `${who.id} lit`);
    for (const operation of ['update', 'delete']) {
      assert.deepEqual(reach(who, operation).filter((name) => !(isAdmin && [...REFERENCES, ...ADMIN_ONLY].includes(name))), [], `${who.id} ${operation}`);
    }
  }
  const named = [...PATIENT_ENTITIES, ...TEAM_ENTITIES, ...OFFICE_ENTITIES, 'Patient'];
  assert.deepEqual(named.filter((name) => [...REFERENCES, ...ADMIN_ONLY].includes(name)), []);
  // Les listes ouvertes à l'administrateur ne donnent pas le nom d'un patient.
  const names = /^(patient_(name|nom|niss|email)|nom_patient|birthDate|niss)$/;
  assert.deepEqual([...REFERENCES, ...ADMIN_ONLY].filter((name) => Object.keys(schemas[name].properties).some((field) => names.test(field))), []);
});

test('personne ne dépose une fiche dans le cabinet d’un autre', () => {
  const { schemas } = setUp({ User: PEOPLE }).database;
  for (const who of OTHERS) {
    const forged = by(who, 'r', { ...OAK, medecin_email: who.email, sender_email: who.email, assigned_to: who.email });
    const creatable = Object.values(schemas).filter(({ rls }) => allows(rls?.create, forged, who) && [anne, boss].some((reader) => allows(rls?.read, forged, reader)));
    assert.deepEqual(creatable.map(({ name }) => name).filter((name) => !['User', ...REFERENCES, ...ADMIN_ONLY].includes(name)), [], who.id);
  }
});

test('les factures : leur auteur et l’administrateur de son cabinet, pas les collègues', async () => {
  for (const name of OFFICE_ENTITIES) {
    const { database } = setUp({ User: PEOPLE, [name]: [by(anne, 'r', { cabinet_id: 'oak' })] });
    const readers = [];
    for (const who of PEOPLE) if ((await database.entity(name, who).list()).length) readers.push(who.id);
    assert.deepEqual(readers, ['anne', 'boss'], name);
  }
});

test('le stock : toute l’équipe, et personne d’ailleurs', async () => {
  const { database, tables } = setUp({ User: PEOPLE, Stock: [by(anne, 's', { cabinet_id: 'oak', product_name: 'Vaccin', product_type: 'vaccin', quantity: 3 })] });
  for (const who of OTHERS) {
    const stock = database.entity('Stock', who);
    assert.deepEqual(await stock.list(), [], who.id);
    await refused(stock.update('s', { quantity: 0 }));
    await refused(stock.delete('s'));
  }
  const app = (who) => sharePracticeRecords({ auth: { me: async () => who }, entities: { Stock: database.entity('Stock', who), StockMovement: database.entity('StockMovement', who) } }).entities;
  await app(desk).Stock.update('s', { quantity: 2 });
  await app(desk).StockMovement.create({ stock_id: 's', product_name: 'Vaccin', movement_type: 'sortie', quantity: 1 });
  assert.equal((await app(ben).StockMovement.list()).length, 1);
  assert.equal((await app(elmDesk).StockMovement.list()).length, 0);
  assert.equal(tables.Stock[0].quantity, 2);
});

test('les fonctions du serveur ne contournent pas la séparation', async (t) => {
  stubNetwork(t, () => { throw new Error('rien ne sort'); });
  const { signIn, tables } = setUp({ User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }], Patient: [patient], Allergy: [by(anne, 'a', { patient_id: 'p', cabinet_id: 'oak' })],
    AgendaLink: [{ id: 'in', sens: 'entrant', medecin_id: 'anne', cree_par_id: 'desk', cabinet_id: 'oak', adresse: 'https://calendar.google.com/a.ics' }, { id: 'out', sens: 'sortant', medecin_id: 'anne', cree_par_id: 'desk', cabinet_id: 'oak', jeton_hash: 'x' }] });
  const before = JSON.stringify([tables.Patient, tables.Allergy, tables.AgendaLink]);
  for (const who of OTHERS.filter(({ role }) => role !== 'user')) {
    signIn(who);
    const attempts = {
      recherche: (await call('patientLookup', { action: 'by_niss', niss: NISS })).data.total,
      refus: (await call('patientLookup', { action: 'sharing_refusals', numbers: [NISS] })).data.refused,
      ordonnance: (await call('recipE', { action: 'create_prescription', patient_id: 'p', patient_niss: NISS, medications: [{ product_name: 'Test' }] })).status,
      chapitre4: (await call('myCareNetChapter4', { action: 'submit_request', patient_id: 'p', patient_niss: NISS, medication: { cnk: '1', product_name: 'T' }, paragraph: '1', diagnosis: { code: 'x', description: 'y' } })).status,
      questionnaire: (await call('questionnaire', { action: 'create', kind: 'sport', patient_id: 'p' })).status,
      partage: (await call('cabinet', { action: 'share_patient', patient_id: 'p', shared: false })).status,
      agendas: (await call('agendaLinks', { action: 'list' })).data.links.length + Number((await call('agendaLinks', { action: 'read' })).data.changed),
      relier: (await call('agendaLinks', { action: 'add', medecin_id: 'anne', adresse: 'https://calendar.google.com/b.ics' })).status,
      montrer: (await call('agendaLinks', { action: 'create_feed', medecin_id: 'anne' })).status,
      retirer: (await call('agendaLinks', { action: 'remove', id: 'in' })).status,
      couper: (await call('agendaLinks', { action: 'cut_feed', id: 'out' })).status,
    };
    assert.deepEqual({ ...attempts, recherche: attempts.recherche || 0 }, { recherche: 0, refus: [], ordonnance: 404, chapitre4: 404, questionnaire: 404, partage: 403, agendas: 0, relier: 400, montrer: 400, retirer: 404, couper: 404 }, who.id);
  }
  assert.equal(JSON.stringify([tables.Patient, tables.Allergy, tables.AgendaLink]), before);
});

test('les anciennes fiches se rattachent toutes seules, et seulement au cabinet de leur auteur', async () => {
  const { signIn, tables, database } = setUp({
    User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme', rattachement: 2 }],
    Patient: [patient, by(anne, 'closed', { ...patient, id: 'closed', cabinet_id: '', partage_medecin_id: 'anne' })],
    Invoice: [by(anne, 'old', { patient_id: 'p' }), by(anne, 'private', { patient_id: 'closed' }), by(elmDoctor, 'elsewhere', { patient_id: 'x' })],
    Stock: [by(desk, 'box', {})],
  }, elmDoctor);
  assert.equal((await call('cabinet', { action: 'members' })).data.pending, false, 'déjà fait');
  assert.equal((await call('cabinet', { action: 'attach', cabinet_id: 'oak' })).status, 403, 'pas celui d’un autre');
  signIn(desk);
  assert.equal((await call('cabinet', { action: 'members' })).data.pending, true);
  for (let next = 0; next !== null;) ({ next } = (await call('cabinet', { action: 'attach', cabinet_id: 'oak', next })).data);
  assert.equal((await call('cabinet', { action: 'members' })).data.pending, false);
  assert.deepEqual(tables.Invoice.map((r) => r.cabinet_id ?? null), ['oak', 'anne', null], 'le refus du patient suit sa facture');
  assert.deepEqual((await database.entity('Invoice', boss).list()).map(({ id }) => id), ['old']);
  assert.equal((await database.entity('Stock', ben).list()).length, 1);
});

test('entrer dans un cabinet ne passe pas inaperçu', async () => {
  const { signIn, tables } = setUp({ User: PEOPLE.filter((p) => p !== half), Cabinet: [{ id: 'oak', nom: 'Chêne' }] }, owner);
  const join = { action: 'set_members', cabinet_id: 'oak', user_ids: ['anne', 'ben', 'desk', 'boss', 'owner'], patients_informed: true };
  assert.equal((await call('cabinet', { ...join, patients_informed: false })).status, 400);
  assert.equal((await call('cabinet', join)).status, 200);
  assert.deepEqual(tables.Notification.map((n) => n.recipient_email).sort(), [anne, ben, boss].map((p) => p.email).sort(), 'les médecins sont interrogés');
  tables.Notification.length = 0;
  await agreeToAll({ tables, signIn });
  assert.equal(tables.User.find(({ id }) => id === 'owner').cabinet_membre, 'oui');
  assert.ok(tables.Notification.some((n) => n.recipient_email === desk.email && /^Arrivée : owner\./.test(n.message)));
  signIn(owner);
  assert.ok(tables.AuditLog.some(({ action, details }) => action === 'CABINET_MEMBERS_SET' && details.includes(owner.email)));
  signIn(elmBoss);
  assert.equal((await call('cabinet', { ...join, user_ids: ['anne', 'elmBoss'] })).status, 400, 'déjà dans un autre cabinet');
});

test('un administrateur ne se met pas lui-même dans un cabinet', async () => {
  const { database, tables } = setUp({ User: PEOPLE, Patient: [patient] });
  for (const who of [elmBoss, owner]) {
    for (const home of ['oak', '', 'anne', null]) {
      await refused(database.entity('User', who).update(who.id, { cabinet_id: home, cabinet_membre: 'oui' }));
      await refused(database.updateSelf(who, { cabinet_id: home, cabinet_membre: 'oui' }));
    }
  }
  assert.equal(tables.User.find(({ id }) => id === 'owner').cabinet_id, undefined);
});

test('prendre la place de toute une équipe est refusé, même en vidant d’abord le cabinet', async () => {
  const { signIn, tables } = setUp({ User: [anne, ben, solo, owner], Cabinet: [{ id: 'oak', nom: 'Chêne' }], Patient: [patient] }, owner);
  const set = (...user_ids) => call('cabinet', { action: 'set_members', cabinet_id: 'oak', user_ids, patients_informed: true });
  assert.equal((await set('owner')).status, 400);
  assert.equal((await set()).status, 200, 'fermer un cabinet reste possible');
  assert.deepEqual(tables.Notification.map((n) => n.recipient_email).sort(), [anne.email, ben.email]);
  assert.equal((await set('owner')).status, 400, 'ses dossiers attendent un médecin qui les suivait');
  assert.equal((await set('owner', 'solo')).status, 400);
  assert.equal((await set('owner', 'anne')).status, 200);
  assert.ok(tables.Notification.some((n) => n.recipient_email === anne.email && /^Vous travaillez maintenant dans le cabinet « Chêne »/.test(n.message)));
  signIn(owner);
  assert.equal((await call('cabinet', { action: 'delete_cabinet', cabinet_id: 'oak' })).status, 409, 'un cabinet occupé ne s’efface pas');
});

test('une fiche forgée ailleurs n’arrive ni dans l’agenda ni dans le dossier', async (t) => {
  stopClock(t, '2026-12-28T09:00:00Z');
  const { database, tables, signIn } = setUp({ User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }], Patient: [patient] });
  const visit = { patient_id: 'p', date: '2026-12-30', heure_debut: '09:00', heure_fin: '09:15', type_consultation: 'Consultation', medecin_assigne: anne.email };
  for (const who of [elmDoctor, elmBoss, solo, owner]) for (const home of [undefined, '', 'oak', 'anne']) {
    await refused(database.entity('RendezVous', who).create({ ...visit, ...(home !== undefined && { cabinet_id: home }) }));
  }
  const false_ = {
    Allergy: { allergen: 'Latex', allergen_type: 'OTHER', severity: 'SEVERE', dossier_medecin: anne.email },
    LabResult: { laboratory_name: 'Labo', sample_date: '2026-12-28T08:00:00Z', result_date: '2026-12-28T08:00:00Z', prescriber_email: anne.email, status: 'complete', results: [] },
  };
  for (const [name, fields] of Object.entries(false_)) for (const who of [elmDoctor, solo]) for (const home of [undefined, '', who.id, 'elm']) {
    await database.entity(name, who).create({ patient_id: 'p', ...fields, ...(home !== undefined && { cabinet_id: home }) }).catch((error) => assert.equal(error.status, 403));
  }
  assert.ok(tables.Allergy.length > 0, 'chacun écrit chez soi');
  signIn(anne);
  for (let next = 0; next !== null;) ({ next } = (await call('cabinet', { action: 'attach', cabinet_id: 'oak' })).data);
  for (const name of ['RendezVous', 'Allergy', 'LabResult']) for (const reader of [anne, ben, desk, boss]) {
    assert.deepEqual(await database.entity(name, reader).list(), [], `${name} vu par ${reader.id}`);
  }
  tables.LabResult.forEach((lab) => Object.assign(lab, { status: 'complete', has_critical: true, reviewed: false }));
  signIn(boss);
  await call('notificationScheduler', {});
  assert.deepEqual((tables.Notification || []).filter((n) => n.recipient_email === anne.email), [], 'aucune alerte pour un faux résultat');
});

test('après son départ, un médecin ne change ni n’efface plus rien au cabinet', async () => {
  const gone = person('ben', 'editor', { cabinet_id: '', cabinet_membre: '' });
  const fields = { cabinet_id: 'oak', medecin_email: ben.email, stagiaire_email: ben.email, maitre_stage_email: ben.email, assigned_to: ben.email, is_shared: true };
  for (const name of [...PATIENT_ENTITIES.filter((n) => n !== 'Consultation'), ...TEAM_ENTITIES, ...OFFICE_ENTITIES]) {
    const { database } = setUp({ User: [anne, gone], [name]: [by(gone, 'mine', fields), by(anne, 'hers', fields)] });
    for (const id of ['mine', 'hers']) {
      await refused(database.entity(name, gone).update(id, { cabinet_id: 'oak' }));
      await refused(database.entity(name, gone).delete(id));
    }
    assert.ok(!(await database.entity(name, gone).list()).some(({ id }) => id === 'hers'), `${name} : la fiche d’Anne`);
  }
});

test('qui part ne lit plus la suite des conversations ni les alertes sur les patients', async () => {
  const { tables, database } = setUp({
    User: [anne, ben, desk, boss, elmDoctor], Cabinet: [{ id: 'oak', nom: 'Chêne' }], Patient: [patient],
    MessageThread: [by(anne, 'team', { participants: [anne.email, desk.email], subject: 'Équipe' }), by(elmDoctor, 'friend', { participants: [elmDoctor.email, desk.email], subject: 'Ailleurs' })],
    InternalMessage: [by(anne, 'm', { thread_id: 'team', sender_email: anne.email, participants: [anne.email, desk.email], content: 'Test Patient' })],
    Notification: [by(anne, 'alert', { recipient_email: desk.email, patient_id: 'p', title: 'Labo', message: 'Test Patient' })],
  }, boss);
  assert.equal((await call('cabinet', { action: 'set_members', cabinet_id: 'oak', user_ids: ['anne', 'ben', 'boss'] })).status, 200);
  const left = tables.User.find(({ id }) => id === 'desk');
  const seen = async (name) => (await database.entity(name, left).list()).map(({ id, title }) => title || id);
  assert.deepEqual([await seen('MessageThread'), await seen('InternalMessage'), await seen('Notification')], [['friend'], [], ['Votre cabinet a changé']]);
  assert.deepEqual(tables.MessageThread.find(({ id }) => id === 'team').participants, [anne.email]);
});

test('le rattachement ne se laisse pas déclarer fini, et reprend à zéro si l’équipe change', async () => {
  const { signIn, tables, database } = setUp({
    User: [anne, ben, desk, solo, owner], Cabinet: [{ id: 'oak', nom: 'Chêne' }],
    Patient: [by(anne, 'old', { ...patient, id: 'old', cabinet_id: undefined }), by(solo, 'his', { ...patient, id: 'his', cabinet_id: 'solo' })],
    Allergy: [by(anne, 'a', { patient_id: 'old', allergen: 'Latex' }), by(solo, 'b', { patient_id: 'his', allergen: 'Latex', cabinet_id: 'solo' })],
    Stock: [{ id: 'lost', created_by: 'supprime@test.be', created_by_id: 'supprime', product_name: 'Gants', quantity: 1 }],
  }, desk);
  await call('cabinet', { action: 'attach', cabinet_id: 'oak', next: 9999 });
  assert.equal((await database.entity('Allergy', ben).list()).length, 1, 'le nombre reçu est ignoré');
  assert.equal(tables.Stock[0].cabinet_id, 'oak', 'laissé par une personne sans compte : au seul cabinet de l’application');

  // Interrompu au milieu, puis un médecin arrive : ses allergies ne sont pas sautées.
  tables.Cabinet[0].rattachement_suivi = { ...tables.Cabinet[0].rattachement_suivi, etape: 150 };
  signIn(owner);
  assert.equal((await call('cabinet', { action: 'set_members', cabinet_id: 'oak', user_ids: ['anne', 'ben', 'desk', 'solo'], patients_informed: true })).status, 200);
  await agreeToAll({ tables, signIn });
  for (let next = 0; next !== null;) ({ next } = (await call('cabinet', { action: 'attach', cabinet_id: 'oak' })).data);
  const seen = async (name) => (await database.entity(name, ben).list()).map(({ id }) => id).sort();
  assert.deepEqual([await seen('Patient'), await seen('Allergy')], [['his', 'old'], ['a', 'b']]);
});

test('une demande RGPD garde une personne qui peut y répondre, même si le patient refuse le partage', async () => {
  const { signIn, tables, database } = setUp({ User: [anne, ben, desk, boss], Cabinet: [{ id: 'oak', nom: 'Chêne' }], Patient: [patient] }, desk);
  const app = sharePracticeRecords({ auth: { me: async () => desk }, entities: { PatientRightsRequest: database.entity('PatientRightsRequest', desk), Patient: database.entity('Patient', desk) } }).entities;
  await app.PatientRightsRequest.create({ patient_id: 'p', request_type: 'ACCES', received_at: '2026-12-20' });
  signIn(anne);
  assert.equal((await call('cabinet', { action: 'share_patient', patient_id: 'p', shared: false })).status, 200);
  await app.PatientRightsRequest.create({ patient_id: 'p', request_type: 'ACCES', received_at: '2026-12-21' });
  assert.deepEqual(tables.PatientRightsRequest.map((r) => r.cabinet_id), ['oak', 'oak']);
  const [request] = await database.entity('PatientRightsRequest', boss).list();
  await database.entity('PatientRightsRequest', boss).update(request.id, { status: 'REPONDUE' });
});

test('le journal d’un cabinet ne se lit que dans ce cabinet', async () => {
  const { signIn, database, tables } = setUp({ User: PEOPLE, Patient: [patient] }, anne);
  await call('auditLog', { action: 'VIEW_PATIENT', target_entity: 'Patient', target_id: 'p', patient_id: 'p', access_action: 'VIEW' });
  signIn(solo);
  await call('auditLog', { action: 'VIEW_PATIENT', target_entity: 'Patient', target_id: 'x', patient_id: 'x', access_action: 'VIEW' });
  assert.deepEqual(tables.DataAccessLog.map((l) => l.cabinet_id).sort(), ['oak', 'solo']);
  for (const name of ['AuditLog', 'DataAccessLog']) {
    assert.equal((await database.entity(name, boss).list()).length, 1, name);
    for (const who of [...OTHERS, anne, desk]) assert.equal((await database.entity(name, who).list()).length, 0, `${name} lu par ${who.id}`);
  }
});
