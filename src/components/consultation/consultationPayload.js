/**
 * Traduction de la saisie de consultation vers les schémas des entités.
 *
 * Base44 refuse un champ absent du schéma ou un champ requis manquant : toute la
 * correspondance est regroupée ici, sans dépendance à l'écran, pour rester vérifiable.
 */
import { add, format, parseISO } from 'date-fns';
import { COLON, LANG } from '../../i18n/language.js';
import { drawingsToKeep } from '../drawings/drawing.js';
import { tr } from '../../i18n/translate.js';
import { ownText } from '../measures/measures.js';

export const CERTIFICATE_LABELS = {
  arret_travail: 'Certificat d\'incapacité de travail',
  aptitude_sport: 'Certificat d\'aptitude au sport',
  bonne_sante: 'Certificat de bonne santé',
  aptitude_conduite: 'Certificat d\'aptitude à la conduite',
  voyage: 'Certificat de voyage',
  personnalise: 'Certificat médical',
};

const num = (value) => {
  const parsed = Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
};

const join = (parts, separator = '\n\n') => parts.filter(Boolean).join(separator);

const day = (value) => format(parseISO(value), 'dd/MM/yyyy');

/** « Suivi : dans un mois », ou le texte sous son titre s'il prend plusieurs lignes. La note s'écrit dans la langue de l'interface. */
const titled = (title, text) => `${tr(title)}${COLON}${text}`;
const under = (title, text) => `${tr(title)}${COLON.trimEnd()}\n${text}`;

/** Titres que `treatmentText` écrit : une consultation reprise les porte déjà, dans une langue ou l'autre. */
const TREATMENT_TITLES = ['Médicaments prescrits', 'Traitement', 'Examens complémentaires', 'Certificat', 'Suivi', 'Renvoi'];
const hasTitle = (text) => TREATMENT_TITLES.some((title) => [title, tr(title)].some((start) => text.startsWith(start)))
  && /^[^\n]*:/.test(text);

/** Ajoute un texte à la suite d'une saisie, sans rien effacer ni répéter. */
export const addText = (current, addition) => (
  addition && !(current || '').includes(addition) ? join([current, addition], '\n') : current || ''
);

/** Constantes vitales, ou null si rien n'a été mesuré. */
export function vitalSignsPayload(vitals, { patientId, consultationId, measuredBy, at }) {
  const measures = {
    systolic_bp: num(vitals.systolic),
    diastolic_bp: num(vitals.diastolic),
    heart_rate: num(vitals.heart_rate),
    temperature: num(vitals.temperature),
    respiratory_rate: num(vitals.respiratory_rate),
    oxygen_saturation: num(vitals.spo2),
    weight: num(vitals.weight),
    height: num(vitals.height),
    glycemia: num(vitals.glycemia),
    // 0 est une vraie réponse ; vide veut dire « pas demandé ».
    pain_score: num(vitals.pain_score),
  };
  if (measures.weight && measures.height) {
    measures.bmi = Number((measures.weight / (measures.height / 100) ** 2).toFixed(1));
  }

  const notes = String(vitals.notes || '').trim();
  const own = vitals.own_values || [];

  const present = Object.fromEntries(
    Object.entries(measures).filter(([, value]) => value !== undefined),
  );
  // Un calcul seul (fréquence maximale selon l'âge) n'est pas une mesure : rien n'a été encodé.
  if (Object.keys(present).length === 0 && !notes && own.every((value) => value.formula)) return null;

  return {
    patient_id: patientId,
    consultation_id: consultationId,
    measured_at: at,
    measured_by: measuredBy,
    ...present,
    ...(own.length ? { own_values: own } : {}),
    ...(notes ? { notes } : {}),
  };
}

const posology = (med) => [med.dosage_prescribed, med.frequency].filter(Boolean).join(' - ')
  || tr('Selon prescription');

/** @param {boolean} draft  brouillon : l'ordonnance et le certificat n'existent pas encore, le texte le dit */
export function treatmentText({ medications = [], carePlan = {}, treatment = '', draft = false }) {
  const followUp = join([carePlan.followup_delay && tr(carePlan.followup_delay), carePlan.followup_notes], '\n');
  const referral = join([carePlan.referral_specialty && tr(carePlan.referral_specialty), carePlan.referral_notes], '\n');
  const sickLeave = carePlan.certificate_type === 'arret_travail' && carePlan.cert_end_date
    && tr(carePlan.cert_start_date
      ? `du ${day(carePlan.cert_start_date)} au ${day(carePlan.cert_end_date)} inclus` : `au ${day(carePlan.cert_end_date)} inclus`);
  return join([
    medications.length > 0 && under(draft ? 'Médicaments prescrits (prévus, ordonnance pas encore créée)' : 'Médicaments prescrits', medications
      .map((m) => `- ${[m.product_name, posology(m), m.duration && tr(m.duration), m.instructions].filter(Boolean).join(', ')}`).join('\n')),
    treatment && (hasTitle(treatment) ? treatment : under('Traitement et conseils', treatment)),
    carePlan.non_drug_treatment && under('Traitement non médicamenteux', carePlan.non_drug_treatment),
    carePlan.lab_orders && under('Examens complémentaires', join([
      carePlan.lab_orders,
      carePlan.lab_clinical_info && titled('Renseignements cliniques', carePlan.lab_clinical_info),
    ], '\n')),
    carePlan.certificate_type && titled(draft ? 'Certificat (prévu, pas encore créé)' : 'Certificat', join([
      join([tr(CERTIFICATE_LABELS[carePlan.certificate_type] || carePlan.certificate_type), sickLeave], ' '),
      carePlan.certificate_notes,
    ], '\n')),
    followUp && titled('Suivi', followUp),
    referral && titled('Renvoi vers un spécialiste', referral),
  ]);
}

const VITAL_LABELS = {
  systolic_bp: ['tension systolique', 'mmHg'],
  diastolic_bp: ['tension diastolique', 'mmHg'],
  heart_rate: ['pouls', 'bpm'],
  temperature: ['température', '°C'],
  respiratory_rate: ['fréquence respiratoire', '/min'],
  oxygen_saturation: ['saturation', '%'],
  weight: ['poids', 'kg'],
  height: ['taille', 'cm'],
  glycemia: ['glycémie', 'mg/dL'],
  pain_score: ['douleur', 'sur 10'],
};

/** Constantes mesurées, en une ligne de texte ; vide s'il n'y en a pas. */
export function vitalsText(vitals) {
  const values = vitalSignsPayload(vitals, {});
  if (!values) return '';
  return join([
    ...Object.entries(VITAL_LABELS)
      .filter(([field]) => values[field] !== undefined)
      .map(([field, [label, unit]]) => `${tr(label)} ${String(values[field]).replace('.', ',')} ${tr(unit)}`),
    ...(values.own_values || []).map((own) => ownText(own)),
    values.notes?.replace(/\n/g, ', '),
  ], ', ');
}

/** Le fichier joint n'est qu'une adresse : la légende d'une photo se garde dans le texte. */
const photoText = (images) => images
  .map((image, index) => {
    const caption = join([image.body_location && tr(image.body_location), image.description], COLON);
    return caption && `${tr('Photo')} ${index + 1}${COLON}${caption}`;
  })
  .filter(Boolean).join('\n');

/**
 * Les codes ICPC-2, CISP-2 et ICD-10 n'ont pas de champ dédié dans
 * Consultation : ils sont ajoutés aux textes plutôt que perdus.
 *
 * @param {boolean} draft  brouillon : tout ce qui est saisi est écrit en texte, car
 *   les constantes, l'ordonnance et la facture ne sont créées qu'à la fin
 */
export function consultationPayload({
  data, diagnosisCodes = [], images = [], drawings = [], medications = [], carePlan = {}, vitals = {}, billingCodes = [],
  patientId, doctorEmail, at, draft = false,
}) {
  // La fiche VitalSigns n'est créée qu'à la fin : le brouillon garde les constantes en texte.
  const measured = draft ? vitalsText(vitals) : '';
  const kept = drawingsToKeep(drawings);
  const codes = diagnosisCodes
    .map((c) => `${c.code} ${tr(c.label || c.description || '')} (${String(c.system || '').toUpperCase()})`.replace(/\s+/g, ' '))
    .join('\n');

  return {
    patient_id: patientId,
    medecin_email: doctorEmail,
    date_consultation: at,
    motif: join([data.motif, data.icpc2_code && `(ICPC-2 ${data.icpc2_code} – ${tr(data.icpc2_label)})`], ' '),
    anamnese: join([
      data.anamnese,
      data.antecedents_pertinents && titled('Antécédents pertinents', data.antecedents_pertinents),
    ]),
    examen_clinique: join([measured && titled('Constantes', measured), data.examen_clinique, photoText(images), kept.map(({ legende }) => legende).join('\n')]),
    diagnostic: join([
      data.diagnostic,
      data.diagnostic_differentiel && titled('Diagnostic différentiel', data.diagnostic_differentiel),
      codes,
    ], '\n'),
    prescriptions: join([
      treatmentText({ medications, carePlan, treatment: data.traitement, draft }),
      draft && billingCodes.length > 0
        && under('Prestations à facturer', billingCodes.map((c) => `- ${join([c.code, (LANG === 'nl' && c.title_nl) || c.title_fr], ' ')}`).join('\n')),
    ]),
    fichiers_joints: images.map((image) => image.url).filter(Boolean),
    dessins: kept,
    statut: draft ? 'Brouillon' : 'Completee',
    last_updated_by: doctorEmail,
  };
}

export function prescriptionMedications(medications) {
  return medications.map((m) => ({
    nom_produit: m.product_name,
    ...(m.cnk ? { cnk: String(m.cnk) } : {}),
    posologie: posology(m),
    duree_traitement: m.duration || '',
    quantite: m.quantity || 1,
    instructions: m.instructions || '',
  }));
}

const FOLLOWUP_DELAYS = {
  '1 semaine': { weeks: 1 },
  '2 semaines': { weeks: 2 },
  '1 mois': { months: 1 },
  '3 mois': { months: 3 },
  '6 mois': { months: 6 },
};

/** Date (AAAA-MM-JJ) qui correspond à un délai de suivi ; vide si le délai n'est pas une durée. */
export const followUpDate = (delay, from = new Date()) =>
  (FOLLOWUP_DELAYS[delay] ? format(add(from, FOLLOWUP_DELAYS[delay]), 'yyyy-MM-dd') : '');

/** Tâches de suivi à créer. Sans date, le plan reste un texte dans la note : l'écran le dit. */
export function followUpTasks(carePlan, { patientId, consultationId, doctorEmail, now = new Date() }) {
  const referral = carePlan.referral_specialty || carePlan.referral_notes;
  return [
    followUpDate(carePlan.followup_delay, now) && {
      task_type: 'SCHEDULE_APPOINTMENT',
      title: 'Revoir le patient',
      description: carePlan.followup_notes,
      due_date: followUpDate(carePlan.followup_delay, now),
    },
    carePlan.lab_orders && carePlan.lab_check_date && {
      task_type: 'LAB_TEST_REMINDER',
      title: 'Vérifier les résultats des examens demandés',
      description: carePlan.lab_orders,
      due_date: carePlan.lab_check_date,
    },
    referral && carePlan.referral_check_date && {
      task_type: 'SPECIALIST_REFERRAL',
      title: `Vérifier la réponse du spécialiste${carePlan.referral_specialty ? ` (${carePlan.referral_specialty})` : ''}`,
      description: carePlan.referral_notes,
      due_date: carePlan.referral_check_date,
    },
  ].filter(Boolean).map((task) => ({
    ...task,
    description: task.description || '',
    patient_id: patientId,
    consultation_id: consultationId,
    assigned_to: doctorEmail,
    status: 'PENDING',
  }));
}

/** Honoraires retenus pour une prestation, en centimes. */
export function lineAmount(code, conventioned) {
  if (conventioned) return code.original_honorarium || code.honorarium || 0;
  return code.is_custom_price ? (code.custom_honorarium || 0) : (code.honorarium || 0);
}

/** Totaux de la facture, en centimes. Le remboursement ne dépasse pas l'honoraire. */
export function invoiceTotals(codes, { conventioned, type }) {
  let total = 0;
  let reimbursed = 0;
  for (const code of codes) {
    const amount = lineAmount(code, conventioned);
    total += amount;
    reimbursed += Math.min(code.reimbursed || 0, amount);
  }
  // Tiers payant (eFact) : la mutuelle règle sa part au médecin. Sinon le
  // patient avance la totalité.
  const insurance = type === 'EFACT' ? reimbursed : 0;
  return { total, reimbursed, insurance, patient: total - insurance };
}
