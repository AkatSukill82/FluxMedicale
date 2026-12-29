import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculate, readFormula, showFormula } from '../../src/components/measures/formula.js';
import { addReadyGroup, BASE_MEASURES, checkMeasure, missingGroups, nameFrom, ownResults, proposedGroups, usableIn, usedBy, valuesFor } from '../../src/components/measures/measures.js';
import { READY_GROUPS } from '../../src/components/measures/readyGroups.js';
import { findSpecialty } from '../../src/data/specialites.js';
import { entriesOf, measureSeries, rowsOf } from '../../src/components/measures/measureSeries.js';

const names = [...BASE_MEASURES, { id: 'rm', name: '1RM squat' }, { id: 'masse', name: 'Masse grasse - plis' }];
const values = { weight: 80, height: 200, age: 40, rm: 120, masse: 15 };
const run = (text) => {
  const { stored, mistake } = readFormula(text, names);
  return mistake || calculate(stored, (id) => values[id]);
};

test('les formules se calculent comme en mathématiques', () => {
  assert.equal(run('Poids / (Taille / 100)²'), 20);
  assert.equal(run('poids ÷ (TAILLE ÷ 100) ^ 2'), 20, 'ni majuscule ni accent à respecter');
  assert.equal(run('208 − 0,7 × âge'), 180);
  assert.equal(run('208 - 0.7 x age'), 180);
  assert.equal(run('2 + 3 × Poids'), 242, 'la multiplication passe avant');
  assert.equal(run('100 − 10 − Poids'), 10, 'de gauche à droite');
  assert.equal(run('Poids / 2 / 4'), 10);
  assert.equal(run('−Âge²'), -1600);
  assert.equal(run('√(Taille × Poids ÷ 3600)').toFixed(3), '2.108');
  assert.equal(run('√ Poids²').toFixed(3), '80.000', 'le carré porte sur la racine, qui l’annule');
  assert.equal(run('racine(Âge × 10)'), 20);
  assert.equal(run('moyenne(Poids ; Âge ; 30)'), 50);
  assert.equal(run('log(1000) + 0 × Poids'), 3);
  assert.equal(run('2^3^2 + 0×Poids'), 512, 'les puissances de droite à gauche');
});

test('un nom avec un chiffre ou un tiret est reconnu en entier', () => {
  assert.equal(run('1RM squat ÷ Poids'), 1.5);
  assert.equal(run('Masse grasse - plis + 1'), 16);
});

test('une faute est expliquée en clair', () => {
  assert.match(run('Poids / Tour de bras'), /« Tour » n'est pas une de vos mesures/);
  assert.match(run('Poids Taille'), /Il manque un signe .* avant « Taille »/);
  assert.match(run('(Poids + 2'), /Il manque une parenthèse/);
  assert.match(run('Poids + 2)'), /parenthèse de trop/);
  assert.match(run('Poids +'), /s'arrête trop tôt/);
  assert.match(run('× Poids'), /Il manque quelque chose avant « × »/);
  assert.match(run('12 + 3'), /au moins une mesure/);
  assert.match(run('  '), /Écrivez la formule/);
  assert.match(run('log Poids'), /avec des parenthèses/);
  assert.match(run('Poids ; 3'), /virgule/);
  assert.match(run('Poids % 3'), /Le signe « % » n'est pas compris/);
});

test('rien n’est jamais exécuté comme du code', () => {
  assert.match(run('constructor(Poids)'), /n'est pas une de vos mesures/);
  assert.match(run('alert(1)'), /n'est pas une de vos mesures/);
  assert.equal(calculate('{__proto__} + 1', (id) => ({})[id]), null);
});

test('un reste de calcul minuscule donne zéro, pas une erreur', () => {
  const measures = [{ id: 'm1', name: 'Reste', kind: 'calcul', formula: '0,1 + 0,2 - 0,3 + 0 × {weight}', decimals: 1 }];
  const [result] = ownResults(measures, { typed: { weight: '70' } });
  assert.equal(result.value, 0);
});

test('deux tensions prises le même jour restent deux lignes', () => {
  const vitals = [{ id: 'a', measured_at: '2026-12-01T11:00:00.000Z', systolic_bp: 150, diastolic_bp: 95 }, { id: 'b', measured_at: '2026-12-01T11:00:00.000Z', systolic_bp: 130, diastolic_bp: 85 }];
  const [tension] = rowsOf(measureSeries(vitals, []));
  assert.deepEqual(entriesOf(tension).map((e) => e.text), ['130/85', '150/95']);
});

test('sans valeur ou sans résultat possible, il n’y a pas de chiffre', () => {
  assert.equal(calculate('{weight} ÷ {height}', (id) => ({ weight: 80 })[id]), null);
  assert.equal(calculate('{weight} ÷ {height}', (id) => ({ weight: 80, height: 0 })[id]), null, 'division par zéro');
  assert.equal(calculate('√(0 − {weight})', () => 4), null, 'racine d’un nombre négatif');
});

test('renommer une mesure ne casse pas la formule', () => {
  const { stored } = readFormula('1RM squat/Poids', names);
  assert.equal(stored, '{rm} ÷ {weight}');
  assert.equal(showFormula(stored, (id) => ({ rm: 'Squat max', weight: 'Poids' })[id]), 'Squat max ÷ Poids');
  assert.equal(showFormula('{old} + 1', () => undefined), 'mesure supprimée + 1');
  assert.deepEqual(readFormula(showFormula(stored, nameFrom([names.at(-2)])), names).stored, stored, 'relue, elle donne la même');
});

/** Un médecin du sport ajoute le groupe, puis écrit ses propres calculs. */
const create = (measures, draft) => { const { measure, mistake } = checkMeasure({ kind: 'calcul', ...draft }, measures); assert.equal(mistake, undefined); return [...measures, measure]; };
const sport = [
  { name: 'Somme des 4 plis', unit: 'mm', formula: 'Pli biceps + Pli triceps + Pli sous-scapulaire + Pli supra-iliaque' },
  { name: 'Masse maigre', unit: 'kg', formula: 'Poids × (1 − Masse grasse ÷ 100)' },
  { name: 'Fréquence théorique', unit: '/min', decimals: 0, formula: '208 − 0,7 × Âge' },
].reduce(create, addReadyGroup([], READY_GROUPS[0]));
const idOf = (measures, name) => measures.find((m) => m.name === name).id;

test('le médecin calcule la somme des plis, la masse maigre et une fréquence selon l\'âge', () => {
  const typed = { weight: '80', [idOf(sport, 'Pli biceps')]: '4,5', [idOf(sport, 'Pli triceps')]: '8', [idOf(sport, 'Pli sous-scapulaire')]: '9', [idOf(sport, 'Pli supra-iliaque')]: '7', [idOf(sport, 'Masse grasse')]: '12.5' };
  const results = Object.fromEntries(ownResults(sport, { typed, birthDate: '1986-01-10', gender: 'male', at: '2026-12-24' }).map((r) => [r.name, r]));
  assert.equal(results['Somme des 4 plis'].value, 28.5);
  assert.equal(results['Masse maigre'].value, 70);
  assert.equal(results['Masse maigre'].formula, 'Poids × (1 − Masse grasse ÷ 100)');
  assert.equal(results['Fréquence théorique'].value, 180);
  assert.equal(results.VO2max, undefined, 'rien n’est inventé');
  assert.equal(results['Pli biceps'].formula, undefined);
});

test('ajouter deux fois un groupe ne crée pas de doublon', () => {
  const [ready] = READY_GROUPS;
  const once = addReadyGroup([{ id: 'mine', name: 'masse grasse', unit: '%', kind: 'nombre' }], ready);
  assert.equal(once.length, ready.measures.length);
  assert.equal(addReadyGroup(once, ready).length, once.length);
});

test('chaque groupe prêt porte des noms corrects, et le même nom garde la même unité', () => {
  const units = new Map();
  for (const ready of READY_GROUPS) {
    for (const name of ready.specialties) assert.ok(findSpecialty(name), name);
    for (const { name, unit, options } of ready.measures) {
      const draft = { name, unit, kind: options ? 'choix' : 'nombre', options: options?.join('\n') };
      assert.equal(checkMeasure(draft, []).mistake, undefined, name);
      assert.equal(units.get(name) ?? unit, unit, name);
      units.set(name, unit);
      if (!options) assert.equal(readFormula(`${name} ÷ 2`, [...BASE_MEASURES, { id: 'm', name }]).stored, '{m} ÷ 2', name);
    }
  }
});

test('la consultation propose les groupes de la spécialité, jamais celui dont le médecin a retiré une partie', () => {
  const named = (measures, specialty) => proposedGroups(measures, specialty).map((ready) => ready.group);
  assert.deepEqual(named([], 'Cardiologie'), ['Cœur']);
  assert.deepEqual([named([], 'Médecine Générale'), named([], undefined)], [[], []]);
  const heart = addReadyGroup([], proposedGroups([], 'Cardiologie')[0]);
  assert.deepEqual([named(heart, 'Cardiologie'), named(heart.slice(2), 'Cardiologie')], [[], []]);
  assert.ok(missingGroups(heart.slice(2)).some((ready) => ready.group === 'Cœur'), 'les réglages permettent de le compléter');
});

test('aucun calcul médical n\'est livré par FluxMed', () => {
  READY_GROUPS.flatMap((group) => addReadyGroup([], group)).forEach((m) => assert.ok(m.kind !== 'calcul' && m.formula === undefined, m.name));
});

test('une formule différente pour les femmes demande de connaître le sexe', () => {
  const { measure } = checkMeasure({ name: 'Essai', kind: 'calcul', decimals: 0, formula: 'Poids × 2', formula_female: 'Poids × 3' }, []);
  const value = (gender) => ownResults([measure], { typed: { weight: '10' }, gender })[0]?.value;
  assert.deepEqual([value('male'), value('female'), value('unknown'), value(undefined)], [20, 30, undefined, undefined]);
});

test('le formulaire refuse ce qui ne marcherait pas', () => {
  const field = (draft, measures = []) => checkMeasure(draft, measures).field;
  assert.equal(field({ name: ' ', kind: 'nombre' }), 'name');
  assert.equal(field({ name: 'poids', kind: 'nombre' }), 'name', 'déjà dans FluxMed');
  assert.equal(field({ name: 'Moyenne', kind: 'nombre' }), 'name');
  assert.equal(field({ name: '12', kind: 'nombre' }), 'name');
  assert.equal(field({ name: 'Lachman', kind: 'choix', options: 'Positif' }), 'options');
  assert.deepEqual(checkMeasure({ name: 'Lachman', kind: 'choix', options: 'Positif\nNégatif\n\nPositif' }, []).measure.options, ['Positif', 'Négatif']);
  assert.equal(field({ name: 'Indice', kind: 'calcul', formula: 'Poids /' }), 'formula');
});

test('un calcul ne peut pas dépendre de lui-même', () => {
  const a = { id: 'a', name: 'A1', kind: 'calcul', formula: '{weight} + 1' };
  const b = { id: 'b', name: 'B1', kind: 'calcul', formula: '{a} + 1' };
  assert.deepEqual(usableIn([a, b], 'a').filter((m) => ['a', 'b'].includes(m.id)), []);
  assert.match(checkMeasure({ ...a, formula: 'B1 + 1' }, [a, b]).mistake, /« B1 » n'est pas une de vos mesures/);
  assert.deepEqual(usedBy([a, b], 'a').map((m) => m.id), ['b']);
  assert.equal(valuesFor([{ ...a, formula: '{b}' }, b], { typed: {} }).valueOf('a'), undefined, 'et ne tourne pas en rond');
});
