import { addMonths, addYears, differenceInYears, format, parseISO } from 'date-fns';
import { joinPhrases } from '../../i18n/translate.js';
import { usageRefusal } from '../../lib/patientChoices.js';
import { vaccineTimeline } from '../vaccinations/schedule.js';

/**
 * Qui rappeler, et pourquoi : tâches de suivi, vaccins à compléter, vaccins de base, dépistages.
 * Fonctions pures ; les dates sont des textes « yyyy-MM-dd ».
 */

export const OPEN_TASKS = ['PENDING', 'IN_PROGRESS'];
const iso = (date) => format(date, 'yyyy-MM-dd');
/** On prévient un mois à l'avance : le temps de fixer un rendez-vous. */
export const horizon = (today = new Date()) => iso(addMonths(today, 1));

/**
 * Programmes belges de dépistage organisé, pour les personnes sans symptôme ni risque accru.
 *  - sein : mammotest de 50 à 69 ans, tous les 2 ans ;
 *  - colorectal : recherche de sang dans les selles de 50 à 74 ans, tous les 2 ans ;
 *  - col de l'utérus, depuis le 1er janvier 2025 : cytologie de 25 à 29 ans, tous les 3 ans,
 *    puis test HPV de 30 à 64 ans, tous les 5 ans. Le premier test HPV se fait 3 ans après
 *    la dernière cytologie, d'où un délai attaché au test et non à l'âge.
 * Sources : INAMI, « Notre intervention dans le cadre de la détection précoce de certaines
 * affections malignes » ; entités fédérées. Relu en décembre 2026.
 */
export const PROGRAMS = {
  SEIN: { label: 'Cancer du sein', gender: 'female', from: 50, to: 69, tests: [['Mammotest', 2]] },
  COLORECTAL: { label: 'Cancer colorectal', from: 50, to: 74, tests: [['Recherche de sang dans les selles', 2], ['Coloscopie', null]] },
  COL_UTERUS: { label: "Cancer du col de l'utérus", gender: 'female', from: 25, to: 64, tests: [['Test HPV', 5], ['Cytologie (frottis)', 3]] },
};

/** Date du dépistage suivant ; vide quand le délai dépend du résultat (coloscopie). */
export function nextScreening(program, test, doneAt) {
  const years = PROGRAMS[program].tests.find(([name]) => name === test)?.[1];
  return years && doneAt ? iso(addYears(parseISO(doneAt), years)) : '';
}

/** Vaccins et dépistages sont proposés par l'app : ni aux patients partis, ni à ceux qui s'y opposent. */
const canSuggest = (patient) => !!patient && !['Décédé', 'Inactif'].includes(patient.statut) && !usageRefusal(patient, 'rappels');

const ageOf = (patient, today) => (patient?.birthDate ? differenceInYears(today, parseISO(patient.birthDate)) : null);

/** Dépistages à proposer à un patient. `records` : ses fiches Screening. */
export function dueScreenings(patient, records = [], today = new Date()) {
  const age = ageOf(patient, today);
  if (age === null || !canSuggest(patient)) return [];
  return Object.entries(PROGRAMS).flatMap(([program, { label, gender, from, to }]) => {
    if ((gender && patient.gender !== gender) || age < from || age > to) return [];
    const last = records.filter((r) => r.program === program)
      .sort((a, b) => String(b.done_at || b.created_date).localeCompare(String(a.done_at || a.created_date)))[0];
    if (last?.status === 'NON_CONCERNE') return [];
    // Sans date suivante, c'est le médecin qui décide : on ne rappelle pas.
    if (last && (!last.next_due || last.next_due > horizon(today))) return [];
    return [{ kind: 'screening', id: `${patient.id}-${program}`, program, title: label, due: last?.next_due || '', last: last?.done_at || '' }];
  });
}

export const sameVaccine = (a, b) => (a.vaccine_code && a.vaccine_code === b.vaccine_code)
  || (a.vaccine_name || '').trim().toLowerCase() === (b.vaccine_name || '').trim().toLowerCase()
  || (a.vaccine_type && a.vaccine_type !== 'AUTRE' && a.vaccine_type === b.vaccine_type);

/** Vaccins dont la dose suivante est due et n'a pas encore été encodée. */
export function dueVaccines(vaccinations, today = new Date()) {
  const valid = vaccinations.filter((v) => !v.deleted_at);
  return valid
    .filter((v) => v.next_dose_date && v.next_dose_date <= horizon(today))
    .filter((v) => !valid.some((other) => other.patient_id === v.patient_id && other.vaccination_date > v.vaccination_date && sameVaccine(other, v)))
    .map((v) => ({ kind: 'vaccine', id: v.id, patientId: v.patient_id, title: `Vaccin : ${v.vaccine_name}`, due: v.next_dose_date }));
}

/** Les autres vaccins des adultes (COVID-19, pneumocoques, zona, VRS) se lisent dans le dossier. */
const ADULT_RECALLS = ['DTPA', 'GRIPPE'];

/**
 * Vaccins de base à proposer, d'après l'âge : une ligne par âge officiel chez l'enfant, une par vaccin
 * chez l'adulte. Ce qui est « à vérifier » reste dans le dossier. Une date de rappel notée passe par `dueVaccines`.
 */
export function dueBaseVaccines(patient, vaccinations = [], today = new Date()) {
  const timeline = canSuggest(patient) && vaccineTimeline(patient, vaccinations, { today });
  if (!timeline) return [];
  const { isChild, steps } = timeline;
  const due = steps.filter((s) => !s.hasOwnDate && !s.isExtra && (isChild || ADULT_RECALLS.includes(s.vaccine))
    && (['manque', 'proposer'].includes(s.status) || (s.status === 'avenir' && s.from <= horizon(today))));
  const item = (id, list, more) => ({ kind: 'base', id: `${patient.id}-${id}`, title: joinPhrases(list.map((s) => s.name), ', '), age: list[0].age, ...more });
  if (!isChild) return due.map((s) => item(s.vaccine, [s], { due: s.doneAt ? s.from : '', last: s.doneAt || '', isSeasonal: s.vaccine === 'GRIPPE' }));
  return [...new Set(due.map((s) => s.age))].map((age) => {
    const list = due.filter((s) => s.age === age);
    return item(age, list, { due: list.map((s) => s.until).sort()[0], last: '' });
  });
}

/** Tâches ouvertes à faire dans le mois, ou sans date. */
export const dueTasks = (tasks, today = new Date()) => tasks
  .filter((task) => OPEN_TASKS.includes(task.status) && (!task.due_date || task.due_date <= horizon(today)))
  .map((task) => ({ kind: 'task', id: task.id, patientId: task.patient_id, title: task.title, detail: task.description, due: task.due_date || '', task }));

/** Une ligne par patient, avec toutes ses raisons : on ne l'appelle qu'une fois. Les plus en retard d'abord. */
export function groupByPatient(items, patients) {
  const byId = new Map(patients.map((p) => [p.id, p]));
  const groups = new Map();
  items.forEach((item) => {
    const patient = byId.get(item.patientId);
    // Une tâche notée par un médecin est un soin : elle reste, même pour un patient inactif.
    const isCare = item.kind === 'task' && item.task?.source !== 'ANALYSE';
    if (!patient || patient.statut === 'Décédé' || (!isCare && !canSuggest(patient))) return;
    if (!groups.has(patient.id)) groups.set(patient.id, { patient, items: [] });
    groups.get(patient.id).items.push(item);
  });
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
  return [...groups.values()]
    .map((group) => ({ ...group, items: group.items.sort(byDue) }))
    .sort((a, b) => byDue(a.items[0], b.items[0]));
}

/**
 * Rappels dont cette personne s'occupe : ses patients, ses tâches, et les patients
 * qu'aucun médecin du cabinet n'a créés, pour que personne ne soit oublié.
 */
export function isMine({ patient, items }, user, members = []) {
  const doctors = members.filter((m) => m.role !== 'user').map((m) => m.email);
  return patient.created_by === user.email || patient.created_by_id === user.id
    || !doctors.includes(patient.created_by)
    || items.some(({ task }) => task && (task.assigned_to || task.created_by) === user.email);
}
