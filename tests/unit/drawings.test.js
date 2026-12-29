import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsPDF } from 'jspdf';
import { consultationPayload } from '../../src/components/consultation/consultationPayload.js';
import { drawingsToKeep, extend, legendOf, marksOf, readPoints, withoutLegends, writePoints } from '../../src/components/drawings/drawing.js';
import { drawingSvg, drawOnPaper, sizeIn } from '../../src/components/drawings/drawingExport.js';
import { MODELS, modelsFor } from '../../src/components/drawings/models.js';
import { GENERAL_PRACTICE, SPECIALTIES } from '../../src/data/specialites.js';

const drawing = { id: 'd1', modele: 'corps', elements: [{ couleur: 'rouge', points: '10,10 20,30' }, { x: 80, y: 90, texte: ' Plaque de\n2 cm ' }, { couleur: 'bleu', points: '40,40' }, { x: 100, y: 190, texte: '' }] };
const base = { patientId: 'p', doctorEmail: 'medecin@test', at: '2026-12-24T10:00:00Z' };

test('chaque schéma tient dans son cadre, et chaque spécialité existe', () => {
  const known = new Set([GENERAL_PRACTICE, ...SPECIALTIES.map(({ name }) => name)]);
  assert.equal(new Set(MODELS.map(({ id }) => id)).size, MODELS.length);
  for (const { id, width, height, lines, texts, specialties } of MODELS) {
    for (const [x, y] of [...lines.flatMap(({ points }) => points), ...texts.map(({ x: tx, y: ty }) => [tx, ty])]) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && x >= -1 && x <= width + 1 && y >= -1 && y <= height + 1, `${id} : ${x}, ${y} hors de ${width} × ${height}`);
    }
    assert.deepEqual(specialties.filter((name) => !known.has(name)), [], id);
  }
});

test('le dessin de sa spécialité vient en premier, et aucun ne manque', () => {
  assert.deepEqual(modelsFor('Ophtalmologie').first.map(({ id }) => id), ['visage', 'yeux', 'fond_oeil']);
  for (const specialty of ['Ophtalmologie', 'Psychiatrie', undefined]) {
    const { first, others } = modelsFor(specialty);
    assert.ok(first.length > 0);
    assert.equal(first.length + others.length, MODELS.length);
  }
});

test('un trait garde sa forme sans ses points inutiles', () => {
  const points = [[1, 1], [1.2, 1.1], [5, 5], [5.04, 5.02], [9, 1]].reduce(extend, []);
  assert.deepEqual(points, [[1, 1], [5, 5], [9, 1]]);
  assert.deepEqual(readPoints(writePoints(points)), points);
  assert.equal(readPoints('4,4').length, 2, 'un simple point se voit');
  assert.deepEqual([readPoints(''), readPoints('x,1 2'), readPoints(undefined)], [[], [], []]);
});

test('les repères gardent leur numéro, et la légende les reprend en une ligne', () => {
  assert.deepEqual(marksOf(drawing).map(({ number, x }) => [number, x]), [[1, 80], [2, 100]]);
  assert.equal(legendOf(drawing), 'Dessin : Corps. 1. Plaque de 2 cm');
  assert.deepEqual(drawingsToKeep([{ id: 'vide', modele: 'yeux', elements: [] }]), []);
});

test('la légende s’écrit dans l’examen, et ne se double pas quand on reprend la consultation', () => {
  const written = consultationPayload({ ...base, data: { examen_clinique: 'Peau sèche' }, drawings: [drawing, { ...drawing, id: 'd2', modele: 'visage' }] });
  assert.equal(written.examen_clinique, 'Peau sèche\n\nDessin : Corps. 1. Plaque de 2 cm\nDessin : Visage. 1. Plaque de 2 cm');
  const text = withoutLegends(written.examen_clinique, written.dessins);
  assert.equal(text, 'Peau sèche');
  assert.equal(consultationPayload({ ...base, data: { examen_clinique: text }, drawings: written.dessins }).examen_clinique, written.examen_clinique);
  assert.deepEqual([withoutLegends(undefined, undefined), withoutLegends('Corrigé à la main', written.dessins)], ['', 'Corrigé à la main']);
});

test('hors de l’écran, le dessin garde ses proportions et n’emporte pas de code', () => {
  assert.deepEqual(sizeIn(drawing, 34, 420), { scale: 0.1, width: 34, height: 42 });
  const doc = new jsPDF();
  assert.deepEqual(drawOnPaper(doc, drawing, 10, 10, 34, 420), { width: 34, height: 42 });
  const svg = drawingSvg({ modele: 'corps', elements: [{ couleur: '"><script>', points: '1,1 <b>,2 3,3' }, { x: 5, y: '"/><script>', texte: '<script>' }] });
  assert.doesNotMatch(svg, /script|<b>|NaN/);
  assert.equal(svg.match(/<circle/g).length, 1);
});
