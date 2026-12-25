import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupHistory } from '../../src/components/patients/historyTypes.js';
import { mergeNotes } from '../../src/components/patients/mergeNotes.js';

test('deux médecins écrivent dans les mêmes notes : rien ne se perd', () => {
  assert.equal(mergeNotes('a', 'a', 'a\nb'), 'a\nb', 'personne d’autre n’a écrit');
  assert.equal(mergeNotes('a', 'a\nc', 'a'), 'a\nc', 'je n’ai rien changé');
  assert.equal(mergeNotes('a', 'a\nc', 'a\nb'), 'a\nc\nb');
  assert.equal(mergeNotes('', 'Diabète', 'Sourd à gauche'), 'Diabète\nSourd à gauche');
  assert.equal(mergeNotes('a\nb', 'a\nb\nc', 'a changé\nb'), 'a\nb\nc\na changé', 'ma ligne corrigée suit');
  assert.equal(mergeNotes('a', '', 'a\nb'), 'b', 'effacé par l’autre : seul mon ajout reste');
  assert.equal(mergeNotes('a', 'b', 'b'), 'b', 'le même texte, une seule fois');
});

test('les antécédents se rangent par genre, sans doublon ni allergie', () => {
  const groups = groupHistory([
    { type: 'chirurgie', title: 'Appendicectomie', date_onset: '1998-04-02' },
    { type: 'maladie_chronique', title: 'Asthme' }, { type: 'maladie_chronique', title: 'Asthme' },
    { type: 'maladie_chronique', title: 'Goutte', is_active: false },
    { type: 'maladie_chronique', title: 'Retiré', deleted_at: '2026-01-01' },
    { type: 'allergie', title: 'Latex' },
    { type: 'antecedent_familial', title: 'Infarctus', family_member: 'pere' },
  ]);
  assert.deepEqual(groups.map(({ label, items }) => [label, items.map(({ title, detail }) => `${title}/${detail}`)]), [
    ['Maladies chroniques', ['Asthme/']], ['Opérations', ['Appendicectomie/1998']], ['Famille', ['Infarctus/Père']],
  ]);
});
