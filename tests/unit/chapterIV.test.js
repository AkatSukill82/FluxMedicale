import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { agreementTerm, attested, doctorLists, hasRenewal, limitsNotMet, missingChecks, readParagraph, termMonths, termText, versesFor } from '../../src/components/chapterIV/conditions.js';

const load = (lang) => JSON.parse(fs.readFileSync(new URL(`../../src/data/sam/chapitre4.${lang}.json`, import.meta.url), 'utf8'));
const files = { fr: load('fr'), nl: load('nl') };
const medicines = JSON.parse(fs.readFileSync(new URL('../../src/data/sam/medicaments.json', import.meta.url), 'utf8'));

/** Aussi lancé par GitHub avant d'envoyer une nouvelle liste : ces contrôles restent vrais d'un jour à l'autre. */
test('les conditions officielles sont complètes, dans les deux langues', () => {
  const codes = Object.keys(files.fr.paragraphs);
  assert.ok(codes.length > 400, `${codes.length} paragraphes`);
  assert.deepEqual(Object.keys(medicines.paragraphs).filter((code) => !files.fr.paragraphs[code]), [], 'chaque paragraphe cité par une boîte');
  assert.deepEqual([files.fr.version, files.nl.version, Object.keys(files.nl.paragraphs).length], [medicines.version, medicines.version, codes.length]);
  for (const code of codes) {
    const paragraph = readParagraph(files.fr, code);
    assert.ok(paragraph.title && paragraph.verses.length, code);
    assert.equal(files.nl.paragraphs[code][4].length, paragraph.verses.length, code);
    for (const type of ['N', 'P']) {
      const verses = versesFor(paragraph, type);
      const boxes = new Set(verses.filter((verse) => verse.isBox).map((verse) => verse.id));
      assert.deepEqual(missingChecks(verses, boxes), [], `${code} : tout coché, il ne manque rien`);
      if (!boxes.size) assert.deepEqual(missingChecks(verses, new Set()), [], `${code} : sans case, rien à cocher`);
    }
    doctorLists(paragraph.verses).forEach((list) => assert.ok(paragraph.doctorsOf(list).length > 0, `${code} : médecins de la liste ${list}`));
  }
});

// Un petit paragraphe inventé : une case au choix, une situation sur deux, une prolongation.
const small = {
  date: '2026-12-26', professions: { '003': 'Généraliste', 580: 'Interniste' }, doctors: { 10: ['580'] },
  paragraphs: {
    1: ['Essai', 3, '2026-01-01', 'B', [
      ['Paragraphe 1', 1, 0, 0, 2],
      ['a) Un facteur :', 2, 1, 0, 1, 'N', 0, 0, 0, 0, '10'],
      ['- Diabète.', 3, 2, 1, 0, 'N', '12M', '18Y'],
      ['- Hypertension.', 4, 2, 1, 0, 'N', '6M', 0, '17Y', 'F'],
      ['b) Un schéma :', 5, 1, 0, 1],
      ['1. Moins de 40 kg.', 6, 5, 0, 1],
      ['- Induction.', 7, 6, 1, 0, 'N', '14W'],
      ['- Entretien.', 8, 6, 1, 0, 'P', '5Y'],
      ['2. Plus de 40 kg.', 9, 5, 0, 1],
      ['- Induction.', 10, 9, 1, 0, 'N'],
      ['c) Texte.', 11, 1],
      ['d) Prolongation.', 12, 1, 0, 0, 'P'],
      ['suite', 13, 12],
    ], [[2, 3819, 'Première demande', 'Annexe A']]],
  },
};

test('première demande ou prolongation : seulement les phrases concernées', () => {
  const paragraph = readParagraph(small, '1');
  const ids = (type) => versesFor(paragraph, type).map((verse) => verse.id);
  assert.deepEqual(ids('N'), [1, 2, 3, 4, 5, 6, 7, 9, 10, 11]);
  assert.deepEqual(ids('P'), [1, 5, 6, 8, 9, 11, 12, 13], 'ce qui dépend d’une phrase la suit');
  assert.equal(hasRenewal(paragraph), true);
  assert.deepEqual(paragraph.verses.map((verse) => verse.level), [0, 1, 2, 2, 1, 2, 3, 3, 2, 3, 1, 1, 2]);
  assert.equal(readParagraph(small, 'constructor'), null);
});

test('les cases qui manquent sont montrées au bon endroit', () => {
  const verses = versesFor(readParagraph(small, '1'), 'N');
  const missing = (...ids) => missingChecks(verses, new Set(ids)).map(({ verse, count, needed }) => [verse.id, count, needed]);
  assert.deepEqual(missing(), [[2, 0, 1], [5, 0, 1]]);
  assert.deepEqual(missing(3), [[5, 0, 1]]);
  assert.deepEqual(missing(3, 7), [], 'un seul des deux schémas suffit');
  assert.deepEqual(missing(4, 10), []);
});

test('durée, âge, sexe et médecins viennent de ce qui est coché', () => {
  const paragraph = readParagraph(small, '1', 'nl');
  const verses = versesFor(paragraph, 'N');
  assert.equal(termText(agreementTerm(verses, new Set([3, 4]))), '12 mois');
  assert.equal(termText(agreementTerm(verses, new Set([7]))), '14 semaines');
  assert.deepEqual([termMonths({ quantity: 14, unit: 'W' }), termMonths({ quantity: 3, unit: 'D' }), termMonths({ quantity: 5, unit: 'Y' })], [3, 1, 60]);
  assert.equal(agreementTerm(verses, new Set()), null);
  const limits = (ids, patient) => limitsNotMet(verses, new Set(ids), patient).map(({ kind }) => kind);
  assert.deepEqual(limits([3], { years: 17.9, sex: 'F' }), ['minAge']);
  assert.deepEqual(limits([3], { years: 18, sex: 'F' }), []);
  assert.deepEqual(limits([4], { years: 17.9, sex: 'M' }), ['sex']);
  assert.deepEqual(limits([4], { years: 18, sex: 'F' }), ['maxAge']);
  assert.deepEqual(limits([3, 4], { years: null, sex: null }), [], 'âge ou sexe inconnu : rien n’est affirmé');
  assert.deepEqual([doctorLists(verses), paragraph.doctorsOf('10')], [['10'], ['Interniste']]);
  assert.deepEqual([paragraph.allows('10', '1-23456-78-580'), paragraph.allows('10', '12345678003')], [true, false]);
  assert.match(paragraph.forms[0].url, /^https:\/\/webappsa\.riziv-inami\.fgov\.be\/ssp\/nl\/.*=3819$/);
});

test('le médecin atteste les phrases cochées, mot pour mot', () => {
  const verses = versesFor(readParagraph(small, '1'), 'N');
  assert.deepEqual(attested(verses, new Set([3, 7, 4])), [
    { heading: 'a) Un facteur :', texts: ['- Diabète.', '- Hypertension.'] },
    { heading: '1. Moins de 40 kg.', texts: ['- Induction.'] },
  ]);
});
