import { LANG, LOCALE } from '../../i18n/language.js';

/**
 * Résultats de laboratoire : lecture des valeurs et évolution par analyse.
 *
 * Aucune norme n'est proposée par FluxMed : elles changent selon le labo, la méthode,
 * l'âge et le sexe. On ne compare une valeur qu'aux limites imprimées par le labo.
 */

/** Analyses courantes : nom, unité la plus fréquente en Belgique, code LOINC. */
export const COMMON_ANALYSES = [
  ['Glycémie à jeun', 'mg/dL', '1558-6'], ['HbA1c', '%', '4548-4'],
  ['Cholestérol total', 'mg/dL', '2093-3'], ['Cholestérol LDL', 'mg/dL', '2089-1'], ['Cholestérol HDL', 'mg/dL', '2085-9'], ['Triglycérides', 'mg/dL', '2571-8'],
  ['Créatinine', 'mg/dL', '2160-0'], ['eGFR', 'mL/min/1,73 m²', ''], ['Urée', 'mg/dL', ''], ['Acide urique', 'mg/dL', '3084-1'],
  ['Sodium', 'mmol/L', '2951-2'], ['Potassium', 'mmol/L', '2823-3'], ['Calcium', 'mg/dL', '17861-6'],
  ['ASAT (GOT)', 'U/L', '1920-8'], ['ALAT (GPT)', 'U/L', '1742-6'], ['Gamma-GT', 'U/L', '2324-2'], ['Phosphatases alcalines', 'U/L', '6768-6'], ['Bilirubine totale', 'mg/dL', '1975-2'],
  ['CRP', 'mg/L', '1988-5'], ['Hémoglobine', 'g/dL', '718-7'], ['Globules blancs', '10³/µL', '6690-2'], ['Plaquettes', '10³/µL', '777-3'], ['VGM', 'fL', '787-2'],
  ['Ferritine', 'µg/L', '2276-4'], ['Fer', 'µg/dL', '2498-4'], ['TSH', 'mU/L', '3016-3'], ['T4 libre', 'pmol/L', ''],
  ['Vitamine D (25-OH)', 'ng/mL', ''], ['Vitamine B12', 'ng/L', ''], ['Acide folique', 'µg/L', ''],
  ['PSA total', 'µg/L', '2857-1'], ['INR', '', '6301-6'], ['Microalbuminurie', 'mg/L', '14957-5'], ['Rapport albumine/créatinine', 'mg/g', '9318-7'],
].map(([name, unit, code]) => ({ name, unit, code }));

export const plain = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const FLAGS = {
  normal: 'Dans les normes',
  low: 'Trop bas',
  high: 'Trop haut',
  critical_low: 'Critique, trop bas',
  critical_high: 'Critique, trop haut',
  abnormal: 'Anormal',
};
/** Un indicateur inconnu (reprise, ancienne fiche) reste signalé : il ne doit ni disparaître ni bloquer le dossier. */
export const flagLabel = (flag) => FLAGS[flag] || 'À vérifier';
export const isAbnormal = (result) => !!result?.flag && result.flag !== 'normal';

/** « 6,8 » ou « 1 250 » → nombre. « < 5 », « négatif » ou vide → null : ce n'est pas une mesure. */
export function readNumber(text) {
  const compact = String(text ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^[+-]?\d+(\.\d+)?$/.test(compact) ? Number(compact) : null;
}

/** La valeur à l'écran : une virgule, même si le labo ou l'ancien logiciel a écrit un point. */
export function shownValue({ value, numeric_value: number }) {
  const written = String(value ?? '');
  return LANG !== 'en' && /^\s*[+-]?\d+\.\d+\s*$/.test(written) && Number(written) === number ? written.replace('.', ',') : written;
}

/** Position par rapport aux limites du labo ; undefined s'il n'y en a pas ou si la valeur n'est pas un nombre. */
export function flagOf(value, low, high) {
  if (value === null || (low === null && high === null)) return undefined;
  if (low !== null && value < low) return 'low';
  if (high !== null && value > high) return 'high';
  return 'normal';
}

export const formatNumber = (value) => new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 }).format(value);

export function describeRange({ reference_low: low, reference_high: high, reference_range: text } = {}) {
  if (low != null && high != null) return `${formatNumber(low)} – ${formatNumber(high)}`;
  if (high != null) return `moins de ${formatNumber(high)}`;
  if (low != null) return `plus de ${formatNumber(low)}`;
  return text || '';
}

/** Une même analyse dans deux unités ne se compare pas : ce sont deux courbes. */
export const seriesKey = (result) => `${plain(result.name)}|${String(result.unit || '').replace(/\s/g, '').toLowerCase()}`;

/**
 * Regroupe les rapports par analyse, de la plus ancienne valeur à la plus récente.
 * Les analyses dont la dernière valeur est anormale viennent en premier.
 */
export function buildSeries(reports) {
  const series = new Map();
  [...reports]
    .filter((report) => report.sample_date && report.status !== 'archived')
    .sort((a, b) => a.sample_date.localeCompare(b.sample_date))
    .forEach((report) => (report.results || []).filter((r) => r.name).forEach((result) => {
      const key = seriesKey(result);
      if (!series.has(key)) series.set(key, { key, values: [] });
      const number = result.numeric_value ?? readNumber(result.value);
      series.get(key).values.push({ ...result, number, date: report.sample_date, reportId: report.id });
    }));
  return [...series.values()]
    .map((entry) => {
      const latest = entry.values.at(-1);
      return { ...entry, name: latest.name, unit: latest.unit || '', latest, points: entry.values.filter((v) => v.number !== null) };
    })
    .sort((a, b) => isAbnormal(b.latest) - isAbnormal(a.latest) || a.name.localeCompare(b.name, 'fr'));
}

const blank = { name: '', value: '', unit: '', low: '', high: '', code: '' };
export const emptyRow = () => ({ ...blank });
const asText = (value) => (value == null ? '' : String(value).replace('.', ','));

/** Ligne de saisie d'un résultat déjà enregistré. */
export const toRow = (result) => ({
  name: result.name || '', value: result.value || '', unit: result.unit || '', code: result.code || '',
  low: asText(result.reference_low), high: asText(result.reference_high),
});

/** Unité et normes d'une analyse : celles du dernier bilan de ce patient, sinon l'unité courante. */
export function suggestFor(name, series) {
  const wanted = plain(name);
  const known = series.filter((s) => plain(s.name) === wanted).sort((a, b) => b.latest.date.localeCompare(a.latest.date))[0];
  if (known) {
    const { unit, low, high, code } = toRow(known.latest);
    return { unit, low, high, code };
  }
  const common = COMMON_ANALYSES.find((a) => plain(a.name) === wanted);
  return common ? { unit: common.unit, code: common.code } : {};
}

/** Lignes saisies → champ `results`. Les lignes sans valeur sont laissées de côté. */
export function toResults(rows) {
  return rows.filter((row) => row.name.trim() && row.value.trim()).map((row) => {
    const number = readNumber(row.value);
    const low = readNumber(row.low);
    const high = readNumber(row.high);
    const flag = flagOf(number, low, high);
    return {
      name: row.name.trim(),
      value: row.value.trim(),
      ...(row.unit.trim() && { unit: row.unit.trim() }),
      ...(row.code && { code: row.code }),
      ...(number !== null && { numeric_value: number }),
      ...(low !== null && { reference_low: low }),
      ...(high !== null && { reference_high: high }),
      ...(flag && { flag }),
    };
  });
}

/** Première erreur de saisie, en clair ; null si tout est bon. */
export function findMistake(rows) {
  for (const row of rows) {
    const name = row.name.trim();
    if (row.value.trim() && !name) return `Indiquez à quelle analyse correspond « ${row.value.trim()} ».`;
    for (const limit of [row.low, row.high]) {
      if (limit.trim() && readNumber(limit) === null) return `${name} : la norme « ${limit.trim()} » n'est pas un nombre.`;
    }
    const [low, high] = [readNumber(row.low), readNumber(row.high)];
    if (low !== null && high !== null && low > high) return `${name} : la norme basse dépasse la norme haute.`;
  }
  const names = rows.filter((r) => r.name.trim() && r.value.trim()).map((r) => plain(r.name));
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice) return `${rows.find((r) => plain(r.name) === twice).name.trim()} est encodé deux fois.`;
  return null;
}

/** Graduations rondes (1, 2 ou 5 × 10ⁿ) qui entourent toutes les valeurs. */
export function scaleFor(values, count = 4) {
  const [min, max] = [Math.min(...values), Math.max(...values)];
  // Une valeur qui ne bouge pas : l'axe reste proche d'elle.
  const spread = max - min || Math.abs(max) / 10 || 1;
  const unit = 10 ** Math.floor(Math.log10(spread / count));
  const step = unit * [1, 2, 5, 10].find((factor) => spread / (factor * unit) <= count);
  const ticks = [];
  for (let i = Math.floor(min / step); ; i += 1) {
    // Sans arrondi, 3 × 0,1 donnerait 0,30000000000000004.
    ticks.push(Number((i * step).toPrecision(12)));
    if (i * step >= max && ticks.length > 1) return ticks;
  }
}
