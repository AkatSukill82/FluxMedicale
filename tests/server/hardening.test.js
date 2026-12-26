import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, DOCTOR, setUp, stopClock } from '../support/server.js';
import { code } from '../support/totp.js';

const person = (id, role, home) => ({ id, email: `${id}@test.be`, full_name: id, role, ...(home && { cabinet_id: home, cabinet_membre: 'oui' }) });
const anne = person('anne', 'editor', 'oak');
const ben = person('ben', 'editor', 'oak');
const eva = person('eva', 'editor', 'elm');
const solo = person('solo', 'editor');
const stranger = person('stranger', 'user');
const PEOPLE = [anne, ben, eva, solo, stranger];
const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', ...fields });
const refused = (promise) => assert.rejects(promise, { status: 403 });

test('une attestation au nom du patient d’un autre cabinet n’apprend rien de lui', async () => {
  const patient = by(anne, 'p', { cabinet_id: 'oak', name: [{ family: 'Test' }], mutuelle: 'Mutuelle secrète', birthDate: '1980-01-01' });
  const { database, tables } = setUp({
    User: PEOPLE, Patient: [patient], Assurabilite: [by(anne, 'c', { cabinet_id: 'oak', patient_id: 'p', bim_status: true, last_checked_at: '2026-01-02T00:00:00Z' })],
    Invoice: [by(eva, 'i', {
      cabinet_id: 'elm', medecin_id: 'eva', patient_id: 'p', status: 'PENDING', type: 'EFACT', invoice_date: '2026-12-20', total_amount: 100, amount_paid: 0,
      invoice_lines: [{ nomenclature_code: '101076', unit_price: 100, quantity: 1 }],
    })],
  }, eva);
  const { data } = await call('secretariat', { action: 'send', invoice_ids: ['i'] });
  const seen = JSON.stringify([data, await database.entity('InvoiceBatch', eva).list(), await database.entity('Invoice', eva).list()]);
  assert.doesNotMatch(seen, /secrète|BIM/);
  assert.equal(tables.Patient.length, 1);
});

test('un rendez-vous ou une absence ne se glisse pas dans l’agenda d’un médecin d’ailleurs', async () => {
  const visit = { medecin_assigne: eva.email, date: '2026-12-28', heure_debut: '08:00', heure_fin: '18:00', statut: 'Planifié', type_consultation: 'Consultation' };
  const block = { medecin_email: eva.email, type: 'Bloque', start_time: '2026-12-28T06:00:00Z', end_time: '2026-12-28T20:00:00Z' };
  const { database } = setUp({ User: PEOPLE });
  const [visits, blocks] = ['RendezVous', 'CalendarSlot'].map((name) => database.entity(name, eva));
  const mine = await visits.create({ ...visit, cabinet_id: '' });
  const away = await blocks.create({ ...block, cabinet_id: '' });
  await refused(visits.update(mine.id, { medecin_assigne: anne.email }));
  await refused(blocks.update(away.id, { medecin_email: anne.email }));
  await visits.update(mine.id, { motif: 'Contrôle', heure_debut: '09:00' });

  const shared = await database.entity('RendezVous', anne).create({ ...visit, medecin_assigne: anne.email, cabinet_id: 'oak' });
  assert.equal((await database.entity('RendezVous', ben).update(shared.id, { medecin_assigne: ben.email })).medecin_assigne, ben.email, 'au sein du cabinet, on se passe un patient');
});

test('chercher des refus de partage laisse une trace et s’arrête à un plafond', async (t) => {
  const clock = stopClock(t, '2026-12-24T09:00:00Z');
  const number = (n) => { const base = `850314${String(n).padStart(3, '0')}`; return base + String(97 - (Number(base) % 97)).padStart(2, '0'); };
  const many = Array.from({ length: 500 }, (_, i) => number(i + 1));
  const { tables } = setUp({ User: PEOPLE }, ben);
  const check = async (numbers) => (await call('patientLookup', { action: 'sharing_refusals', numbers })).status;
  assert.deepEqual(await Promise.all([check([many[0]]), check([many[1]])]), [200, 200]);
  for (let i = 0; i < 39; i += 1) assert.equal(await check(many), 200);
  assert.equal(await check(many), 429);
  const lines = tables.AuditLog.filter(({ action }) => action === 'SERVER_SHARING_REFUSALS_CHECKED');
  assert.equal(lines.reduce((sum, { details }) => sum + JSON.parse(details).numeros, 0), 19_502);
  assert.ok(lines.length <= 2 && lines.every((line) => line.user_email === ben.email && line.cabinet_id === 'oak'));
  assert.doesNotMatch(JSON.stringify(lines), /850314/, 'aucun numéro dans le registre');
  clock.setTime('2026-12-25T09:00:01Z');
  assert.equal(await check(many), 200);
});

test('un compte sans cabinet ne remplit ni le registre, ni la liste des pannes', async () => {
  const { tables, signIn } = setUp({ User: PEOPLE }, stranger);
  assert.equal((await call('auditLog', { action: 'EXPORT', patient_ids: ['p'] })).data.written, 0);
  assert.equal(tables.AuditLog.length + tables.DataAccessLog.length, 0);
  const report = async (page) => (await call('errorJournal', { page, what: 'POST Invoice', code: '500' })).status;
  const pages = Array.from({ length: 11 }, (_, i) => `Page${String.fromCharCode(65 + i)}`);
  const answers = [];
  for (const page of pages) answers.push(await report(page));
  assert.deepEqual([answers.filter((status) => status === 200).length, answers.at(-1)], [10, 429]);
  signIn(anne);
  assert.equal(await report('Agenda'), 200, 'une vraie panne passe encore');
});

test('le même code envoyé trois fois au même instant n’ouvre qu’une fois', async (t) => {
  const clock = stopClock(t, '2026-12-23T10:00:00Z');
  setUp();
  const mfa = (action, fields) => call('mfa', { action, ...fields });
  const { data: { secret } } = await mfa('enroll_start');
  const { data: { backup_codes: [backup] } } = await mfa('enroll_confirm', { code: code(secret) });
  const accepted = async (action, value) => (await Promise.all([1, 2, 3].map(() => mfa(action, { code: value })))).filter(({ data }) => data.valid).length;
  clock.setTime('2026-12-23T10:02:00Z');
  assert.equal(await accepted('verify', code(secret)), 1);
  assert.equal(await accepted('verify_backup_code', backup), 1);
  clock.setTime('2026-12-23T10:20:00Z');
  assert.equal((await mfa('verify', { code: code(secret) })).data.valid, true, 'le code suivant marche');
});

test('un facteur enregistré avant ce comptage s’ouvre toujours', async (t) => {
  const clock = stopClock(t, '2026-12-23T10:00:00Z');
  const { tables } = setUp();
  const { data: { secret } } = await call('mfa', { action: 'enroll_start' });
  await call('mfa', { action: 'enroll_confirm', code: code(secret) });
  delete tables.MFADevice[0].codes_used;
  clock.setTime('2026-12-23T10:02:00Z');
  assert.equal((await call('mfa', { action: 'verify', code: code(secret) })).data.valid, true);
});

test('des codes faux à répétition préviennent la personne, une fois par jour', async (t) => {
  const clock = stopClock(t, '2026-12-23T10:00:00Z');
  const { tables } = setUp();
  const { data: { secret } } = await call('mfa', { action: 'enroll_start' });
  await call('mfa', { action: 'enroll_confirm', code: code(secret) });
  for (const minute of ['10:05', '10:35', '11:05']) {
    clock.setTime(`2026-12-23T${minute}:00Z`);
    for (let i = 0; i < 6; i += 1) await call('mfa', { action: 'verify', code: '000000' });
  }
  assert.deepEqual(tables.Notification.filter(({ title }) => title.includes('codes faux')).map((n) => [n.recipient_email, n.link]), [[DOCTOR.email, 'Securite']]);
});

test('la reprise des anciennes fiches ne relie pas une note au patient d’un autre cabinet', async () => {
  const { tables } = setUp({
    User: [DOCTOR, ...PEOPLE], Patient: [by(anne, 'p', { cabinet_id: 'oak' })],
    Allergy: [
      by(eva, 'forged', { cabinet_id: '', patient_id: 'p', allergen: 'Test' }),
      by(ben, 'colleague', { cabinet_id: 'oak', patient_id: 'p', allergen: 'Test' }),
      by(solo, 'old', { patient_id: 'p', allergen: 'Test' }),
    ],
  });
  await call('notificationScheduler', {});
  assert.deepEqual(Object.fromEntries(tables.Allergy.map(({ id, dossier_medecin }) => [id, dossier_medecin])), { forged: undefined, colleague: anne.email, old: anne.email });
});
