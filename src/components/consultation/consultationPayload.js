/**
 * Traduction de la saisie de consultation vers les schémas des entités.
 *
 * Base44 refuse un champ absent du schéma ou un champ requis manquant : toute la
 * correspondance est regroupée ici, sans dépendance, pour rester vérifiable.
 */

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
  };
  if (measures.weight && measures.height) {
    measures.bmi = Number((measures.weight / (measures.height / 100) ** 2).toFixed(1));
  }

  // Le schéma n'a pas de champ pour la douleur ni la glycémie.
  const notes = join([
    vitals.pain_score ? `Douleur (EVA) : ${vitals.pain_score}/10` : '',
    vitals.glycemia ? `Glycémie : ${vitals.glycemia} mg/dL` : '',
    vitals.notes,
  ], '\n');

  const present = Object.fromEntries(
    Object.entries(measures).filter(([, value]) => value !== undefined),
  );
  if (Object.keys(present).length === 0 && !notes) return null;

  return {
    patient_id: patientId,
    consultation_id: consultationId,
    measured_at: at,
    measured_by: measuredBy,
    ...present,
    ...(notes ? { notes } : {}),
  };
}

const posology = (med) => [med.dosage_prescribed, med.frequency].filter(Boolean).join(' - ')
  || 'Selon prescription';

export function treatmentText({ medications = [], carePlan = {}, treatment = '' }) {
  const followUp = join([carePlan.followup_delay, carePlan.followup_notes], '\n');
  const referral = join([carePlan.referral_specialty, carePlan.referral_notes], '\n');
  return join([
    medications.length > 0 && `PRESCRIPTIONS:\n${medications
      .map((m) => `• ${[m.product_name, posology(m), m.duration].filter(Boolean).join(' - ')}`).join('\n')}`,
    treatment && `TRAITEMENT ET CONSEILS:\n${treatment}`,
    carePlan.non_drug_treatment && `TRAITEMENT NON-MÉDICAMENTEUX:\n${carePlan.non_drug_treatment}`,
    carePlan.lab_orders && `EXAMENS COMPLÉMENTAIRES:\n${join([
      carePlan.lab_orders,
      carePlan.lab_clinical_info && `Renseignements cliniques : ${carePlan.lab_clinical_info}`,
    ], '\n')}`,
    carePlan.certificate_type && `CERTIFICAT: ${join([
      CERTIFICATE_LABELS[carePlan.certificate_type] || carePlan.certificate_type,
      carePlan.certificate_notes,
    ], '\n')}`,
    followUp && `SUIVI: ${followUp}`,
    referral && `RÉFÉRÉ: ${referral}`,
  ]);
}

/**
 * Les codes ICPC-2, CISP-2 et ICD-10 n'ont pas de champ dédié dans
 * Consultation : ils sont ajoutés aux textes plutôt que perdus.
 */
export function consultationPayload({
  data, diagnosisCodes = [], images = [], medications = [], carePlan = {}, patientId, doctorEmail, at,
}) {
  const codes = diagnosisCodes
    .map((c) => `${c.code} ${c.label || c.description || ''} (${String(c.system || '').toUpperCase()})`.replace(/\s+/g, ' '))
    .join('\n');

  return {
    patient_id: patientId,
    medecin_email: doctorEmail,
    date_consultation: at,
    motif: join([data.motif, data.icpc2_code && `(ICPC-2 ${data.icpc2_code} – ${data.icpc2_label})`], ' '),
    anamnese: join([
      data.anamnese,
      data.antecedents_pertinents && `Antécédents pertinents : ${data.antecedents_pertinents}`,
    ]),
    examen_clinique: data.examen_clinique || '',
    diagnostic: join([
      data.diagnostic,
      data.diagnostic_differentiel && `Diagnostic différentiel : ${data.diagnostic_differentiel}`,
      codes,
    ], '\n'),
    prescriptions: treatmentText({ medications, carePlan, treatment: data.traitement }),
    fichiers_joints: images.map((image) => image.url).filter(Boolean),
    statut: 'Completee',
    last_updated_by: doctorEmail,
  };
}

export function prescriptionMedications(medications) {
  return medications.map((m) => ({
    nom_produit: m.product_name,
    ...(m.cnk ? { cnk: String(m.cnk) } : {}),
    posologie: posology(m),
    duree_traitement: m.duration || '',
    quantite: 1,
    instructions: m.instructions || '',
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
