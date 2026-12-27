import { LANG } from '../../i18n/language.js';

/**
 * Le texte de posologie que l'app écrit pour le médecin, et sa relecture. Fonctions pures.
 * Ce texte s'imprime sur l'ordonnance : il est donc écrit dans la langue de l'interface, et relu dans les trois.
 */
export const MOMENTS = ['morning', 'noon', 'evening', 'night'];
const WORDS = {
  fr: {
    day: '1x/jour', moments: ['matin', 'midi', 'soir', 'coucher'], food: { before: 'avant repas', during: 'pendant repas', after: 'après repas' },
    during: 'pendant', then: 'puis', units: { jours: ['jour', 'jours'], semaines: ['semaine', 'semaines'], mois: ['mois', 'mois'] },
  },
  nl: {
    day: '1x/dag', moments: ['ochtend', 'middag', 'avond', 'slapengaan'], food: { before: 'voor de maaltijd', during: 'tijdens de maaltijd', after: 'na de maaltijd' },
    during: 'gedurende', then: 'daarna', units: { jours: ['dag', 'dagen'], semaines: ['week', 'weken'], mois: ['maand', 'maanden'] },
  },
  en: {
    day: '1x/day', moments: ['morning', 'noon', 'evening', 'bedtime'], food: { before: 'before meals', during: 'with meals', after: 'after meals' },
    during: 'for', then: 'then', units: { jours: ['day', 'days'], semaines: ['week', 'weeks'], mois: ['month', 'months'] },
  },
};
const ALL = Object.values(WORDS);
const FOODS = ALL.flatMap(({ food }) => Object.values(food));

/** « 1 matin, 1 soir, après repas » */
export function scheduleText(schedule, food, lang = LANG) {
  const words = WORDS[lang];
  const taken = MOMENTS.map((id, i) => schedule[id] > 0 && `${schedule[id]} ${words.moments[i]}`).filter(Boolean);
  if (!taken.length) return '';
  const total = MOMENTS.reduce((sum, id) => sum + (schedule[id] || 0), 0);
  const text = total === 1 ? `${words.day} (${taken[0]})` : taken.join(', ');
  return words.food[food] ? `${text}, ${words.food[food]}` : text;
}

/** Remplace seulement la mention des repas d'une posologie tapée à la main. */
export function withFood(posology, food, lang = LANG) {
  const known = FOODS.find((text) => posology.trimEnd().endsWith(text));
  const base = known ? posology.trimEnd().slice(0, -known.length).replace(/,?\s*$/, '') : posology;
  return [base, WORDS[lang].food[food]].filter(Boolean).join(', ');
}

/** « before », « during », « after », ou rien si la posologie ne parle pas des repas. */
export const foodOf = (posology) => ALL.flatMap(({ food }) => Object.entries(food)).find(([, text]) => String(posology || '').trim().toLowerCase().endsWith(text))?.[0];

// ─── Relecture ───
const readers = ALL.map(({ day, moments, food }) => {
  const moment = `(?:${moments.join('|')})`;
  return {
    moments, moment,
    once: new RegExp(`^${day.replace('/', '\\/')} \\((\\d+ [a-z]+)\\)`),
    each: new RegExp(`^\\d+ ${moment}(?:, \\d+ ${moment})*(?:, (?:${Object.values(food).join('|')}))?$`),
    same: new RegExp(`^(\\d+) (?:le |au |'s )?(${moment}(?:(?:, | et | en | and )(?:le |au |'s )?${moment})*)$`),
  };
});
const KEYS = WORDS.fr.moments;

/**
 * Quantité à chaque moment de la journée, seulement quand toute la posologie se lit sans aucun doute
 * (« 1 matin, 2 soir », « 1 matin et soir »). Sinon null : le texte suffit.
 *
 * @returns {Record<string, string> | null}  clés : matin, midi, soir, coucher
 */
export function momentsOf(posology) {
  const given = String(posology || '').trim().toLowerCase();
  for (const { moments, moment, once, each, same } of readers) {
    const text = given.replace(once, '$1');
    const key = (word) => KEYS[moments.indexOf(word)];
    const pairs = each.test(text) ? [...text.matchAll(new RegExp(`(\\d+) (${moment})`, 'g'))].map(([, count, word]) => [key(word), count])
      : same.test(text) ? (([, count, list]) => list.match(new RegExp(moment, 'g')).map((word) => [key(word), count]))(same.exec(text)) : [];
    if (pairs.length && new Set(pairs.map(([word]) => word)).size === pairs.length) return Object.fromEntries(pairs);
  }
  return null;
}

// ─── Dose qui change par paliers ───
const DAYS = { jours: 1, semaines: 7, mois: 30 };
export const emptyStep = () => ({ dose: '', count: '', unit: 'jours' });
export const isStepReady = ({ dose, count }) => !!dose.trim() && Number(count) > 0;

/** « 16 mg le matin pendant 5 jours, puis 8 mg le matin pendant 5 jours » */
export function stepsText(steps, lang = LANG) {
  const { during, then, units } = WORDS[lang];
  return steps.filter(isStepReady).map(({ dose, count, unit }) => `${dose.trim()} ${during} ${Number(count)} ${units[unit][Number(count) > 1 ? 1 : 0]}`).join(`, ${then} `);
}

/** Durée de tous les paliers, dans leur unité si elle est commune. */
export function stepsDuration(steps) {
  const ready = steps.filter(isStepReady);
  if (!ready.length) return '';
  const same = ready.every(({ unit }) => unit === ready[0].unit);
  const total = ready.reduce((sum, { count, unit }) => sum + Number(count) * (same ? 1 : DAYS[unit]), 0);
  return `${total} ${same ? ready[0].unit : 'jours'}`;
}

/** Les paliers d'un texte écrit par `stepsText`, ou null. */
export function readSteps(posology) {
  for (const { during, then, units } of ALL) {
    const parts = String(posology || '').split(`, ${then} `);
    const found = parts.length > 1 && parts.map((part) => {
      const [, dose, count, word] = new RegExp(`^(.+) ${during} (\\d+) (\\S+)$`).exec(part) || [];
      const unit = Object.keys(units).find((key) => units[key].includes(word));
      return unit && { dose, count, unit };
    });
    if (found && found.every(Boolean)) return found;
  }
  return null;
}

/** Un palier par ligne, pour le papier. */
export const stepLines = (posology) => {
  const steps = readSteps(posology);
  if (!steps) return null;
  const { then } = ALL.find((words) => posology.includes(`, ${words.then} `));
  return posology.split(`, ${then} `).map((part, i) => (i ? `${then} ${part}` : part));
};
