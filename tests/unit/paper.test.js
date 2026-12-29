import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPdfLines } from '../../src/components/import/parse/pdfText.js';
import { createPaper, letterhead, plain, say, toneOf, TONES } from '../../src/lib/paper.js';

const from = letterhead({ full_name: 'Dr Tom Peeters', numero_inami: '1 23456 78 003' });
const read = async (doc) => (await readPdfLines(new Uint8Array(doc.output('arraybuffer')))).lines.map(({ text }) => text).join('\n');

test('un long papier continue page après page, sans perdre un mot ni écrire sur le pied de page', async () => {
  const words = Array.from({ length: 1400 }, (_, i) => `mot${i}`);
  const paper = createPaper({ tone: TONES.consultation, title: 'Rapport', from, who: [['Patient', 'Georges Lemaire'], ['Né le', '08/03/1954']], footer: 'Document médical' });
  paper.note('Anamnèse', words.join(' '));
  paper.signature({ doctor: { full_name: 'Tom Peeters' } });
  const doc = paper.finish();
  assert.ok(doc.getNumberOfPages() > 1);
  assert.ok(paper.y < 283, 'la signature reste au-dessus du pied de page');
  const text = await read(doc);
  const found = new Set(text.split(/\s+/));
  assert.deepEqual(words.filter((word) => !found.has(word)), []);
  assert.match(text, /Georges Lemaire/);
  assert.match(text, /Signature et cachet/);
});

test('un long tableau garde toutes ses lignes et ses totaux', async () => {
  const paper = createPaper({ title: 'Facture', from });
  paper.table(['Code', 'Description', 'Total'], Array.from({ length: 90 }, (_, i) => [`1010${i}`, `Prestation ${i}`, '32,00 EUR']), { right: [2] });
  paper.totals([['Total', '2880,00 EUR'], ['Reste dû', '0,00 EUR']]);
  const text = await read(paper.finish());
  for (let i = 0; i < 90; i += 1) assert.match(text, new RegExp(`Prestation ${i}\\b`));
  assert.match(text, /2880,00 EUR/);
});

test('ce que le médecin écrit reste lisible : signes remplacés, jamais effacés', () => {
  assert.equal(plain('TA ≥ 140 → contrôle, 4,5 10⁹/L'), 'TA >= 140 -> contrôle, 4,5 109/L');
  assert.equal(plain('Łukasz Dvořák, cœur, 12 €'), '?ukasz Dvorák, cœur, 12 €');
  assert.equal(plain(null), '');
  assert.equal(say('Patient'), 'Patient');
});

test('une couleur trop claire ne sert jamais au texte', () => {
  assert.equal(toneOf('rouge'), null);
  assert.notDeepEqual(toneOf('#ffee88').ink, [255, 238, 136]);
  assert.deepEqual(toneOf('#1d4e89').ink, [29, 78, 137]);
});
