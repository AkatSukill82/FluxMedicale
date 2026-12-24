import assert from 'node:assert/strict';
import { test } from 'node:test';
import { columnName, dateSerial, sheetNames, tableSheet, writeXlsx, xmlText } from '../../src/lib/xlsx.js';
import { readXlsx } from '../support/xlsx.js';

const createdAt = new Date(2026, 11, 24, 10);
const columns = [{ header: 'Date', type: 'date' }, { header: 'Nom' }, { header: 'Montant', type: 'money', total: true }];

test('nom des colonnes', () => {
  assert.deepEqual([0, 25, 26, 51, 52, 701, 702].map(columnName), ['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
});

test('jour d’Excel', () => {
  assert.equal(dateSerial('2026-12-24'), 46380);
  assert.equal(dateSerial('2024-02-29'), 45351);
  assert.equal(dateSerial('2026-12-24T23:30:00.000Z'), 46380);
  for (const wrong of ['', null, undefined, '2026-02-30', '2026-13-01', '24/12/2026', '1850-01-01']) assert.equal(dateSerial(wrong), null, String(wrong));
});

test('noms de feuilles admis par Excel', () => {
  assert.deepEqual(sheetNames(['Résumé', 'a/b:c*[d]?\\', '', "'x'", 'résumé']), ['Résumé', 'a b c d', 'Feuille 3', 'x', 'résumé (2)']);
  const long = sheetNames(['x'.repeat(40), 'x'.repeat(40)]);
  assert.ok(long.every((name) => name.length <= 31) && long[0] !== long[1]);
});

test('texte dangereux ou interdit', () => {
  assert.equal(xmlText('a\u0000b\u000Bc\uFFFE\uD800d'), 'abcd');
  assert.equal(xmlText('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  assert.equal(xmlText('Zoë 😀\n2'), 'Zoë 😀\n2');
  assert.equal(xmlText('_x0041_'), '_x005F_x0041_');
  assert.ok(!/[\uD800-\uDBFF]$/.test(xmlText(`${'a'.repeat(32766)}😀`)));
});

test('un tableau relu : dates, montants, total, filtre et ligne figée', () => {
  const formula = '=HYPERLINK("http://x","y")';
  const rows = [['2026-12-01', formula, 1050], ['2026-12-02', '+32 470', -20], [null, null, 29]];
  const [sheet] = readXlsx(writeXlsx({ sheets: [tableSheet({ name: 'Factures', columns, rows })], createdAt }));
  assert.equal(sheet.name, 'Factures');
  assert.deepEqual(sheet.values, [
    ['Date', 'Nom', 'Montant'], ['2026-12-01', formula, 10.5], ['2026-12-02', '+32 470', -0.2], [null, null, 0.29], [], ['Total', null, 10.59],
  ]);
  assert.deepEqual(sheet.formulas, { C6: 'SUM(C2:C4)' }, 'seul le total est une formule');
  assert.equal(sheet.formats.A2, 'dd/mm/yyyy');
  assert.equal(sheet.formats.C2, '#,##0.00\\ "€";[Red]\\-#,##0.00\\ "€"');
  assert.equal(sheet.formats.B2, '@');
  assert.equal(sheet.filter, 'A1:C4', 'le total reste hors du filtre');
  assert.equal(sheet.frozenRows, 1);
  assert.ok(sheet.widths[1] >= formula.length, 'colonne assez large');
});

test('un tableau vide le dit, sans formule', () => {
  const [sheet] = readXlsx(writeXlsx({ sheets: [tableSheet({ name: 'Vide', columns, rows: [], empty: 'Rien.' })], createdAt }));
  assert.deepEqual(sheet.values, [['Date', 'Nom', 'Montant'], ['Rien.']]);
  assert.deepEqual([sheet.formulas, sheet.filter], [{}, '']);
});

test('plusieurs feuilles, et des nombres illisibles laissés vides', () => {
  const sheets = readXlsx(writeXlsx({ sheets: [{ name: "L'été", rows: [['a', 3], [{ value: NaN, type: 'money' }]] }, { name: 'B', rows: [] }], createdAt }));
  assert.deepEqual(sheets.map(({ name }) => name), ["L'été", 'B']);
  assert.deepEqual(sheets[0].values[0], ['a', 3]);
  assert.ok(!Number.isFinite(sheets[0].values[1]?.[0]));
});
