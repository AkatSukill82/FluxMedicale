import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askRecord, excerptOf, searchEntries } from '../../src/components/patients/record/askRecord.js';
import { buildEntries, textOf } from '../../src/components/patients/record/entries.js';
import { readDate } from '../../src/components/patients/record/readDate.js';

const TODAY = new Date(2026, 11, 25);
const read = (text) => { const date = readDate(text, TODAY); return date && [date.kind, date.start]; };

const entries = buildEntries({
  consultations: [
    { id: 'c1', date_consultation: '1998-12-16T10:00:00', motif: 'Entorse', diagnostic: 'Entorse de la cheville', prescriptions: 'Attelle 3 semaines', medecin_email: 'a@x.be' },
    { id: 'c2', date_consultation: '2026-12-04T09:00:00', motif: 'Contrôle tension', anamnese: 'Oublie le comprimé du soir' },
    { id: 'c3', date_consultation: '2024-05-02T09:00:00', motif: 'Genou gauche', prescriptions: 'Kiné 9 séances' },
  ],
  reports: [{ id: 'l1', sample_date: '2026-11-30', laboratory_name: 'Labo Namur', results: [{ name: 'HbA1c', value: '7,6', unit: '%' }] }],
  prescriptions: [{ id: 'p1', date_prescription: '2024-05-02T09:30:00', medicaments: [{ nom_produit: 'Apixaban 5 mg', posologie: '1 matin et soir' }] }],
  documents: [{ id: 'd1', created_date: '2025-01-10T08:00:00', title: 'Lettre au cardiologue', content_html: '<p>Fibrillation&nbsp;stable</p><p>Merci</p>' }],
});
const ids = (list) => list.map((entry) => entry.record.id);
const ask = (question) => askRecord(question, entries, [{ name: 'Poids' }, { name: 'HbA1c' }], TODAY);

test('une date se lit comme on l’écrit, en trois langues', () => {
  for (const text of ['16/12/1998', '16-12-98', '16.12.1998', '1998-12-16', 'le 16 décembre 1998', '16 dec. 1998', 'op 16 december 1998', 'on 16th of December 1998', 'December 16, 1998']) {
    assert.deepEqual(read(text), ['day', '1998-12-16'], text);
  }
  assert.deepEqual(read('1er mars 2020'), ['day', '2020-03-01']);
  assert.deepEqual(read('en décembre 1998'), ['month', '1998-12']);
  assert.deepEqual(read('12/1998'), ['month', '1998-12']);
  assert.deepEqual(read('en 1998'), ['year', '1998']);
  assert.deepEqual(read('le 16 décembre'), ['yearly', '-12-16']);
  assert.deepEqual(read('hier'), ['day', '2026-12-24']);
  assert.deepEqual(read('gisteren'), ['day', '2026-12-24']);
  assert.deepEqual(read("l'année dernière"), ['year', '2025']);
  assert.deepEqual(read('le mois passé'), ['month', '2026-11']);
  for (const text of ['31/02/2020', 'apixaban 5 mg', 'paracétamol 1000', 'tension']) assert.equal(read(text), null, text);
});

test('tout se range du plus récent au plus ancien', () => {
  assert.deepEqual(ids(entries), ['c2', 'l1', 'd1', 'p1', 'c3', 'c1']);
  assert.equal(entries[1].day, '2026-11-30', 'une date sans heure ne change pas de jour');
  assert.equal(textOf('<style>p{}</style><p>Un&nbsp;&amp;&nbsp;deux</p><p>trois</p>'), 'Un & deux\ntrois');
});

test('le filtre cherche chaque mot, et la date', () => {
  assert.deepEqual(ids(searchEntries(entries, 'kine', TODAY)), ['c3']);
  assert.deepEqual(ids(searchEntries(entries, '2 mai 2024', TODAY)), ['p1', 'c3']);
  assert.deepEqual(ids(searchEntries(entries, 'genou 2024', TODAY)), ['c3']);
  assert.deepEqual(ids(searchEntries(entries, 'fibrillation', TODAY)), ['d1']);
  assert.equal(searchEntries(entries, '', TODAY).length, entries.length);
});

test('l’assistant retrouve ce qui est noté à une date', () => {
  for (const question of ["rafraîchis-moi la mémoire, qu'est-ce que je lui ai noté le 16 décembre 1998 ?", 'Wat heb ik genoteerd op 16 december 1998?', 'What did I write on 16 December 1998?']) {
    const answer = ask(question);
    assert.deepEqual([answer.type, ids(answer.entries)], ['date', ['c1']], question);
  }
  const none = ask('Et le 3 janvier 2025 ?');
  assert.deepEqual([none.type, none.entries.length, ids(none.near)], ['date', 0, ['d1', 'p1']], 'les dates les plus proches sont proposées');
  assert.deepEqual(ids(ask('ordonnance du 2 mai 2024').entries), ['p1']);
  assert.deepEqual(ids(ask('les consultations de 2024').entries), ['c3']);
});

test('l’assistant retrouve un mot, un dernier résultat, une mesure ou un fait', () => {
  assert.deepEqual(ids(ask('Il a déjà eu mal aux genoux ?').entries), ['c3']);
  assert.deepEqual(ids(ask('Quand ai-je prescrit la kiné ?').entries), ['c3'], 'le mot compte plus que le genre de fiche');
  const first = ask("Depuis quand prend-il de l'apixaban ?");
  assert.deepEqual([first.isFirst, ids(first.entries)], [true, ['p1']]);
  assert.deepEqual(ids(ask('dernière prise de sang').entries), ['l1']);
  assert.deepEqual(ids(ask('laatste raadpleging').entries), ['c2']);
  assert.equal(ask('Quel était son poids ?').measure.name, 'Poids');
  assert.equal(ask('HbA1c ?').measure.name, 'HbA1c');
  assert.equal(ask('A-t-il des allergies ?').fact, 'allergies');
  assert.equal(ask('Quels médicaments prend-il ?').fact, 'traitement');
  assert.equal(ask('Which vaccines?').fact, 'vaccins');
  assert.deepEqual(ask('zona').entries, []);
  assert.equal(ask('bonjour toi ?').type, 'mots');
  assert.equal(ask('qui ?').type, 'vide');
  assert.equal(excerptOf(entries.find((e) => e.record.id === 'c2'), ['comprime']).text, 'Oublie le comprimé du soir');
});

test('l’assistant ne conseille jamais un traitement', () => {
  for (const question of ['Quel médicament devrais-je lui donner ?', 'Que prescrire pour sa toux ?', 'Quel antibiotique faut-il ?', 'Dois-je augmenter la dose ?', 'Je peux arrêter le bisoprolol ?', 'Que me conseillez-vous ?',
    'Welk geneesmiddel moet ik geven?', 'Moet ik de dosis verhogen?', 'Which drug should I prescribe?', 'Should I stop apixaban?', "Qu'est-ce qu'il a ?"]) {
    assert.equal(ask(question).type, 'refus', question);
  }
  for (const question of ['Quel médicament lui ai-je prescrit en 2024 ?', "Qu'est-ce que je lui ai conseillé pour le genou ?", 'What did I prescribe in 2024?', "Qu'est-ce qu'il a eu en 1998 ?"]) {
    assert.notEqual(ask(question).type, 'refus', question);
  }
});
