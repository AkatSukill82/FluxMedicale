import { joinPhrases } from '../../i18n/translate.js';
import { showNumber } from './measures.js';

/**
 * Échelles : Katz, qui donne le forfait à demander à l'INAMI, et BPCO (GOLD), classée par le médecin. Fonctions pures.
 *
 * Le résultat est gardé dans VitalSigns.own_values, comme une mesure : même courbe, même bilan, mêmes
 * exports. Aucun traitement n'est proposé ; la douleur sur 10 est déjà une mesure de base.
 *
 * Katz, sources lues en décembre 2026 (inami.fgov.be) :
 *  - critères et réponses : échelle d'évaluation, annexe 3 des soins infirmiers (1er octobre 2017) ;
 *  - forfaits à domicile : nomenclature, article 8, en vigueur au 1er septembre 2026 ;
 *  - maison de repos : annexe 41, « Échelle d'évaluation justifiant la demande d'intervention dans une
 *    institution de soins » (2012). Les maisons de repos dépendent depuis des entités fédérées.
 * Aucun de ces textes ne donne de total : l'app n'en montre pas.
 */
export const KATZ = [
  { id: 'wash', name: 'Se laver', levels: ['Sans aucune aide', 'Aide partielle, au-dessus ou en dessous de la ceinture', 'Aide partielle, au-dessus et en dessous de la ceinture', 'Entièrement aidé pour se laver'] },
  { id: 'dress', name: "S'habiller", levels: ['Sans aucune aide, sans compter les lacets', 'Aide partielle, au-dessus ou en dessous de la ceinture', 'Aide partielle, au-dessus et en dessous de la ceinture', "Entièrement aidé pour s'habiller"] },
  { id: 'transfer', name: 'Se lever et se déplacer', levels: ['Seul, sans aide ni appareil', 'Seul, avec une canne, un cadre ou une chaise roulante', "Aide d'une personne pour au moins un transfert ou déplacement", 'Au lit ou en chaise roulante, dépend entièrement des autres'] },
  { id: 'toilet', name: 'Aller à la toilette', levels: ["Seul pour s'y rendre, s'habiller et s'essuyer", 'Aide pour un de ces trois gestes', 'Aide pour deux de ces trois gestes', 'Aide pour les trois gestes'] },
  { id: 'continence', name: 'Continence', levels: ['Continent pour les urines et les selles', 'Accident occasionnel, sonde ou stomie comprises', 'Incontinent pour les urines (mictions programmées comprises) ou pour les selles', 'Incontinent pour les urines et les selles'] },
  { id: 'eat', name: 'Manger', levels: ['Seul pour manger et boire', 'Aide avant le repas', 'Aide partielle pendant le repas', 'Totalement dépendant pour manger et boire'] },
];
const DISORIENTATION = ['Pas de problème', 'De temps en temps des problèmes', 'Des problèmes presque chaque jour', 'Totalement désorienté, ou impossible à évaluer'];
/** En plus pour la maison de repos. */
export const ORIENTATION = [{ id: 'time', name: 'Orientation dans le temps', levels: DISORIENTATION }, { id: 'space', name: "Orientation dans l'espace", levels: DISORIENTATION }];

const isLevel = (score) => [1, 2, 3, 4].includes(score);
const isComplete = (scores) => KATZ.every(({ id }) => isLevel(scores[id]));
/** « Dépendant » : 3 ou 4 au critère, à domicile comme en maison de repos. */
const needs = (scores, id) => scores[id] >= 3;

/** Forfait par journée de soins infirmiers à domicile : A, B, C ou « Aucun » ; null si une réponse manque. */
export function katzHome(scores) {
  if (!isComplete(scores)) return null;
  const dependent = (id) => needs(scores, id);
  if (!dependent('wash') || !dependent('dress')) return 'Aucun';
  const isHeaviest = ['wash', 'dress', 'transfer', 'toilet'].every((id) => scores[id] === 4)
    && Math.max(scores.continence, scores.eat) === 4 && Math.min(scores.continence, scores.eat) >= 3;
  if (isHeaviest) return 'C';
  if (dependent('transfer') && dependent('toilet') && (dependent('continence') || dependent('eat'))) return 'B';
  return dependent('transfer') || dependent('toilet') ? 'A' : 'Aucun';
}

const UNSURE = 'À vérifier';

/**
 * Catégorie en maison de repos : O, A, B, C, Cd ou D ; null si une réponse manque.
 * Le texte officiel laisse des situations sans catégorie, ou en donne deux : « À vérifier ».
 *
 * @param {boolean} hasDementia  démence diagnostiquée par un bilan spécialisé (neurologue, gériatre, psychiatre)
 */
export function katzCareHome(scores, hasDementia) {
  if (!isComplete(scores) || (!hasDementia && !ORIENTATION.every(({ id }) => isLevel(scores[id])))) return null;
  const dependent = (id) => needs(scores, id);
  const isDisoriented = ORIENTATION.every(({ id }) => dependent(id));
  const [washOrDress, washAndDress] = [dependent('wash') || dependent('dress'), dependent('wash') && dependent('dress')];
  const [moves, toilet] = [dependent('transfer'), dependent('toilet')];

  if ((isDisoriented || hasDementia) && washAndDress && dependent('continence') && (moves || toilet || dependent('eat'))) return 'Cd';
  const isC = washAndDress && moves && toilet && (dependent('continence') || dependent('eat'));
  if (hasDementia) return isC ? UNSURE : 'D';
  if (isC) return 'C';
  if ((washAndDress && (moves || toilet)) || (isDisoriented && washOrDress)) return 'B';
  if (washOrDress) return 'A';
  if (KATZ.some(({ id }) => dependent(id))) return UNSURE;
  return isDisoriented ? 'A' : 'O';
}

const detail = (criteria, scores) => criteria.filter(({ id }) => isLevel(scores[id])).map(({ id, name }) => `${name} ${scores[id]}`);

/** Ce qui est gardé dans la fiche du patient ; null si une réponse manque. */
export function katzValues(scores, hasDementia) {
  const [home, careHome] = [katzHome(scores), katzCareHome(scores, hasDementia)];
  if (!home) return null;
  const answers = detail(KATZ, scores);
  return [
    { measure_id: 'fluxmed_katz_home', name: 'Katz, forfait à domicile', unit: '', text: home, formula: joinPhrases(answers, ', ') },
    ...(careHome ? [{
      measure_id: 'fluxmed_katz_care_home', name: 'Katz, catégorie en maison de repos', unit: '', text: careHome,
      formula: joinPhrases([...answers, ...(hasDementia ? ['Démence diagnostiquée'] : detail(ORIENTATION, scores))], ', '),
    }] : []),
  ];
}

/**
 * BPCO. Le médecin choisit lui-même le degré et le groupe : calculés par l'app, ils en feraient un dispositif médical
 * (règlement UE 2017/745 ; manuel européen des cas limites, version 5, 1.1.9.2).
 * Libellés : Global Initiative for Chronic Obstructive Lung Disease, « GOLD Report 2027 », version 1.1 du
 * 20 novembre 2026 (goldcopd.org), figures 2.11, 2.12 et 2.14.
 */
export const GOLD_GRADES = [['1', "VEMS d'au moins 80 %"], ['2', 'VEMS de 50 à 79 %'], ['3', 'VEMS de 30 à 49 %'], ['4', 'VEMS sous 30 %']];
export const GOLD_GROUPS = [['A', 'Peu de symptômes, aucune exacerbation'], ['B', 'Plus de symptômes, aucune exacerbation'], ['E', 'Au moins une exacerbation modérée ou sévère en 12 mois']];
export const MMRC = [
  "Essoufflé seulement à l'effort intense",
  'Essoufflé en marchant vite à plat ou en montant une pente légère',
  "Marche à plat plus lentement que les gens de son âge, ou doit s'arrêter à son propre pas",
  "S'arrête après environ 100 mètres ou quelques minutes à plat",
  "Trop essoufflé pour sortir, ou essoufflé en s'habillant",
];

const LIMITS = { ratio: [10, 100], fev1: [5, 200], cat: [0, 40], mmrc: [0, 4], exacerbations: [0, 50] };
const WHOLE = ['cat', 'mmrc', 'exacerbations'];
/** Une valeur tapée est-elle possible ? Une valeur absente l'est toujours. */
export const isGoldPossible = (input) => Object.entries(LIMITS).every(([id, [min, max]]) => input[id] === undefined
  || (input[id] >= min && input[id] <= max && (!WHOLE.includes(id) || Number.isInteger(input[id]))));

/** Le degré et le groupe choisis, avec les chiffres notés ; null si l'un manque ou si un chiffre est impossible. */
export function goldValues({ grade, group, ...input }) {
  if (!grade || !group || !isGoldPossible(input)) return null;
  const { ratio, fev1, cat, mmrc, exacerbations } = input;
  const noted = (value, text) => (value === undefined ? [] : [text]);
  const formula = joinPhrases([
    ...noted(ratio, `VEMS/CVF ${showNumber(ratio)} %`), ...noted(fev1, `VEMS ${showNumber(fev1)} %`), ...noted(cat, `CAT ${cat}`), ...noted(mmrc, `mMRC ${mmrc}`), ...noted(exacerbations, `Exacerbations ${exacerbations}`),
  ], ', ');
  return [
    { measure_id: 'fluxmed_gold', name: 'BPCO, degré et groupe GOLD', unit: '', text: `GOLD ${grade}, ${group}`, ...(formula && { formula }) },
    ...noted(fev1, { measure_id: 'fluxmed_gold_fev1', name: 'VEMS par rapport à la valeur prédite', unit: '%', value: fev1 }),
    ...noted(cat, { measure_id: 'fluxmed_gold_cat', name: 'CAT', unit: 'sur 40', value: cat }),
  ];
}
