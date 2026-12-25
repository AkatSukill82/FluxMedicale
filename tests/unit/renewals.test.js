import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextAppointment, reasonOf } from '../../src/components/consultation/appointments.js';
import { nextGap, templateGaps } from '../../src/components/consultation/templateGaps.js';
import { addDrug, addDrugs, usualDrugs } from '../../src/components/medications/medicationList.js';
import { renewableMedicines, renewalUpdates, withoutRenewed } from '../../src/components/prescriptions/renewals.js';

const now = new Date('2026-12-25T10:00:00');
const medicine = (nom_produit, posologie, duree_traitement) => ({ nom_produit, posologie, duree_traitement });
const names = (list) => list.map((m) => m.product_name);

test('« Renouveler » reprend le traitement de fond avec sa dernière posologie, pas les cures courtes', () => {
  const prescriptions = [
    { id: 'new', date_prescription: '2026-12-20', medicaments: [medicine('Bisoprolol 5 mg', '1x/jour', '3 mois'), medicine('Amoxicilline 500 mg', '3x/jour', '7 jours')] },
    { id: 'old', date_prescription: '2026-11-01', medicaments: [medicine('BISOPROLOL 5 mg', '2x/jour', '3 mois'), medicine('Apixaban 5 mg', '2x/jour', 'à vie')] },
    { id: 'stopped', date_prescription: '2026-12-01', tracking_status: 'DISCONTINUED', medicaments: [medicine('Tramadol 50 mg', '3x/jour', '3 mois')] },
    { id: 'cancelled', date_prescription: '2026-12-01', statut_recip_e: 'Annulé', medicaments: [medicine('Xarelto 20 mg', '1x/jour', '3 mois')] },
  ];
  const found = renewableMedicines(prescriptions, now);
  assert.deepEqual(names(found), ['Bisoprolol 5 mg', 'Apixaban 5 mg']);
  assert.equal(found[0].frequency, '1x/jour', 'la dernière posologie, pas l’ancienne');
});

test('une ordonnance récurrente épuisée ou terminée demande une nouvelle décision', () => {
  const recurring = { id: 'r', date_prescription: '2026-06-01', is_recurring: true, recurring_frequency: 'quarterly', medicaments: [medicine('Metformine 850 mg', '2x/jour', '1 mois')] };
  assert.equal(renewableMedicines([recurring], now).length, 1);
  assert.equal(renewableMedicines([{ ...recurring, max_renewals: 2, renewal_count: 2 }], now).length, 0);
  assert.equal(renewableMedicines([{ ...recurring, recurring_end_date: '2026-12-01' }], now).length, 0);
});

test('l’échéance n’avance que si toute l’ordonnance récurrente a été represcrite', () => {
  const recurring = {
    id: 'r', date_prescription: '2026-10-01', is_recurring: true, recurring_frequency: 'quarterly', renewal_count: 1,
    medicaments: [medicine('Metformine 850 mg', '2x/jour', '1 mois'), medicine('Bisoprolol 5 mg', '1x/jour', '1 mois')],
  };
  const list = addDrugs([], renewableMedicines([recurring], now));
  assert.deepEqual(renewalUpdates(list, now), [{ id: 'r', changes: { renewal_count: 2, next_renewal_date: '2027-03-25', renewal_reminder_sent: false } }]);
  assert.deepEqual(renewalUpdates(list.slice(1), now), [], 'un médicament retiré : elle reste à renouveler');
  assert.deepEqual(renewalUpdates(addDrugs([], [{ product_name: 'Aspirine' }]), now), []);
});

test('un médicament renouvelé n’est pas un doublon de lui-même, un autre reste contrôlé', () => {
  const current = [{ nom_produit: 'Bisoprolol 5 mg' }, { nom_produit: 'Emconcor 5 mg' }];
  assert.deepEqual(withoutRenewed(current, [{ product_name: 'Bisoprolol 5 mg', source: 'renewal' }]), [current[1]]);
  assert.deepEqual(withoutRenewed(['Bisoprolol 2,5 mg, 1 le matin', 'Bisoprolol 10 mg, 1 le soir'], [{ product_name: 'Bisoprolol 2,5 mg', source: 'renewal' }]),
    ['Bisoprolol 10 mg, 1 le soir'], 'écrit avec sa posologie : le même ; une autre dose : à vérifier');
  assert.deepEqual(withoutRenewed(current, [{ product_name: 'Bisoprolol 5 mg', source: 'sam_v2' }]), current, 'ajouté à la main : à vérifier');
});

test('mes médicaments habituels : les plus prescrits, avec ma dernière posologie', () => {
  const rx = (id, ...medicaments) => ({ id, medicaments });
  const drugs = usualDrugs([
    rx('3', medicine('Paracétamol 1 g', '3x/jour', '5 jours')),
    rx('2', medicine('Ibuprofène 400 mg', '2x/jour', '3 jours')),
    rx('1', medicine('paracetamol 1 g', '4x/jour', '10 jours')),
    { ...rx('0', medicine('Annulé 1 mg', '1x/jour', '1 jour')), statut_recip_e: 'Annulé' },
  ]);
  assert.deepEqual(names(drugs), ['Paracétamol 1 g', 'Ibuprofène 400 mg']);
  assert.equal(drugs[0].frequency, '3x/jour');
});

test('une posologie ne vient que du médecin, jamais d’un catalogue', () => {
  const [found] = addDrug([], { product_name: 'Test 500', strength: 500, unit: 'mg', frequency: '9x/jour', duration: '99 jours', source: 'sam_v2' });
  assert.deepEqual([found.frequency, found.duration, found.dosage_prescribed], ['', '', '500mg']);
  const [usual] = addDrug([], { product_name: 'Test 500', frequency: '1x/jour', duration: '5 jours', source: 'usual' });
  assert.deepEqual([usual.frequency, usual.duration], ['1x/jour', '5 jours']);
  assert.equal(addDrug([usual], { product_name: 'TEST 500' }).length, 1, 'sans doublon');
});

test('patient suivant : celui qui attend, sinon le prochain ; un absent ne bloque pas', () => {
  const rdv = (id, heure_debut, fields) => ({ id, patient_id: id, heure_debut, heure_fin: heure_debut.replace(':00', ':20'), statut: 'Confirmé', medecin_assigne: 'tom', ...fields });
  const next = (list) => nextAppointment(list, { doctorEmail: 'tom', patientId: 'me', time: '10:30' })?.id;
  const day = [rdv('late', '14:00'), rdv('missed', '09:00'), rdv('soon', '11:00'), rdv('me', '10:00'), rdv('other', '10:45', { medecin_assigne: 'claire' })];
  assert.equal(next(day), 'soon');
  assert.equal(next([...day, rdv('here', '12:00', { arrive_a: '2026-12-25T10:20:00Z' })]), 'here');
  assert.equal(next([rdv('done', '11:00', { statut: 'Terminé' }), rdv('off', '11:20', { statut: 'Annulé' }), { ...rdv('free', '11:40'), patient_id: '' }]), undefined);
});

test('le motif du rendez-vous est repris, pas celui d’un rendez-vous annulé ou d’un confrère', () => {
  assert.equal(reasonOf([
    { heure_debut: '08:00', motif: 'Annulé', statut: 'Annulé', medecin_assigne: 'tom' },
    { heure_debut: '08:30', motif: 'Pour Claire', statut: 'Confirmé', medecin_assigne: 'claire' },
    { heure_debut: '10:00', motif: ' Tension ', statut: 'Confirmé', medecin_assigne: 'tom' },
  ], 'tom'), 'Tension');
  assert.equal(reasonOf([], 'tom'), '');
});

test('Tab va d’un champ à remplir au suivant', () => {
  const text = 'Peau : [aspect], taille [mm] mm. [Proposé par une IA, à vérifier]';
  const first = nextGap(text);
  assert.equal(text.slice(first.start, first.end), '[aspect]');
  assert.equal(text.slice(nextGap(text, first.end).start, nextGap(text, first.end).end), '[mm]');
  assert.equal(nextGap(text, 30), null, 'la mention d’IA n’est pas un champ');
  assert.deepEqual(templateGaps({ a: text, b: '[mm]' }), ['[aspect]', '[mm]']);
});
