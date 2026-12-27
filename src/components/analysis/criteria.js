import { differenceInCalendarDays, differenceInYears, format, isValid, parseISO, startOfMonth, subDays, subMonths, subYears } from 'date-fns';
import { isAbnormal, plain, readNumber, seriesKey } from '../lab/labData.js';
import { fold } from '../measures/formula.js';
import { BASE_MEASURES, showNumber } from '../measures/measures.js';
import { baseKey, measuredValues } from '../measures/measureSeries.js';
import { mergeAllergies, normalizeText, ongoingMedicines, toDrugList } from '../prescriptions/drugSafety.js';
import { PROGRAMS, sameVaccine } from '../recalls/recalls.js';
import { usageRefusal } from '../../lib/patientChoices.js';
import { isMember, isPrivatePatient, keeperOf } from '../../lib/practice.js';
import { codeFinder, codesIn, DRUG_FAMILIES, drugKey, isDrug, isVaccine, problemFinder, VACCINES } from './vocabulary.js';
import { LOCALE } from '../../i18n/language.js';
import { joinPhrases } from '../../i18n/translate.js';

/**
 * Analyse des patients : compter et retrouver ceux qui répondent à des critères choisis par
 * le médecin. Fonctions pures. L'app cherche ce qui est écrit dans les dossiers ; elle ne
 * juge ni ne conseille.
 *
 * Une analyse : { id, name, scope, population: Ligne[], indicator: Ligne[] }.
 *  - une Ligne est une liste de critères reliés par « ou » ; les lignes sont reliées par « et » ;
 *  - `population` dit qui est étudié, `indicator` ce qu'on y cherche. Sans `indicator`, on compte.
 * Un critère : { type, not?, … }. Avec `not`, il retient ceux qui n'y répondent pas.
 */

const iso = (date) => format(date, 'yyyy-MM-dd');
/** Jour local d'une date ou d'un instant ; vide si elle est illisible. */
export const dayOf = (value) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = parseISO(String(value));
  return isValid(date) ? iso(date) : '';
};
const showDay = (day) => (day ? format(parseISO(day), 'dd/MM/yyyy') : '');

// ─── Périodes ───

/** La saison des vaccins d'hiver commence le 1er septembre. */
const seasonStart = (at) => `${Number(at.slice(0, 4)) - (at.slice(5) < '09-01' ? 1 : 0)}-09-01`;

/** Premier et dernier jour d'une période, vue du jour `at`. */
export function rangeOf(period, at) {
  const date = parseISO(at);
  switch (period?.when) {
    case 'last': return [iso(period.unit === 'years' ? subYears(date, period.count) : subMonths(date, period.count)), at];
    case 'since': return [period.from, at];
    case 'between': return [period.from, period.to < at ? period.to : at];
    case 'season': return [seasonStart(at), at];
    default: return ['', at];
  }
}

export function describePeriod(period, at) {
  switch (period?.when) {
    case 'last': {
      const { count, unit } = period;
      if (unit === 'years') return count === 1 ? 'depuis 1 an' : `depuis ${count} ans`;
      return count === 1 ? 'depuis 1 mois' : `depuis ${count} mois`;
    }
    case 'since': return `depuis le ${showDay(period.from)}`;
    case 'between': return `du ${showDay(period.from)} au ${showDay(period.to)}`;
    case 'season': return `depuis le ${showDay(seasonStart(at))}`;
    default: return '';
  }
}

const isPeriod = (period) => !period || !['last', 'since', 'between'].includes(period.when)
  || (period.when === 'last' ? Number.isInteger(period.count) && period.count > 0
    : !!period.from && (period.when === 'since' || (!!period.to && period.from <= period.to)));

// ─── Dossiers ───

/** Champs lus pour chaque fiche : rien de plus que ce que l'analyse utilise. */
export const FIELDS = {
  Patient: ['id', 'name', 'birthDate', 'gender', 'address', 'statut', 'mutuelle', 'bim', 'dmg_au_cabinet', 'dmg_medecin_id', 'antecedents_medicaux', 'allergies', 'medicaments_actuels', 'processing_restricted', 'objections', 'created_by', 'created_by_id', 'cabinet_id', 'partage_medecin_id'],
  Vaccination: ['id', 'patient_id', 'vaccine_name', 'vaccine_type', 'vaccine_code', 'vaccination_date', 'next_dose_date', 'deleted_at'],
  MedicalHistory: ['id', 'patient_id', 'type', 'title', 'icd10_code', 'date_onset', 'is_active', 'deleted_at', 'severity', 'reaction'],
  Prescription: ['id', 'patient_id', 'date_prescription', 'medicaments', 'statut_recip_e', 'tracking_status', 'is_recurring'],
  Allergy: ['id', 'patient_id', 'allergen', 'status', 'severity', 'reaction', 'deleted_at'],
  LabResult: ['id', 'patient_id', 'sample_date', 'status', 'results'],
  VitalSigns: ['id', 'patient_id', 'measured_at', 'own_values', 'notes', ...BASE_MEASURES.map((m) => m.field).filter(Boolean)],
  GrowthMeasurement: ['id', 'patient_id', 'date_mesure', 'poids_kg', 'taille_cm', 'imc', 'perimetre_cranien_cm', 'tension_systolique', 'tension_diastolique', 'frequence_cardiaque', 'temperature'],
  Consultation: ['id', 'patient_id', 'date_consultation', 'diagnostic', 'statut', 'medecin_email'],
  /** Le texte des consultations, lu seulement quand un critère le demande. */
  ConsultationText: ['id', 'patient_id', 'date_consultation', 'statut', 'anamnese', 'examen_clinique'],
  Screening: ['id', 'patient_id', 'program', 'status', 'done_at', 'test', 'created_date'],
  DMG: ['id', 'patient_id', 'statut', 'medecin_dmg_nihii'],
};

/** Entité d'où vient une lecture, quand elle ne porte pas son nom. */
export const SOURCES = { ConsultationText: 'Consultation' };

/** Fiches rangées par patient. `data` : { [entité]: fiches }. */
export function indexData(data) {
  const byPatient = {};
  Object.entries(data).forEach(([entity, records]) => {
    if (entity === 'Patient') return;
    byPatient[entity] = new Map();
    records.forEach((record) => {
      if (record.deleted_at) return;
      if (!byPatient[entity].has(record.patient_id)) byPatient[entity].set(record.patient_id, []);
      byPatient[entity].get(record.patient_id).push(record);
    });
  });
  const measured = new Map();
  const of = (entity, patient) => byPatient[entity]?.get(patient.id) || [];
  return {
    of,
    measuresOf: (patient) => {
      if (!measured.has(patient.id)) measured.set(patient.id, measuredValues(of('VitalSigns', patient), of('GrowthMeasurement', patient)));
      return measured.get(patient.id);
    },
  };
}

// ─── DMG ───

const activeDmg = (patient, index) => index.of('DMG', patient).filter((d) => d.statut === 'ACTIF');
/** Le DMG de ce patient est-il au cabinet ? Ce que le médecin a coché l'emporte. */
export const hasDmg = (patient, index) => (typeof patient.dmg_au_cabinet === 'boolean' ? patient.dmg_au_cabinet : activeDmg(patient, index).length > 0);
const numberOf = (value) => String(value ?? '').replace(/\D/g, '');
/** Ce médecin tient-il ce DMG ? Le nom noté dans la fiche l'emporte ; à défaut, le numéro INAMI du DMG. */
export const keepsDmg = ({ id, numero_inami: inami }, patient, index) => (patient.dmg_medecin_id ? patient.dmg_medecin_id === id
  : !!numberOf(inami) && activeDmg(patient, index).some((d) => numberOf(d.medecin_dmg_nihii) === numberOf(inami)));

// ─── Critères ───

const latestFirst = (read) => (a, b) => String(read(b)).localeCompare(String(read(a)));
/** Fiches dont le jour tombe dans la période, de la plus récente à la plus ancienne (l'heure départage), et la dernière avant `at`. */
function dated(records, read, period, at) {
  const [from, to] = rangeOf(period, at);
  const past = records.map((record, order) => ({ record, order, day: dayOf(read(record)) })).filter(({ day }) => day && day <= at)
    .sort((a, b) => b.day.localeCompare(a.day) || latestFirst((x) => read(x.record))(a, b) || b.order - a.order);
  return { inside: past.filter(({ day }) => day >= from && day <= to), last: past[0] };
}

const withUnit = (value, unit) => [showNumber(value), unit].filter(Boolean).join(' ');
const COMPARISONS = {
  above: { text: ({ value, unit }) => `au moins ${withUnit(value, unit)}`, test: (n, { value }) => n >= value },
  below: { text: ({ value, unit }) => `au plus ${withUnit(value, unit)}`, test: (n, { value }) => n <= value },
  between: { text: ({ value, value2, unit }) => `entre ${showNumber(value)} et ${withUnit(value2, unit)}`, test: (n, { value, value2 }) => n >= value && n <= value2 },
};
/** « HbA1c au moins 7 % depuis 6 mois ». `done` : la valeur existe, quelle qu'elle soit. */
const resultText = (c, at, done) => joinPhrases([c.name, c.op === 'abnormal' ? 'hors normes' : COMPARISONS[c.op]?.text(c) || done, describePeriod(c.period, at)].filter(Boolean), ' ');
const isComparison = ({ op, value, value2 }) => !COMPARISONS[op] || (Number.isFinite(value) && (op !== 'between' || (Number.isFinite(value2) && value <= value2)));

/** Une même analyse porte plusieurs noms selon le labo. */
const LAB_NAMES = [
  ['hba1c', 'hb a1c', 'hemoglobine glyquee', 'hemoglobine a1c'], ['cholesterol ldl', 'ldl cholesterol', 'ldl'], ['cholesterol hdl', 'hdl cholesterol', 'hdl'],
  ['egfr', 'dfg', 'dfge', 'clairance de la creatinine', 'ckd epi'], ['alat (gpt)', 'alat', 'gpt', 'alt'], ['asat (got)', 'asat', 'got', 'ast'], ['psa total', 'psa'], ['cholesterol total', 'cholesterol'],
  ['albuminurie', 'microalbuminurie', 'albumine creatinine', 'albumine kreatinine', 'albumin creatinin', 'microalbumine', 'albumine urinaire', 'albumine urines', 'albumine urine', 'albumine in urine'],
].map((names) => names.map(normalizeText));
/** « Cholestérol non-HDL », « rapport total/HDL », « PSA libre » : ce n'est pas l'analyse demandée. */
const OTHER_LAB = /\b(non|rapport|ratio|libre|index|vldl)\b/;
const holds = (text, words) => ` ${text} `.includes(` ${words} `);
export function isLab(result, name) {
  const [a, b] = [result.name, name].map((text) => normalizeText(text));
  if (!a || !b) return false;
  if (a === b) return true;
  const names = LAB_NAMES.find((list) => list.includes(b));
  if (!names) return false;
  if (names.includes(a)) return true;
  const found = names.filter((known) => known.length > 4 && holds(a, known)).sort((x, y) => y.length - x.length)[0];
  // L'albumine des urines se rend souvent en « rapport albumine/créatinine ».
  const isOther = OTHER_LAB.test(names.includes('albuminurie') ? a.replace(/\b(rapport|ratio|index)\b/g, '') : a);
  // « Cholestérol HDL » contient « cholestérol » sans être le cholestérol total.
  return !!found && !isOther && !LAB_NAMES.some((list) => list !== names && list.some((other) => holds(a, other) && !holds(found, other)));
}
const sameUnit = (a, b) => plain(a).replace(/\s/g, '') === plain(b).replace(/\s/g, '');

const currentDrugs = (patient, index, at) => {
  const now = parseISO(at);
  const drugs = [
    ...toDrugList(patient.medicaments_actuels),
    ...index.of('Prescription', patient)
      .filter((p) => dayOf(p.date_prescription) <= at)
      .flatMap((p) => ongoingMedicines(p, now)),
  ];
  return [...new Map(drugs.map((drug) => [drugKey(drug), drug])).values()];
};
/** Un brouillon n'est ni une visite faite, ni un diagnostic posé. */
const isFinished = (consultation) => consultation.statut !== 'Brouillon';
/** Diagnostic sans les hypothèses : elles sont écrites sous « Diagnostic différentiel », avant les codes. */
export function posedOnly(diagnosis) {
  let isHypothesis = false;
  return String(diagnosis).split('\n').filter((line) => {
    if (/^\s*(Diagnostics? différentiels?|Differenti(ële|aal)[ -]?diagnoses?)\s*:/i.test(line)) isHypothesis = true;
    else if (/\([A-Z][A-Z0-9-]*\)\s*$/.test(line)) isHypothesis = false;
    return !isHypothesis;
  }).join('\n');
}
const isOwnProblem = (history) => !['allergie', 'antecedent_familial'].includes(history.type) && !(history.type === 'maladie_chronique' && history.is_active === false);

/**
 * Ce qui se note en texte ou dans une mesure du médecin. `fields` : où le chercher dans une consultation ;
 * `isEver` : aussi dans les antécédents.
 */
export const NOTED = {
  feet: { label: 'Examen des pieds', fields: ['examen_clinique'], text: /\b(pieds|monofilament|voeten|voetonderzoek)\b/, name: /\b(pieds?|voeten|voetonderzoek)\b/ },
  waist: { label: 'Tour de taille', fields: ['examen_clinique', 'anamnese'], text: /\b(tour de taille|buikomtrek|tailleomtrek|middelomtrek)\b\D{0,12}\d{2,3}/, name: /\b(tour de taille|buikomtrek|tailleomtrek|middelomtrek)\b/ },
  smoking: { label: 'Tabac', fields: ['anamnese', 'examen_clinique'], isEver: true, text: /\b(tabac|tabagi\w+|fume|fumeu\w+|roker|rookt|rookstatus|rookgedrag|roken|tabak)\b/, name: /\b(tabac|tabagi\w+|fumeu\w+|rook\w*|roke\w*)\b/ },
};
/** Un modèle laisse « Pieds: [normaux/anomalies] » tant que le médecin n'a rien écrit : ce n'est pas un examen. */
const written = (text) => String(text || '').replace(/[^\n.,;:]*:?\s*\[[^\]]*\]/g, ' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const drugName = (drug) => (typeof drug === 'string' ? drug : drug.nom_produit || drug.name || '');
const medicines = (n) => (n > 1 ? `${n} médicaments` : `${n} médicament`);
const drugLabel = ({ family, text }) => (family === 'nom' ? text : DRUG_FAMILIES.find((f) => f.id === family)?.label);
const nameOfVaccine = ({ vaccine, text }) => (vaccine === 'AUTRE' ? text : VACCINES.find((v) => v.id === vaccine)?.label);

/**
 * Un type de critère : ce qu'il lit (`reads`), s'il a des dates (`isDated` : son résultat peut
 * se recalculer à un jour passé), son texte, sa validité et sa réponse { ok, why } pour un patient.
 */
export const CRITERIA = {
  age: {
    label: 'Âge', reads: [], isDated: true, group: 'Patient',
    draft: { min: 65 },
    isValid: ({ min, max }) => [min, max].some(Number.isFinite) && !(min > max),
    text: ({ min, max }) => (Number.isFinite(min) ? (Number.isFinite(max) ? `de ${min} à ${max} ans` : `${min} ans et plus`) : `${max} ans au plus`),
    notText: (c) => `pas ${CRITERIA.age.text(c)}`,
    test: ({ min = 0, max = 200 }, patient, index, at) => {
      if (!patient.birthDate) return { ok: false, unknown: true, why: 'Date de naissance inconnue' };
      const age = differenceInYears(parseISO(at), parseISO(patient.birthDate));
      return { ok: age >= min && age <= max, why: `${age} ans` };
    },
  },
  gender: {
    label: 'Sexe', reads: [], isDated: true, group: 'Patient',
    draft: { value: 'female' },
    isValid: ({ value }) => ['female', 'male'].includes(value),
    text: ({ value }) => (value === 'female' ? 'femmes' : 'hommes'),
    test: ({ value }, patient) => ({ ok: patient.gender === value }),
  },
  vaccine: {
    label: 'Vaccin reçu', reads: ['Vaccination'], isDated: true, group: 'Prévention',
    draft: { vaccine: 'GRIPPE', period: { when: 'season' } },
    isValid: (c) => !!c.vaccine && (c.vaccine !== 'AUTRE' || !!c.text?.trim()) && isPeriod(c.period),
    text: (c, at) => `vaccin ${nameOfVaccine(c)} reçu ${describePeriod(c.period, at)}`,
    notText: (c, at) => `sans vaccin ${nameOfVaccine(c)} ${describePeriod(c.period, at)}`,
    test: (c, patient, index, at) => {
      const records = index.of('Vaccination', patient).filter((v) => isVaccine(v, c.vaccine, c.text));
      const { inside: [found], last } = dated(records, (v) => v.vaccination_date, c.period, at);
      const shown = found || last;
      return { ok: !!found, why: shown ? `${shown.record.vaccine_name}, le ${showDay(shown.day)}` : `Vaccin ${nameOfVaccine(c)} : rien d'encodé` };
    },
  },
  vaccineDue: {
    label: 'Rappel de vaccin dépassé', reads: ['Vaccination'], isDated: true, group: 'Prévention',
    draft: {}, isValid: () => true,
    text: () => 'rappel de vaccin dépassé', notText: () => 'aucun rappel de vaccin dépassé',
    test: (c, patient, index, at) => {
      const records = index.of('Vaccination', patient).filter((v) => dayOf(v.vaccination_date) <= at);
      const late = records.filter((v) => v.next_dose_date && v.next_dose_date < at
        && !records.some((other) => other.vaccination_date > v.vaccination_date && sameVaccine(other, v)));
      return { ok: late.length > 0, why: late.map((v) => `${v.vaccine_name}, prévu le ${showDay(v.next_dose_date)}`).join(' ; ') };
    },
  },
  screening: {
    label: 'Dépistage fait', reads: ['Screening'], isDated: true, group: 'Prévention',
    draft: { program: 'COLORECTAL', period: { when: 'last', count: 2, unit: 'years' } },
    isValid: (c) => !!PROGRAMS[c.program] && isPeriod(c.period),
    text: (c, at) => `dépistage « ${PROGRAMS[c.program]?.label} » fait ${describePeriod(c.period, at)}`,
    notText: (c, at) => `sans dépistage « ${PROGRAMS[c.program]?.label} » ${describePeriod(c.period, at)}`,
    test: (c, patient, index, at) => {
      const records = index.of('Screening', patient).filter((s) => s.program === c.program);
      const [latest] = [...records].sort(latestFirst((s) => s.done_at || s.created_date || ''));
      const { inside: [found], last } = dated(records.filter((s) => s.status === 'FAIT'), (s) => s.done_at, c.period, at);
      if (!found && latest?.status === 'NON_CONCERNE') return { ok: false, exempt: true, why: 'Non concerné par ce dépistage' };
      const shown = found || last;
      return { ok: !!found, why: shown ? `${shown.record.test || PROGRAMS[c.program].label}, le ${showDay(shown.day)}` : "Dépistage : rien d'encodé" };
    },
  },
  problem: {
    label: 'Maladie ou antécédent', reads: ['MedicalHistory'], group: 'Santé',
    draft: { text: 'Diabète' },
    isValid: (c) => !!c.text?.trim(),
    text: ({ text }) => `antécédent « ${text} »`, notText: ({ text }) => `sans antécédent « ${text} »`,
    prepare: (c) => problemFinder(c.text),
    test: (c, patient, index, at, find) => {
      const records = index.of('MedicalHistory', patient)
        .filter(isOwnProblem);
      const found = records.map((h) => find(h.title, h.icd10_code)).find(Boolean) || find(patient.antecedents_medicaux);
      return { ok: !!found, why: found || '' };
    },
  },
  coded: {
    label: 'Maladie codée', reads: ['MedicalHistory', 'Consultation'], group: 'Santé',
    draft: { text: 'Diabète' },
    isValid: (c) => !!c.text?.trim(),
    text: ({ text }) => `« ${text} » avec un code`, notText: ({ text }) => `« ${text} » sans code`,
    prepare: (c) => codeFinder(c.text),
    test: (c, patient, index, at, has) => {
      const history = index.of('MedicalHistory', patient).find((h) => isOwnProblem(h) && has(h.icd10_code));
      if (history) return { ok: true, why: `${history.title || ''} (${history.icd10_code})`.trim() };
      const visit = index.of('Consultation', patient).filter((x) => x.diagnostic && isFinished(x))
        .map((x) => ({ x, found: codesIn(posedOnly(x.diagnostic)).find(({ code, system }) => has(code, system)) })).find(({ found }) => found);
      return { ok: !!visit, why: visit ? `${visit.found.code}, consultation du ${showDay(dayOf(visit.x.date_consultation))}` : 'Aucun code' };
    },
  },
  noted: {
    label: 'Pieds, tour de taille ou tabac notés', reads: ['ConsultationText', 'VitalSigns', 'MedicalHistory'], isDated: true, group: 'Santé',
    draft: { what: 'feet', period: { when: 'last', count: 12, unit: 'months' } },
    isValid: (c) => !!NOTED[c.what] && isPeriod(c.period),
    text: (c, at) => `« ${NOTED[c.what]?.label} » noté ${describePeriod(c.period, at)}`,
    notText: (c, at) => `« ${NOTED[c.what]?.label} » pas noté ${describePeriod(c.period, at)}`,
    test: (c, patient, index, at) => {
      const { label, fields, text, name, isEver } = NOTED[c.what];
      const places = [
        ...index.of('ConsultationText', patient).filter((x) => isFinished(x) && fields.some((field) => text.test(written(x[field])))).map((x) => ({ day: x.date_consultation, where: 'consultation' })),
        ...index.measuresOf(patient).filter((v) => name.test(fold(v.name))).map((v) => ({ day: v.date, where: 'mesure' })),
      ];
      const { inside: [found], last } = dated(places, (x) => x.day, c.period, at);
      const shown = found || last;
      if (!found && isEver) {
        const history = index.of('MedicalHistory', patient).find((h) => h.type !== 'antecedent_familial' && text.test(written(h.title)));
        if (history) return { ok: true, why: history.title };
      }
      return { ok: !!found, why: shown ? `${label} : noté le ${showDay(shown.day)}` : `${label} : rien d'encodé` };
    },
  },
  diagnosis: {
    label: 'Diagnostic en consultation', reads: ['Consultation'], isDated: true, group: 'Santé',
    draft: { text: '', period: { when: 'last', count: 12, unit: 'months' } },
    isValid: (c) => !!c.text?.trim() && isPeriod(c.period),
    text: (c, at) => `diagnostic « ${c.text} » en consultation ${describePeriod(c.period, at)}`,
    notText: (c, at) => `sans diagnostic « ${c.text} » en consultation ${describePeriod(c.period, at)}`,
    prepare: (c) => problemFinder(c.text),
    test: (c, patient, index, at, find) => {
      const { inside } = dated(index.of('Consultation', patient).filter((x) => x.diagnostic && isFinished(x)), (x) => x.date_consultation, c.period, at);
      const found = inside.map(({ record, day }) => ({ text: find(posedOnly(record.diagnostic)), day })).find(({ text }) => text);
      return { ok: !!found, why: found ? `${found.text}, le ${showDay(found.day)}` : '' };
    },
  },
  drug: {
    label: 'Médicament', reads: ['Prescription'], group: 'Santé',
    draft: { family: 'anticoagulant', period: null },
    isValid: (c) => !!c.family && (c.family !== 'nom' || !!c.text?.trim()) && isPeriod(c.period),
    text: (c, at) => (c.period ? `${drugLabel(c)} prescrit ${describePeriod(c.period, at)}` : `${drugLabel(c)} en cours`),
    notText: (c, at) => (c.period ? `sans ${drugLabel(c)} prescrit ${describePeriod(c.period, at)}` : `sans ${drugLabel(c)} en cours`),
    test: (c, patient, index, at) => {
      if (!c.period) {
        const found = currentDrugs(patient, index, at).filter((drug) => isDrug(drug, c.family, c.text));
        return { ok: found.length > 0, why: found.map(drugName).join(', ') };
      }
      const { inside } = dated(index.of('Prescription', patient).filter((p) => p.statut_recip_e !== 'Annulé'), (p) => p.date_prescription, c.period, at);
      const found = inside.map(({ record, day }) => ({ drug: (record.medicaments || []).find((drug) => isDrug(drug, c.family, c.text)), day })).find(({ drug }) => drug);
      return { ok: !!found, why: found ? `${drugName(found.drug)}, le ${showDay(found.day)}` : '' };
    },
  },
  drugCount: {
    label: 'Nombre de médicaments', reads: ['Prescription'], group: 'Santé',
    draft: { min: 5 },
    isValid: ({ min }) => Number.isInteger(min) && min > 0,
    text: ({ min }) => `au moins ${medicines(min)} en cours`, notText: ({ min }) => `moins de ${medicines(min)} en cours`,
    test: ({ min }, patient, index, at) => {
      const drugs = currentDrugs(patient, index, at);
      return { ok: drugs.length >= min, why: medicines(drugs.length) + (drugs.length ? ` : ${drugs.map(drugName).join(', ')}` : '') };
    },
  },
  allergy: {
    label: 'Allergie', reads: ['Allergy', 'MedicalHistory'], group: 'Santé',
    draft: { text: '' }, isValid: () => true,
    text: ({ text }) => (text?.trim() ? `allergie « ${text} »` : 'au moins une allergie'),
    notText: ({ text }) => (text?.trim() ? `sans allergie « ${text} »` : 'aucune allergie encodée'),
    test: ({ text }, patient, index) => {
      const wanted = normalizeText(text);
      const found = mergeAllergies({ freeText: patient.allergies, allergies: index.of('Allergy', patient), histories: index.of('MedicalHistory', patient) })
        .filter(({ label }) => !wanted || ` ${normalizeText(label)}`.includes(` ${wanted}`));
      return { ok: found.length > 0, why: found.map((a) => a.label).join(', ') };
    },
  },
  lab: {
    label: 'Résultat de labo', reads: ['LabResult'], isDated: true, group: 'Mesures',
    draft: { name: 'HbA1c', unit: '%', op: 'done', period: { when: 'last', count: 6, unit: 'months' } },
    isValid: (c) => !!c.name && isComparison(c) && isPeriod(c.period),
    text: (c, at) => resultText(c, at, 'faite'),
    notText: (c, at) => (c.op === 'done' ? `sans ${c.name} ${describePeriod(c.period, at)}` : `pas de ${CRITERIA.lab.text(c, at)}`),
    // « Au moins 7 % » porte sur la dernière valeur de la période, pas sur une ancienne.
    test: (c, patient, index, at) => {
      const reports = index.of('LabResult', patient).filter((r) => r.status !== 'archived').flatMap((report) => (report.results || [])
        .filter((r) => isLab(r, c.name) && (!COMPARISONS[c.op] || sameUnit(r.unit, c.unit)))
        .map((result) => ({ ...result, day: report.sample_date, number: result.numeric_value ?? readNumber(result.value) })));
      const { inside: [found], last } = dated(reports, (r) => r.day, c.period, at);
      const shown = (found || last)?.record;
      const ok = !!found && (c.op === 'abnormal' ? isAbnormal(found.record) : COMPARISONS[c.op] ? found.record.number !== null && COMPARISONS[c.op].test(found.record.number, c) : true);
      return { ok, missing: !found, why: shown ? `${shown.name} ${shown.value ?? showNumber(shown.number)} ${shown.unit || ''}`.trim() + `, le ${showDay(dayOf(shown.day))}` : `${c.name} : rien d'encodé` };
    },
  },
  kidney: {
    label: 'eGFR sous 60, confirmé 3 mois après', reads: ['LabResult'], isDated: true, group: 'Mesures',
    draft: {}, isValid: () => true,
    text: () => 'eGFR sous 60, confirmé au moins 3 mois après', notText: () => 'pas d\'eGFR sous 60 confirmé',
    // La dernière valeur, et une autre au moins 90 jours plus tôt.
    test: (c, patient, index, at) => {
      const values = index.of('LabResult', patient).filter((r) => r.status !== 'archived' && dayOf(r.sample_date) && dayOf(r.sample_date) <= at)
        .flatMap((report) => (report.results || []).filter((r) => isLab(r, 'eGFR')).map((r) => ({ day: dayOf(report.sample_date), number: r.numeric_value ?? readNumber(r.value) })))
        .filter(({ number }) => Number.isFinite(number)).sort((a, b) => b.day.localeCompare(a.day));
      const [latest] = values;
      const isLow = ({ number }) => number < 60;
      const earlier = latest && isLow(latest) && values.find((v) => isLow(v) && differenceInCalendarDays(parseISO(latest.day), parseISO(v.day)) >= 90);
      return { ok: !!earlier, why: latest ? `eGFR ${showNumber(latest.number)}, le ${showDay(latest.day)}${earlier ? ` ; ${showNumber(earlier.number)}, le ${showDay(earlier.day)}` : ''}` : "eGFR : rien d'encodé" };
    },
  },
  measure: {
    label: 'Mesure (tension, poids, les vôtres)', reads: ['VitalSigns', 'GrowthMeasurement'], isDated: true, group: 'Mesures',
    draft: { key: baseKey('systolic'), name: BASE_MEASURES.find((m) => m.id === 'systolic').name, unit: 'mmHg', op: 'done', period: { when: 'last', count: 12, unit: 'months' } },
    isValid: (c) => !!c.key && isComparison(c) && isPeriod(c.period),
    text: (c, at) => resultText(c, at, 'mesuré(e)'),
    notText: (c, at) => (c.op === 'done' ? `sans mesure « ${c.name} » ${describePeriod(c.period, at)}` : `pas de ${CRITERIA.measure.text(c, at)}`),
    test: (c, patient, index, at) => {
      const { inside: [found], last } = dated(index.measuresOf(patient).filter((v) => v.key === c.key && v.number !== undefined), (v) => v.date, c.period, at);
      const shown = found || last;
      return { ok: !!found && (!COMPARISONS[c.op] || COMPARISONS[c.op].test(found.record.number, c)), missing: !found, why: shown ? `${c.name} ${showNumber(shown.record.number)} ${c.unit || ''}`.trim() + `, le ${showDay(shown.day)}` : `${c.name} : rien d'encodé` };
    },
  },
  visit: {
    label: 'Vu en consultation', reads: ['Consultation'], isDated: true, group: 'Cabinet',
    draft: { min: 1, period: { when: 'last', count: 12, unit: 'months' } },
    isValid: (c) => Number.isInteger(c.min) && c.min > 0 && isPeriod(c.period),
    text: (c, at) => `vu ${c.min > 1 ? `au moins ${c.min} fois ` : ''}en consultation ${describePeriod(c.period, at)}`,
    notText: (c, at) => `${c.min > 1 ? `vu moins de ${c.min} fois` : 'pas vu'} en consultation ${describePeriod(c.period, at)}`,
    test: (c, patient, index, at) => {
      const { inside, last } = dated(index.of('Consultation', patient).filter(isFinished), (x) => x.date_consultation, c.period, at);
      return { ok: inside.length >= c.min, why: last ? `Dernière consultation le ${showDay(last.day)}${c.min > 1 ? `, ${inside.length} sur la période` : ''}` : 'Aucune consultation encodée' };
    },
  },
  dmg: {
    label: 'DMG au cabinet', reads: ['DMG'], group: 'Cabinet',
    draft: {}, isValid: () => true,
    // `keeper`, `inami` : le médecin qui le tient. L'analyse est la sienne, donc « chez vous ».
    text: (c) => (c.keeper ? 'DMG chez vous' : 'DMG au cabinet'), notText: (c) => (c.keeper ? 'sans DMG chez vous' : 'sans DMG noté au cabinet'),
    test: (c, patient, index) => ({ ok: hasDmg(patient, index) && (!c.keeper || keepsDmg({ id: c.keeper, numero_inami: c.inami }, patient, index)) }),
  },
  bim: {
    label: 'Statut BIM', reads: [], group: 'Cabinet',
    draft: {}, isValid: () => true,
    text: () => 'statut BIM', notText: () => 'sans statut BIM noté',
    test: (c, patient) => ({ ok: patient.bim === true }),
  },
  insurer: {
    label: 'Mutuelle', reads: [], group: 'Cabinet',
    draft: { text: '' }, isValid: (c) => !!c.text?.trim(),
    text: ({ text }) => `mutuelle ${text}`, notText: ({ text }) => `pas à la mutuelle ${text}`,
    test: ({ text }, patient) => ({ ok: !!patient.mutuelle && normalizeText(patient.mutuelle) === normalizeText(text), why: patient.mutuelle || '' }),
  },
  city: {
    label: 'Commune ou code postal', reads: [], group: 'Patient',
    draft: { text: '' }, isValid: (c) => !!c.text?.trim(),
    text: ({ text }) => `à ${text}`, notText: ({ text }) => `pas à ${text}`,
    test: ({ text }, patient) => {
      const home = homeOf(patient);
      return { ok: [home?.city, home?.postalCode].some((value) => value && fold(value).trim() === fold(text).trim()), why: [home?.postalCode, home?.city].filter(Boolean).join(' ') };
    },
  },
};

const homeOf = (patient) => (patient.address || []).find((a) => a?.city || a?.postalCode);

export const isValidCriterion = (criterion) => !!CRITERIA[criterion?.type]?.isValid(criterion);

/** « 65 ans et plus », « sans vaccin Grippe depuis le 01/09/2026 ». */
export function describe(criterion, at = iso(new Date())) {
  const kind = CRITERIA[criterion.type];
  if (!kind) return 'critère inconnu';
  const text = criterion.not ? (kind.notText || ((c) => `pas ${kind.text(c, at)}`))(criterion, at) : kind.text(criterion, at);
  return text.replace(/\s+/g, ' ').trim();
}
export const describeLines = (lines, at) => joinPhrases(lines.map((line) => joinPhrases(line.map((c) => describe(c, at)), ' ou ')), ', et ');
/** Majuscule de début de phrase, sans toucher au reste (« HbA1c »). */
export const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Entités à lire pour une analyse. */
export const entitiesFor = ({ population = [], indicator = [] }) => [
  'Patient', ...new Set([...population, ...indicator].flat().flatMap((c) => CRITERIA[c.type]?.reads || [])),
];

// ─── Calcul ───

/** Prépare des lignes pour les appliquer à un ou beaucoup de patients : (patient, index, at) => { ok, why, … } */
export function compile(lines) {
  const ready = lines.map((line) => line.filter(isValidCriterion).map((c) => ({ c, kind: CRITERIA[c.type], prepared: CRITERIA[c.type].prepare?.(c) }))).filter((line) => line.length);
  return (patient, index, at) => {
    const why = [];
    let ok = true;
    let unknown = false;
    let missing = false;
    let exempt = false;
    for (const line of ready) {
      const answers = line.map(({ c, kind, prepared }) => {
        const answer = kind.test(c, patient, index, at, prepared);
        unknown ||= !!answer.unknown;
        // Un âge inconnu n'est ni « 65 ans et plus » ni « moins de 65 ans ».
        return { ...answer, ok: answer.unknown || answer.exempt ? false : !!answer.ok !== !!c.not };
      });
      const kept = answers.filter((a) => a.ok);
      ok &&= kept.length > 0;
      if (!kept.length && answers.some((a) => a.exempt)) exempt = true;
      if (!kept.length && answers.every((a) => a.missing)) missing = true;
      why.push(...(kept.length ? kept : answers).map((a) => a.why).filter(Boolean));
    }
    return { ok, unknown, missing, exempt, why: [...new Set(why)] };
  };
}

/** Les siens : les dossiers créés par cette personne. */
const isOwn = (patient, user) => (!!patient.created_by && patient.created_by === user.email) || (!!patient.created_by_id && patient.created_by_id === user.id);
/**
 * Ceux de son cabinet. Un médecin peut encore lire des dossiers qu'il a créés dans un ancien
 * cabinet : ils n'entrent pas dans son analyse.
 */
export const isInPractice = (patient, user) => isOwn(patient, user)
  || (isPrivatePatient(patient) ? keeperOf(patient) === user.id
    : [user.id, isMember(user) && user.cabinet_id].includes(patient.cabinet_id));

/**
 * Applique une analyse.
 *
 * `doctors` : adresses des médecins du cabinet, pour signaler les dossiers créés par le secrétariat.
 *
 * @returns {{ population, yes, no, left }} listes de { patient, why, missing? } ; `left` : patients non comptés,
 *   par raison ; `missing` : aucune valeur dans la période, donc ni oui ni non pour « au moins 7 % »
 */
export function runAnalysis(analysis, patients, index, { user = {}, doctors, at = iso(new Date()) } = {}) {
  const inPopulation = compile(analysis.population || []);
  const matches = compile(analysis.indicator || []);
  const left = { objection: 0, inactive: 0, unknownAge: 0, noDoctor: 0, elsewhere: 0, exempt: 0 };
  let population = [];
  patients.forEach((patient) => {
    if (patient.statut === 'Décédé') return;
    if (!isInPractice(patient, user)) { left.elsewhere += 1; return; }
    if (analysis.scope === 'mine' && !isOwn(patient, user)) {
      if (doctors && !doctors.includes(patient.created_by)) left.noDoctor += 1;
      return;
    }
    if (patient.statut === 'Inactif') { left.inactive += 1; return; }
    if (usageRefusal(patient, 'statistiques')) { left.objection += 1; return; }
    const { ok, unknown, exempt, why } = inPopulation(patient, index, at);
    if (ok) population.push({ patient, why });
    else if (exempt) left.exempt += 1;
    else if (unknown) left.unknownAge += 1;
  });
  const hasIndicator = (analysis.indicator || []).flat().some(isValidCriterion);
  const [yes, no] = [[], []];
  if (hasIndicator) {
    population = population.filter((entry) => {
      const { ok, missing, exempt, why } = matches(entry.patient, index, at);
      // Sein retiré, par exemple : ni oui ni non, et personne à rappeler.
      if (exempt) { left.exempt += 1; return false; }
      (ok ? yes : no).push({ patient: entry.patient, missing, why: [...new Set([...why, ...entry.why])] });
      return true;
    });
  }
  return { population, hasIndicator, yes: hasIndicator ? yes : population, no, left };
}

/** L'évolution se recalcule seulement si tout ce qu'on cherche porte une date. */
export const canShowTrend = (analysis) => {
  const criteria = (analysis.indicator || []).flat().filter(isValidCriterion);
  return criteria.some((c) => CRITERIA[c.type].isDated && !['age', 'gender'].includes(c.type)) && criteria.every((c) => CRITERIA[c.type].isDated);
};

/** Combien des patients étudiés aujourd'hui répondaient déjà au critère, à la fin de chaque mois. */
export function trendOf(analysis, population, index, { at = iso(new Date()), months = 12 } = {}) {
  const matches = compile(analysis.indicator);
  const first = startOfMonth(parseISO(at));
  const days = [...Array.from({ length: months - 1 }, (_, i) => iso(subDays(subMonths(first, months - 2 - i), 1))), at];
  return days.map((day) => ({ day, count: population.filter(({ patient }) => matches(patient, index, day).ok).length, total: population.length }));
}

const AGES = [[0, 17, 'Moins de 18 ans'], [18, 44, '18 à 44 ans'], [45, 64, '45 à 64 ans'], [65, 74, '65 à 74 ans'], [75, 200, '75 ans et plus']];
/** Manières de répartir les patients. L'ordre des tranches d'âge est fixe ; les autres vont du plus grand au plus petit. */
export const SPLITS = {
  age: { label: 'Âge', of: (p, at) => { const age = p.birthDate ? differenceInYears(parseISO(at), parseISO(p.birthDate)) : null; return age === null ? 'Âge inconnu' : AGES.find(([min, max]) => age >= min && age <= max)?.[2] || 'Âge inconnu'; } },
  gender: { label: 'Sexe', of: (p) => ({ female: 'Femmes', male: 'Hommes' }[p.gender] || 'Autre ou inconnu') },
  insurer: { label: 'Mutuelle', of: (p) => p.mutuelle?.trim() || 'Non notée' },
  city: { label: 'Commune', of: (p) => { const home = homeOf(p); return home?.city?.trim() || home?.postalCode || 'Non notée'; } },
};
export function split({ population, yes }, by, at = iso(new Date())) {
  const groups = new Map();
  const add = (list, field) => list.forEach(({ patient }) => {
    const name = SPLITS[by].of(patient, at);
    const key = fold(name);
    if (!groups.has(key)) groups.set(key, { name, total: 0, count: 0 });
    groups.get(key)[field] += 1;
  });
  add(population, 'total');
  add(yes, 'count');
  const order = [...AGES.map(([, , name]) => name), 'Âge inconnu'];
  return [...groups.values()].sort((a, b) => (by === 'age' ? order.indexOf(a.name) - order.indexOf(b.name) : b.total - a.total || a.name.localeCompare(b.name, 'fr')));
}

export const percent = (count, total) => (total ? Math.round((count / total) * 1000) / 10 : 0);
export const showPercent = (count, total) => `${percent(count, total).toLocaleString(LOCALE)} %`;

/** Analyses de labo et mesures présentes dans les dossiers, à proposer dans les listes. */
export const labChoices = (reports = []) => {
  const found = new Map();
  reports.forEach((report) => (report.results || []).forEach((r) => { if (r.name) found.set(seriesKey(r), { name: r.name, unit: r.unit || '' }); }));
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
};
