import { fold } from './formula.js';
import { BASE_MEASURES, showNumber } from './measures.js';

/**
 * Évolution des mesures d'un patient, toutes sources réunies : consultations (VitalSigns)
 * et mesures encodées à part (GrowthMeasurement). Fonctions pures.
 *
 * Une série : { key, name, unit, points: [{ date, number }], values, latest }. Deux unités
 * différentes ne se comparent pas : ce sont deux séries.
 */

const GROWTH_FIELDS = {
  weight: 'poids_kg', height: 'taille_cm', bmi: 'imc', systolic: 'tension_systolique', diastolic: 'tension_diastolique',
  heart_rate: 'frequence_cardiaque', temperature: 'temperature',
};
const HEAD = { id: 'head', name: 'Périmètre crânien', unit: 'cm' };
const MEASURED = [...BASE_MEASURES.filter((m) => m.field), HEAD];

/** Avant la version 0.11, la glycémie et la douleur étaient écrites dans la note. */
const fromNote = (id, note) => {
  const found = id === 'glycemia' ? /Glycémie : (\d+(?:[.,]\d+)?) mg\/dL/.exec(note || '') : id === 'pain_score' ? /Douleur \(EVA\) : (\d+)\/10/.exec(note || '') : null;
  return found ? Number(found[1].replace(',', '.')) : undefined;
};

const unitKey = (unit) => String(unit || '').replace(/\s/g, '').toLowerCase();
export const ownKey = ({ name, unit }) => `${fold(name).trim()}|${unitKey(unit)}`;
export const baseKey = (id) => `base:${id}`;

/** Toutes les valeurs d'un patient, à plat : { key, name, unit, date, number, text, formula }. */
export function measuredValues(vitals = [], growth = []) {
  const base = (record, date, read) => MEASURED.flatMap(({ id, name, unit }) => {
    const number = read(id);
    return Number.isFinite(number) ? [{ key: baseKey(id), name, unit, date, number, recordId: record.id }] : [];
  });
  return [
    ...vitals.filter((v) => v.measured_at).flatMap((v) => [
      ...base(v, v.measured_at, (id) => { const field = BASE_MEASURES.find((m) => m.id === id)?.field; return (field ? v[field] : undefined) ?? fromNote(id, v.notes); }),
      ...(v.own_values || []).filter((own) => own.name && (own.text || Number.isFinite(own.value))).map((own) => ({
        key: ownKey(own), measureId: own.measure_id, name: own.name, unit: own.unit || '', date: v.measured_at, recordId: v.id,
        ...(own.text ? { text: own.text } : { number: own.value }), ...(own.formula && { formula: own.formula }),
      })),
    ]),
    ...growth.filter((g) => g.date_mesure).flatMap((g) => base(g, g.date_mesure, (id) => (id === 'head' ? g.perimetre_cranien_cm : g[GROWTH_FIELDS[id]]))),
  ];
}

/** Une série par mesure : d'abord celles de FluxMed, dans leur ordre, puis celles du médecin par nom. */
export function measureSeries(vitals, growth) {
  const values = measuredValues(vitals, growth).sort((a, b) => a.date.localeCompare(b.date));
  // Renommée sans changer d'unité, une mesure garde une seule courbe.
  const renamed = new Map();
  values.forEach((v) => { if (v.measureId) renamed.set(`${v.measureId}|${unitKey(v.unit)}`, v.key); });
  const series = new Map();
  values.forEach((value) => {
    const key = (value.measureId && renamed.get(`${value.measureId}|${unitKey(value.unit)}`)) || value.key;
    if (!series.has(key)) series.set(key, []);
    series.get(key).push(value);
  });
  const order = MEASURED.map((m) => baseKey(m.id));
  const rank = (key) => (order.includes(key) ? order.indexOf(key) : order.length);
  return [...series].map(([key, list]) => {
    const latest = list.at(-1);
    return { key, name: latest.name, unit: latest.unit, latest, values: list, points: list.filter((v) => v.number !== undefined) };
  }).sort((a, b) => rank(a.key) - rank(b.key) || a.name.localeCompare(b.name, 'fr'));
}

/** Tension maximum et minimum : une seule ligne à l'écran, deux traits sur la même courbe. */
export function rowsOf(series) {
  const [high, low] = ['systolic', 'diastolic'].map((id) => series.find((s) => s.key === baseKey(id)));
  const rows = series.filter((s) => s !== high && s !== low).map((s) => ({ key: s.key, name: s.name, unit: s.unit, lines: [s] }));
  return high && low ? [{ key: 'tension', name: 'Tension', unit: 'mmHg', lines: [high, low] }, ...rows]
    : [...[high, low].filter(Boolean).map((s) => ({ key: s.key, name: s.name, unit: s.unit, lines: [s] })), ...rows];
}

/**
 * Valeurs d'une ligne, de la plus récente à la plus ancienne. Même fiche, même valeur : les deux
 * chiffres de la tension se lisent ensemble, et deux prises du même jour restent séparées.
 */
export const entriesOf = (row) => {
  const byRecord = new Map();
  row.lines.forEach((line) => line.values.forEach((v) => {
    const id = v.recordId || v.date;
    byRecord.set(id, [...(byRecord.get(id) || []), v]);
  }));
  return [...byRecord].reverse().map(([id, values]) => ({
    id, date: values[0].date, text: values.map((v) => v.text || showNumber(v.number)).join('/'), formula: values[0].formula,
  })).sort((a, b) => b.date.localeCompare(a.date));
};

const mean = (list) => (list.length ? list.reduce((sum, p) => sum + p.number, 0) / list.length : null);

/** Avant et après un jour (blessure, opération, nouveau traitement) : moyennes et nombre de mesures. */
export function beforeAfter(points, day) {
  const before = points.filter((p) => p.date.slice(0, 10) < day);
  const after = points.filter((p) => p.date.slice(0, 10) >= day);
  const [a, b] = [mean(before), mean(after)];
  return { before: a, after: b, countBefore: before.length, countAfter: after.length, change: a === null || b === null ? null : b - a };
}
