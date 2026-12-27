import { differenceInYears, parseISO } from 'date-fns';
import { calculate, fold, formulaUses, readFormula, RESERVED, showFormula } from './formula.js';
import { LOCALE } from '../../i18n/language.js';

/**
 * Mesures et calculs créés par le médecin (User.mes_mesures), et ce qu'ils donnent en consultation.
 *
 * FluxMed calcule et montre l'évolution. Il ne dit jamais si un résultat est bon ou mauvais.
 *
 * Une mesure : { id, name, unit, group, kind, decimals, formula, formula_female, options }
 *  - nombre : une valeur à encoder ;
 *  - choix  : une réponse parmi `options` ;
 *  - calcul : `formula`, et `formula_female` si la formule des femmes est différente.
 */
export const KINDS = { nombre: 'Un nombre à encoder', calcul: 'Un calcul', choix: 'Un choix dans une liste' };

/** Mesures de FluxMed, utilisables dans une formule. `field` : champ de VitalSigns. */
export const BASE_MEASURES = [
  { id: 'weight', name: 'Poids', unit: 'kg', field: 'weight', example: 72 },
  { id: 'height', name: 'Taille', unit: 'cm', field: 'height', example: 178 },
  { id: 'age', name: 'Âge', unit: 'ans', example: 34 },
  { id: 'bmi', name: 'IMC', unit: 'kg/m²', field: 'bmi', example: 22.7 },
  { id: 'systolic', name: 'Tension maximum', unit: 'mmHg', field: 'systolic_bp', example: 125 },
  { id: 'diastolic', name: 'Tension minimum', unit: 'mmHg', field: 'diastolic_bp', example: 78 },
  { id: 'heart_rate', name: 'Pouls', unit: '/min', field: 'heart_rate', example: 62 },
  { id: 'temperature', name: 'Température', unit: '°C', field: 'temperature', example: 36.8 },
  { id: 'spo2', name: 'Saturation', unit: '%', field: 'oxygen_saturation', example: 98 },
  { id: 'respiratory_rate', name: 'Respiration', unit: '/min', field: 'respiratory_rate', example: 14 },
  { id: 'glycemia', name: 'Glycémie', unit: 'mg/dL', field: 'glycemia', example: 92 },
  { id: 'pain_score', name: 'Douleur', unit: 'sur 10', field: 'pain_score', example: 3 },
];

/**
 * Groupes prêts à l'emploi : des valeurs à encoder ou à choisir, sans aucun calcul. Une formule médicale
 * livrée par FluxMed pourrait en faire un dispositif médical (règlement UE 2017/745, règle 11) :
 * c'est le médecin qui écrit les siennes. Katz (scales.js) sert à demander un forfait, pas à soigner.
 */
export const READY_GROUPS = [
  ['Sport', [['Pli biceps', 'mm'], ['Pli triceps', 'mm'], ['Pli sous-scapulaire', 'mm'], ['Pli supra-iliaque', 'mm'], ['Masse grasse', '%'], ['Fréquence maximale mesurée', '/min'], ['VO2max', 'ml/min/kg']]],
  ['Tours', [['Tour de taille', 'cm'], ['Tour de hanches', 'cm'], ['Tour de mollet', 'cm']]],
  ['Souffle', [['Débit de pointe', 'L/min'], ['VEMS', 'L'], ['CVF', 'L']]],
  ['Suivi du diabète', [['Tour de taille', 'cm'], ['Examen des pieds', '', ['Normal', 'Pas normal']], ['Tabac', '', ['N\'a jamais fumé', 'A arrêté', 'Fume']]]],
].map(([group, list]) => ({ group, measures: list.map(([name, unit, options]) => ({ name, unit, ...(options && { options }) })) }));

export const decimalsOf = (measure) => measure.decimals ?? 1;
const number = (value) => {
  const parsed = Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
};
/** Arrondi exact (1,005 donne 1,01). Un reste de calcul comme 5e-17 s'écrit déjà avec un exposant. */
const round = (value, decimals) => (/e/.test(String(value)) ? Number(value.toFixed(decimals)) : Number(`${Math.round(Number(`${value}e${decimals}`))}e-${decimals}`));
export const showNumber = (value) => (Number.isFinite(value) ? new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 }).format(value) : '');

/** Nouvel identifiant : il ne sert jamais deux fois, même si la mesure est supprimée puis recréée. */
export const newMeasureId = () => `m_${crypto.randomUUID().slice(0, 12)}`;

/** Ajoute un groupe prêt à l'emploi, avec des identifiants neufs. Un nom déjà pris n'est pas ajouté deux fois. */
export const addReadyGroup = (measures, { group, measures: ready }) => [
  ...measures,
  ...ready.filter((m) => !measures.some((known) => fold(known.name) === fold(m.name))).map((m) => ({ ...m, id: newMeasureId(), group, kind: m.options ? 'choix' : 'nombre' })),
];

export const nameFrom = (measures) => (id) => [...BASE_MEASURES, ...measures].find((m) => m.id === id)?.name;

/** Mesures qu'une formule peut utiliser : des nombres, et pas elle-même ni un calcul qui dépend d'elle. */
export function usableIn(measures, id) {
  const reaches = (from, seen = new Set()) => {
    if (from === id) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    const measure = measures.find((m) => m.id === from);
    return measure?.kind === 'calcul' && [measure.formula, measure.formula_female].some((f) => f && formulaUses(f).some((used) => reaches(used, seen)));
  };
  return [...BASE_MEASURES, ...measures.filter((m) => m.kind !== 'choix' && !(id && reaches(m.id)))];
}

/** Calculs qui se servent de cette mesure : on ne la supprime pas sans le dire. */
export const usedBy = (measures, id) => measures.filter((m) => m.kind === 'calcul' && [m.formula, m.formula_female].some((f) => f && formulaUses(f).includes(id)));

/**
 * Vérifie ce que le médecin a rempli.
 *
 * @param {object} draft  formules écrites avec les noms (formula, formula_female), options en texte, une par ligne
 * @returns {{ measure: object } | { field: string, mistake: string }}
 */
export function checkMeasure(draft, measures) {
  const name = String(draft.name || '').replace(/\s+/g, ' ').trim();
  if (!name) return { field: 'name', mistake: 'Donnez un nom à cette mesure.' };
  if (/^[\d\s.,]+$/.test(name) || /[{};]/.test(name)) return { field: 'name', mistake: 'Choisissez un nom avec des lettres, sans « ; » ni accolade.' };
  if (RESERVED.includes(fold(name))) return { field: 'name', mistake: `« ${name} » sert déjà dans les formules. Choisissez un autre nom.` };
  if ([...BASE_MEASURES, ...measures].some((m) => m.id !== draft.id && fold(m.name) === fold(name))) return { field: 'name', mistake: `« ${name} » existe déjà.` };

  const common = { id: draft.id || newMeasureId(), name, unit: String(draft.unit || '').trim(), group: String(draft.group || '').trim(), kind: draft.kind };
  if (draft.kind === 'nombre') return { measure: common };
  if (draft.kind === 'choix') {
    const options = [...new Set(String(draft.options || '').split('\n').map((o) => o.trim()).filter(Boolean))];
    return options.length < 2 ? { field: 'options', mistake: 'Écrivez au moins deux réponses, une par ligne.' } : { measure: { ...common, unit: '', options } };
  }
  const usable = usableIn(measures, draft.id);
  const main = readFormula(draft.formula, usable);
  if (main.mistake) return { field: 'formula', mistake: main.mistake };
  const female = String(draft.formula_female || '').trim() ? readFormula(draft.formula_female, usable) : null;
  if (female?.mistake) return { field: 'formula_female', mistake: female.mistake };
  return { measure: { ...common, decimals: Number(draft.decimals ?? 1), formula: main.stored, ...(female && { formula_female: female.stored }), ...(draft.source && draft.formula_kept === main.stored && { source: draft.source }) } };
}

/**
 * Valeur d'une mesure ou d'un calcul, à partir de ce qui est encodé.
 *
 * @param {object} context  `typed` : { id: texte encodé }, `birthDate`, `gender`, `at` (jour de la mesure)
 */
export function valuesFor(measures, { typed = {}, birthDate, gender, at = new Date() }) {
  const age = birthDate ? differenceInYears(typeof at === 'string' ? parseISO(at) : at, parseISO(birthDate)) : undefined;
  const known = new Map();
  const formulaOf = (measure) => {
    if (!measure.formula_female) return measure.formula;
    return gender === 'female' ? measure.formula_female : gender === 'male' ? measure.formula : null;
  };
  const valueOf = (id) => {
    if (known.has(id)) return known.get(id);
    known.set(id, undefined); // un calcul qui se mord la queue ne tourne pas en rond
    let value;
    if (id === 'age') value = Number.isFinite(age) && age >= 0 ? age : undefined;
    else if (id === 'bmi') {
      const [weight, height] = [number(typed.weight), number(typed.height)];
      value = weight > 0 && height > 0 ? weight / (height / 100) ** 2 : undefined;
    } else {
      const measure = measures.find((m) => m.id === id);
      if (measure?.kind === 'calcul') {
        const formula = formulaOf(measure);
        const result = formula ? calculate(formula, valueOf) : null;
        value = result === null ? undefined : result;
      } else value = number(typed[id]);
    }
    known.set(id, value);
    return value;
  };
  return { valueOf, formulaOf };
}

/** Ce qui sera gardé avec la mesure : le nom, l'unité et la formule du jour. Changer la mesure plus tard n'y touche pas. */
export function ownResults(measures, context) {
  const { valueOf, formulaOf } = valuesFor(measures, context);
  const nameOf = nameFrom(measures);
  return measures.flatMap((measure) => {
    const base = { measure_id: measure.id, name: measure.name, unit: measure.unit || '' };
    if (measure.kind === 'choix') {
      const text = String(context.typed?.[measure.id] || '');
      return text ? [{ ...base, text }] : [];
    }
    const value = valueOf(measure.id);
    if (value === undefined) return [];
    if (measure.kind !== 'calcul') return [{ ...base, value }];
    // Un calcul qui ne dépend que de l'âge s'affiche toujours : il ne se garde que si quelque chose a été mesuré.
    return [{ ...base, value: round(value, decimalsOf(measure)), formula: showFormula(formulaOf(measure), nameOf) }];
  });
}

/** « Pli biceps 6 mm », ou « Pli biceps : 6 mm » dans une liste. */
export const ownText = ({ name, value, text, unit }, separator = ' ') => `${name}${separator === ' : ' ? separator : ' '}${text || `${showNumber(value)} ${unit || ''}`.trim()}`;
