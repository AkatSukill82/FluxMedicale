import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { ageInDays, createSamBase, isNewerList } from '../../src/components/medications/samBase.js';
import { realCnk } from '../../src/components/medications/inventedCnk.js';

/** Aussi lancé par GitHub avant d'envoyer une nouvelle liste : ces contrôles restent vrais d'un jour à l'autre. */
const list = JSON.parse(fs.readFileSync(new URL('../../src/data/sam/medicaments.json', import.meta.url), 'utf8'));
const base = createSamBase(list);
const packs = list.products.flatMap((product) => product[6]);
const share = (count) => count / packs.length;

test('la liste officielle est complète et cohérente', () => {
  assert.match(list.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Number.isInteger(list.version) && list.version >= 13196);
  assert.ok(packs.length > 8000, `${packs.length} boîtes`);
  assert.equal(new Set(packs.map(([cnk]) => cnk)).size, packs.length, 'un code CNK par boîte');
  assert.deepEqual(packs.filter(([cnk, fr, nl]) => !/^\d{7}$/.test(cnk) || !fr || !nl), []);
  assert.deepEqual(packs.filter(([cnk]) => !realCnk(cnk)).map(([cnk]) => cnk), [], 'aucun code inventé n’existe pour de vrai');
  const codes = (name) => new Set(Object.keys(list[name]));
  const [substances, forms, companies] = ['substances', 'forms', 'companies'].map(codes);
  assert.deepEqual(list.products.filter(([s, f, , c]) => (s && !substances.has(String(s))) || (f && !forms.has(String(f))) || (c && !companies.has(String(c)))), []);
  assert.ok(share(packs.filter((pack) => pack[4] > 0).length) > 0.5, 'plus d’une boîte sur deux a un prix');
  assert.ok(share(packs.filter((pack) => pack[8].length > 0).length) > 0.3, 'des boîtes remboursées');
  const wrong = packs.filter(([, , , , price, , , , terms]) => terms.some(([, , bim, normal]) => bim > normal || (price && normal > price)));
  assert.ok(wrong.length < 20, `${wrong.length} parts du patient plus hautes que le prix`);
});

test('la recherche trouve ce que tape un médecin', () => {
  const names = (query) => base.search(query).results.map((med) => med.product_name).join('\n');
  assert.match(names('dafalgan 1g'), /^Dafalgan/);
  assert.match(names('amoxiciline 500'), /amoxicill/i);
  assert.match(names('asaflow 80'), /^Asaflow 80 mg/);
  assert.match(base.search('paracetamol').results[0].substance_name, /^paracétamol$/);
  assert.doesNotMatch(base.search('eliquis 5').results[0].product_name, /\(/, 'la boîte belge avant les boîtes importées');
  const [first] = base.search('Asaflow').results;
  assert.deepEqual(base.search(first.cnk).results.map((med) => med.cnk), [first.cnk]);
  assert.equal(first.dci, 'acide acétylsalicylique');
  assert.equal(base.search('B').total, 0);
  assert.equal(base.search('zzyzx').total, 0);
  const many = base.search('paracetamol', 5);
  assert.ok(many.total > 5 && many.results.length === 5);
});

const product = (substance, name, group, ...rows) => [substance, 'f1', ['20', 'mg'], 'c1', 'C10AA07', group, rows.map(([cnk, size, price, terms = [], extra = {}]) => (
  [cnk, `${name} ${size}`, `${name} ${size}`, size, price, `${cnk}-01`, Number(cnk), extra.hospital ? 1 : 0, terms, extra.shortage || 0, extra.end || '']))];
const small = {
  date: '2026-12-20', version: 1,
  substances: { m1: ['rosuvastatine', 'rosuvastatine'], m2: ['apixaban', 'apixaban'] }, forms: { f1: ['comprimé', 'tablet'] }, companies: { c1: 'Firme' },
  impacts: { autre: ['Prescrire autre chose', 'Iets anders voorschrijven'] }, paragraphs: { 6660000: ['Fibrillation auriculaire', 'Voorkamerfibrillatie'] },
  products: [
    product('m1', 'Cresta 20 mg', 7, ['1000001', '98', 2366, [['I', 'C', 1050, 1219, []]]], ['1000002', '28', 1100, [['I', 'C', 300, 400, []]]]),
    product('m1', 'Rosu EG 20 mg', 7, ['1000003', '98', 1500, [['I', 'C', 500, 700, []]]]),
    product('m1', 'Rosu Rupture 20 mg', 7, ['1000004', '98', 1400, [['I', 'C', 300, 500, []]], { shortage: ['2026-12-01', '2027-01-15', 'autre'] }]),
    product('m1', 'Rosu Hôpital 20 mg', 7, ['1000005', '98', 1400, [['I', 'C', 200, 300, []]], { hospital: true }]),
    product('m2', 'Elika 20 mg', 0, ['1000006', '56', 5759, [['IV', 'B', 843, 1280, ['6660000']]]]),
  ],
};

test('l’équivalent moins cher : même taille de boîte, en vente, jamais en rupture ni à l’hôpital', () => {
  const sam = createSamBase(small);
  const cheaper = sam.cheaper('1000001');
  assert.deepEqual([cheaper.cnk, cheaper.saving], ['1000003', 519]);
  assert.equal(sam.cheaper('1000003'), null);
  assert.equal(sam.cheaper('1000002'), null, 'aucune autre boîte de 28');
  assert.equal(sam.cheaper('1000006'), null);
  assert.equal(sam.cheaper('9999999'), null);
});

test('fiche d’une boîte : rupture, Chapitre IV, et les boîtes à éviter en dernier', () => {
  const sam = createSamBase(small);
  assert.deepEqual(sam.byCnk('1000004').shortage, { since: '2026-12-01', until: '2027-01-15', advice: 'Prescrire autre chose' });
  assert.deepEqual(sam.byCnk('1000006').chapter_iv, { required: true, paragraphs: [{ code: '6660000', title: 'Fibrillation auriculaire' }] });
  assert.equal(sam.byCnk('1000001').chapter_iv, null);
  assert.equal(sam.byCnk(undefined), null);
  assert.deepEqual(sam.search('rosu 20mg').results.map((med) => med.cnk), ['1000003', '1000002', '1000001', '1000004', '1000005']);
});

test('une liste reçue ne remplace celle de l’app que si elle est plus récente et entière', () => {
  const newer = { ...small, version: 2 };
  assert.equal(isNewerList(newer, small), true);
  assert.equal(isNewerList(small, small), false);
  assert.equal(isNewerList({ ...newer, products: newer.products.slice(0, 2) }, small), false);
  assert.equal(isNewerList({ ...newer, paragraphs: undefined }, small), false);
  assert.equal(isNewerList(null, small), false);
  assert.equal(ageInDays('2026-12-20', Date.parse('2026-12-24T10:00:00Z')), 4);
});

test('un code CNK inventé par les anciennes versions ne ressort plus', () => {
  assert.equal(realCnk('0000123'), undefined);
  assert.equal(realCnk(' 0039347 '), '0039347');
  assert.equal(realCnk(undefined), undefined);
});
