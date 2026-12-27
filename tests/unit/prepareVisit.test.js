import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chosenFor, prepareVisit, SOURCES } from '../../src/components/visit/prepareVisit.js';

const now = new Date('2026-12-27T09:00:00');
const patient = { id: 'p', birthDate: '1954-03-08', gender: 'male', statut: 'Actif', dmg_au_cabinet: true };
const everything = (records = {}) => ({ ...Object.fromEntries(SOURCES.map(([entity]) => [entity, []])), ...records });
const drug = (nom_produit, duree_traitement) => ({ nom_produit, posologie: '1 matin', duree_traitement });
const full = everything({
  Consultation: [
    { id: 'c2', patient_id: 'p', date_consultation: '2026-12-27T08:50:00', motif: 'Aujourd’hui', statut: 'Terminée' },
    { id: 'c1', patient_id: 'p', date_consultation: '2026-09-10T10:00:00', motif: 'Contrôle', statut: 'Terminée' },
  ],
  LabResult: [
    { id: 'l2', patient_id: 'p', sample_date: '2026-12-01', laboratory_name: 'Labo Essai', results: [{ name: 'HbA1c', value: '8.1', unit: '%', flag: 'high' }, { name: 'eGFR', value: '80', flag: 'normal' }] },
    { id: 'l1', patient_id: 'p', sample_date: '2026-03-01', laboratory_name: 'Labo Essai', read_at: '2026-03-02', results: [] },
  ],
  Prescription: [
    { id: 'o2', patient_id: 'p', date_prescription: '2026-10-10', medicaments: [drug('Metformine 850 mg', '3 mois'), drug('Amoxicilline 1 g', '7 jours')] },
    { id: 'o1', patient_id: 'p', date_prescription: '2026-09-10', medicaments: [drug('Metformine 850 mg', '3 mois'), drug('Bisoprolol 5 mg', '6 mois')] },
  ],
  MedicalHistory: [{ id: 'h', patient_id: 'p', type: 'maladie_chronique', title: 'Diabète de type 2', icd10_code: 'E11', is_active: true }],
  FollowUpTask: [{ id: 't', patient_id: 'p', title: 'Revoir la tension', status: 'PENDING', due_date: '2026-12-20' }],
  Invoice: [{ id: 'f', patient_id: 'p', type: 'PAPER', status: 'SENT', total_amount: 3000, amount_paid: 1000 }],
  VisitQuestionnaire: [{ id: 'q', patient_id: 'p', status: 'rempli', submitted_at: '2026-12-26T18:00:00Z', answers: [] }],
});

test('la visite rassemble ce qui a changé, ce qui finit et ce qui manque', () => {
  const visit = prepareVisit(patient, full, now);
  assert.equal(visit.since, '2026-09-10');
  assert.deepEqual(visit.news.map(({ id, isUnread, abnormal }) => [id, isUnread, abnormal.map((r) => r.name)]), [['labo:l2', true, ['HbA1c']]]);
  assert.deepEqual(visit.renewals.map(({ medicine, until, isSoon }) => [medicine.product_name, until, isSoon]), [['Metformine 850 mg', '2027-01-08', true], ['Bisoprolol 5 mg', '2027-03-09', false]]);
  assert.ok(visit.reminders.some(({ title, isLate }) => title === 'Revoir la tension' && isLate));
  const missing = visit.controls.map(({ label }) => label);
  assert.ok(missing.includes('Cholestérol LDL') && missing.includes('Examen des pieds'));
  assert.ok(!missing.includes('HbA1c') && !missing.includes('eGFR'));
  assert.deepEqual([visit.due, visit.answers.id, visit.unread], [2000, 'q', []]);
});

test('seul ce qui est coché part dans la consultation', () => {
  const visit = prepareVisit(patient, full, now);
  assert.deepEqual(chosenFor(visit, new Set()), { medications: [] }, 'rien n’est coché d’avance');
  const chosen = chosenFor(visit, new Set(['drug:Metformine 850 mg']));
  assert.deepEqual(chosen.medications.map((m) => [m.product_name, m.frequency]), [['Metformine 850 mg', '1 matin']]);
});

test('ce qui n’a pas été lu est dit, jamais pris pour « pas fait »', () => {
  const { LabResult, Vaccination, ...partial } = full;
  const visit = prepareVisit(patient, partial, now);
  assert.deepEqual([visit.controls, visit.unread], [[], ['labo', 'vaccins']]);
  const empty = prepareVisit({ id: 'x', birthDate: '2000-01-01' }, everything(), now);
  assert.deepEqual([empty.since, empty.news, empty.renewals, empty.controls, empty.count], ['', [], [], [], 0]);
});
