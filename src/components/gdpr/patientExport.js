import { base44 } from '@/api/base44Client';
import { formatCents, invoiceStatusLabel } from '@/components/facturation/invoiceUtils';
import { drawingSvg } from '@/components/drawings/drawingExport';
import { fetchAll } from './fetchAll';
import { paragraphs, fields, numberText, table } from './printDoc';
import { showDate } from './rightsRequests';
import { getPatientNISS } from '@/components/prescriptions/prescriptionService';
import { isReminded, LANGUAGES } from '@/lib/patientEmailText';
import { physicianName } from '@/lib/names';
import { isPrivatePatient } from '@/lib/practice';
import { showNumber } from '@/components/measures/measures';
import { relationLabel } from '@/components/patients/family';
import { LOCALE } from '@/i18n/language';
import { tr } from '@/i18n/translate';
import { named } from './readableCodes';
import { kindLabel, readableAnswers } from '@/components/questionnaire/answers';
import { STATUSES, TRAJECTORIES } from '@/data/careTrajectories';
import { OUTCOMES, STATUSES as PREGNANCY_STATUSES } from '@/components/pregnancy/pregnancy';
import { actOf, PLACES, rhythmOf, WOUND_FIELDS } from '@/components/nursing/acts';

const medicines = (list, name, duration) => (list || [])
  .map((m) => [m[name], m.posologie, m[duration] && `pendant ${m[duration]}`].filter(Boolean).join(', '))
  .join('\n');

const norms = (r) => {
  if (r.reference_range) return r.reference_range;
  if (r.reference_low != null && r.reference_high != null) return `de ${numberText(r.reference_low)} à ${numberText(r.reference_high)}`;
  if (r.reference_low != null) return `à partir de ${numberText(r.reference_low)}`;
  return r.reference_high != null ? `jusqu'à ${numberText(r.reference_high)}` : '';
};

const results = (list) => (list || [])
  .map((r) => `${r.name || r.code || 'Analyse'} : ${[numberText(r.value ?? r.numeric_value), r.unit].filter((v) => v != null && v !== '').join(' ')}${norms(r) ? ` (référence ${norms(r)})` : ''}${r.comment ? `, ${r.comment}` : ''}`)
  .join('\n');

const yesNo = (value) => (value === undefined || value === null ? '' : value ? 'Oui' : 'Non');

/**
 * Ce que contient l'export d'un patient, dans l'ordre d'impression.
 * `date` : champ de date du titre. `rows` : libellé et valeur de chaque ligne.
 * `list` : une ligne de tableau par élément, sans son contenu.
 * `query` : recherche à faire quand `patient_id` ne suffit pas. `isHis` : faux pour ce qui concerne aussi un autre patient.
 */
export const SECTIONS = [
  { entity: 'FamilyLink', label: 'Famille et proches', date: 'created_date',
    query: (id) => ({ $or: [{ patient_id: id }, { related_patient_id: id }] }), isHis: (r) => !r.related_patient_id, rows: (r) => [
      ['Lien', relationLabel(r.relation, r.related_gender, r.relation_note)], ['Nom', r.related_name], ['Téléphone', r.related_phone],
    ] },
  { entity: 'Allergy', label: 'Allergies et intolérances', date: 'onset_date', rows: (r) => [
    ['Allergène', r.allergen], ['Réaction', r.reaction], ['Gravité', named('severity', r.severity)], ['État', named('allergy', r.status)], ['Vérifiée', yesNo(r.verified)], ['Notes', r.notes],
  ] },
  { entity: 'MedicalHistory', label: 'Antécédents', date: 'date_onset', rows: (r) => [
    ['Intitulé', r.title], ['Type', named('history', r.type)], ['Description', r.description], ['Fin', showDate(r.date_end)], ['Réaction', r.reaction], ['Parent concerné', named('relative', r.family_member)], ['Notes', r.notes],
  ] },
  { entity: 'Vaccination', label: 'Vaccins', date: 'vaccination_date', rows: (r) => [
    ['Vaccin', r.vaccine_name], ['Dose', r.dose_number], ['Lot', r.lot_number], ['Prochaine dose', showDate(r.next_dose_date)], ['Administré par', r.administered_by], ['Effets observés', r.side_effects], ['Notes', r.notes],
  ] },
  { entity: 'Consultation', label: 'Consultations', date: 'date_consultation', pictures: (r) => (r.dessins || []).map(drawingSvg).join(''), rows: (r) => [
    ['État', r.statut === 'Brouillon' ? 'Brouillon, non terminé : rien ici n\'est confirmé' : ''], ['Médecin', r.medecin_email], ['Motif', r.motif], ['Anamnèse', r.anamnese], ['Examen', r.examen_clinique], ['Diagnostic', r.diagnostic], ['Traitement', r.prescriptions],
  ] },
  { entity: 'ConsultationNote', label: 'Notes de consultation', date: 'date_consultation', rows: (r) => [
    ['Médecin', r.medecin], ['Motif', r.motif_consultation], ['Anamnèse', r.anamnese], ['Examen', r.examen_clinique], ['Diagnostic', r.diagnostic], ['Traitement', r.traitement_prescrit], ['Examens demandés', r.examens_demandes], ['Suivi', r.notes_suivi],
  ] },
  { entity: 'ClinicalNote', label: 'Notes cliniques', date: 'created_date', rows: (r) => [
    ['Titre', r.title], ['Contenu', r.content],
  ] },
  { entity: 'VisitQuestionnaire', label: 'Questionnaires remplis par le patient', date: 'submitted_at',
    query: (id) => ({ patient_id: id, status: 'rempli' }), rows: (r) => [
      ['Questionnaire', kindLabel(r.kind)], ...readableAnswers(r).map(({ label, value }) => [label, value]),
    ] },
  { entity: 'PatientChat', label: 'Accord pour les messages en ligne', date: 'accord_le', rows: (r) => [
    ['Noté par', r.accord_par], ['État', r.status === 'ouvert' ? 'Conversation ouverte' : 'Conversation fermée'],
  ] },
  { entity: 'PatientChatMessage', label: 'Messages avec le patient', date: 'sent_at', rows: (r) => [
    ['De', r.from === 'patient' ? 'Patient' : r.author_name], ['Message', r.text],
  ] },
  { entity: 'VitalSigns', label: 'Paramètres mesurés', date: 'measured_at', rows: (r) => [
    ['Tension', r.systolic_bp && r.diastolic_bp && `${r.systolic_bp}/${r.diastolic_bp} mmHg`], ['Pouls', r.heart_rate], ['Température (°C)', r.temperature], ['Saturation (%)', r.oxygen_saturation], ['Poids (kg)', r.weight], ['Taille (cm)', r.height], ['IMC', r.bmi && showNumber(r.bmi)], ['Respiration (/min)', r.respiratory_rate], ['Glycémie (mg/dL)', r.glycemia], ['Douleur', r.pain_score != null && `${r.pain_score} sur 10`],
    ...(r.own_values || []).map((own) => [own.unit ? `${own.name} (${own.unit})` : own.name, [own.text || showNumber(own.value), own.formula && `(${own.formula})`].filter(Boolean).join(' ')]), ['Notes', r.notes],
  ] },
  { entity: 'NursingCare', label: 'Soins infirmiers', date: 'fait_le', rows: (r) => [
    ['Soins', (r.actes || []).map((act) => actOf(act).label).join(', ')], ['Fait par', r.infirmier_nom], ['Où', PLACES.find(([key]) => key === r.lieu)?.[1]],
    ...WOUND_FIELDS.map(([key, label]) => [label, r.plaie?.[key]]), ['Observations', r.observations],
    ['Médecin', r.medecin_nom], ['Selon', r.base === 'procedure' ? 'La procédure écrite du cabinet' : ''], ['Lu par', r.vu_par], ['Retiré', r.retire_motif],
  ] },
  { entity: 'NursingOrder', label: 'Soins demandés', date: 'created_date', rows: (r) => [
    ['Soin', actOf(r.acte).label], ['Précisions', r.precisions], ['Combien de fois', rhythmOf(r.tous_les)], ["Jusqu'au", showDate(r.jusqu_au)], ['Médecin', r.medecin_nom], ['Arrêté par', r.arrete_par],
  ] },
  { entity: 'GrowthMeasurement', label: 'Croissance', date: 'date_mesure', rows: (r) => [
    ['Poids (kg)', r.poids_kg], ['Taille (cm)', r.taille_cm], ['Périmètre crânien (cm)', r.perimetre_cranien_cm], ['IMC', r.imc && showNumber(r.imc)], ['Tension', r.tension_systolique && r.tension_diastolique && `${r.tension_systolique}/${r.tension_diastolique} mmHg`], ['Pouls', r.frequence_cardiaque], ['Température (°C)', r.temperature], ['Notes', r.notes],
  ] },
  { entity: 'Prescription', label: 'Ordonnances', date: 'date_prescription', rows: (r) => [
    ['Médecin', r.medecin_email], ['Médicaments', medicines(r.medicaments, 'nom_produit', 'duree_traitement')],
  ] },
  { entity: 'EPrescription', label: 'Ordonnances électroniques', date: 'date_prescription', rows: (r) => [
    ['Médecin', r.medecin_nom || r.medecin_email], ['Médicaments', medicines((r.medicaments || []).map((m) => ({ ...m, duree: m.duree_jours && `${m.duree_jours} jours` })), 'nom', 'duree')],
  ] },
  { entity: 'LabResult', label: 'Résultats de laboratoire', date: 'sample_date', rows: (r) => [
    ['Laboratoire', r.laboratory_name], ['Reçu le', showDate(r.result_date || r.received_date)], ['Résultats', results(r.results)], ['Document joint', r.pdf_url && 'oui, à demander au cabinet'], ['Notes', r.notes],
  ] },
  { entity: 'Screening', label: 'Dépistages', date: 'done_at', rows: (r) => [
    ['Programme', { SEIN: 'Cancer du sein', COLORECTAL: 'Cancer colorectal', COL_UTERUS: "Cancer du col de l'utérus" }[r.program]], ['Non concerné', r.status === 'NON_CONCERNE' && 'oui'], ['Test', r.test], ['Prochain', showDate(r.next_due)], ['Notes', r.notes],
  ] },
  { entity: 'CareTrajectory', label: 'Trajets de soins de la mutualité', date: 'start_date', rows: (r) => [
    ['Trajet', TRAJECTORIES[r.kind]?.label], ['État', STATUSES[r.status]], ['Fin', showDate(r.end_date)], ['Spécialiste', r.specialist_name], ['Dernière consultation chez le spécialiste', showDate(r.specialist_seen_on)],
  ] },
  { entity: 'Pregnancy', label: 'Grossesses', date: 'dernieres_regles', rows: (r) => [
    ['État', PREGNANCY_STATUSES[r.statut]], ['Terme prévu', showDate(r.terme)], ['Grossesses, avec celle-ci', r.gestite], ['Accouchements avant', r.parite], ['Fin', showDate(r.fin)], ['Fin de la grossesse', OUTCOMES[r.issue]],
  ] },
  { entity: 'TreatmentPlan', label: 'Plans de traitement', date: 'start_date', rows: (r) => [
    ['Titre', r.title], ['Affection', r.condition], ['Description', r.description], ['Notes', r.notes],
  ] },
  { entity: 'MedexCertificate', label: "Certificats d'incapacité", date: 'date_debut', rows: (r) => [
    ['Type', named('certificate', r.type)], ['Fin', showDate(r.date_fin)], ['Motif', r.motif_description], ['Notes', r.notes],
  ] },
  { entity: 'ChapterIVRequest', label: 'Demandes de remboursement (chapitre IV)', date: 'created_date', rows: (r) => [
    ['Médicament', r.medication_name], ['Diagnostic', r.diagnosis_description], ['Justification', r.justification], ['État', named('chapterIV', r.status)],
  ] },
  { entity: 'MedicalReport', label: 'Rapports médicaux', date: 'date_rapport', rows: (r) => [
    ['Titre', r.title], ['Diagnostic', r.diagnostic], ['Traitement', r.traitement], ['Observations', r.observations], ['Conclusion', r.conclusion],
  ] },
  { entity: 'Document', label: 'Documents rédigés', date: 'created_date', list: true, name: (r) => r.title, type: (r) => named('document', r.type) },
  { entity: 'PatientDocument', label: 'Documents reçus', date: 'document_date', list: true, name: (r) => r.title || r.file_name, type: (r) => named('document', r.document_type) },
  { entity: 'SecureDocument', label: 'Fichiers privés', date: 'document_date', list: true, name: (r) => r.file_name, type: (r) => named('document', r.document_type) },
  { entity: 'RendezVous', label: 'Rendez-vous', date: 'date', rows: (r) => [
    ['Heure', r.heure_debut], ['Arrivée', r.arrive_a && new Date(r.arrive_a).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })], ['Médecin', r.medecin_assigne], ['Type', r.type_consultation], ['Motif', r.motif], ['Notes', r.notes_rdv], ['État', r.statut], ['Rappel envoyé', isReminded(r) && showDate(r.rappel_envoye_le)],
  ] },
  { entity: 'PatientCommunication', label: 'Messages au patient', date: 'sent_at', rows: (r) => [
    ['Objet', r.subject], ['Contenu', r.content], ['État', named('message', r.status)],
  ] },
  { entity: 'Invoice', label: 'Factures', date: 'invoice_date', rows: (r) => [
    ['Numéro', r.invoice_number], ['Total', formatCents(r.total_amount)], ['État', r.status && invoiceStatusLabel(r.status)], ['Prestations', (r.invoice_lines || []).map((l) => [l.nomenclature_code, l.description].filter(Boolean).join(' ')).join('\n')],
  ] },
  // Détaillés dans le fichier JSON seulement ; l'impression en donne le nombre.
  { entity: 'Sumehr', label: 'Résumés de santé (SumEHR)' },
  { entity: 'DMG', label: 'Dossier médical global' },
  { entity: 'Annexe82', label: "Demandes d'imagerie" },
  { entity: 'FollowUpReport', label: 'Rapports de suivi' },
  { entity: 'GeneratedReport', label: 'Rapports générés' },
  { entity: 'FollowUpTask', label: 'Tâches de suivi' },
  { entity: 'CareGoal', label: 'Objectifs de soins' },
  { entity: 'TherapeuticGoal', label: 'Objectifs thérapeutiques' },
  { entity: 'TreatmentProgress', label: 'Suivi des traitements' },
  { entity: 'PatientMessage', label: 'Messages du suivi' },
  { entity: 'PatientReminder', label: 'Rappels' },
  { entity: 'PrescriptionReminder', label: 'Rappels de traitement' },
  { entity: 'PrescriptionRenewalRequest', label: 'Demandes de renouvellement' },
  { entity: 'PatientPathwayEnrollment', label: 'Trajets de soins' },
  { entity: 'TimelineEvent', label: 'Historique du dossier' },
  { entity: 'Assurabilite', label: 'Assurabilité' },
  { entity: 'Payment', label: 'Paiements' },
  { entity: 'CreditNote', label: 'Notes de crédit' },
  { entity: 'TiersPayantFacture', label: 'Factures à la mutuelle' },
  { entity: 'PaymentReminder', label: 'Rappels de paiement' },
  { entity: 'RecurringInvoice', label: 'Factures répétées' },
  { entity: 'MyCareNetTransaction', label: 'Échanges avec la mutuelle (MyCareNet)' },
  { entity: 'EHealthBoxMessage', label: 'Messages eHealthBox', query: (id) => ({ assigned_to_patient_id: id }) },
  { entity: 'TeleconsultationSession', label: 'Téléconsultations' },
  { entity: 'ClinicalCalculator', label: 'Calculs cliniques' },
  { entity: 'ClinicalRecommendation', label: "Propositions de l'IA" },
  { entity: 'TriageAssessment', label: 'Évaluations de l\'urgence' },
  { entity: 'SignatureRequest', label: 'Demandes de signature' },
  { entity: 'Notification', label: 'Alertes du cabinet à son sujet' },
  { entity: 'PatientRightsRequest', label: 'Demandes liées aux droits du patient' },
];

/** Tout ce que l'utilisateur a le droit de lire sur ce patient. `only` : seulement ces entités. */
export async function collectPatientData(patientId, { only } = {}) {
  const [patient] = await base44.entities.Patient.filter({ id: patientId });
  if (!patient) throw new Error("Le dossier n'est plus accessible");

  const sections = [];
  // Une lecture après l'autre : une trentaine de demandes à la fois seraient refusées.
  for (const section of only ? SECTIONS.filter(({ entity }) => only.includes(entity)) : SECTIONS) {
    try {
      const { records, complete } = await fetchAll(section.entity, section.query?.(patientId) || { patient_id: patientId });
      const his = section.isHis ? records.filter(section.isHis) : records;
      sections.push({ ...section, records: his, complete, leftOut: records.length - his.length });
    } catch (error) {
      console.error(`Export du patient, ${section.entity} illisible :`, error);
      sections.push({ ...section, records: [], complete: false });
    }
  }
  return {
    patient,
    sections,
    incomplete: sections.filter((s) => !s.complete).map((s) => s.label),
    // À dire à l'écran seulement : l'écrire dans la copie révélerait que ces personnes sont aussi patientes.
    relatives: sections.find((s) => s.entity === 'FamilyLink')?.leftOut || 0,
  };
}

/**
 * La même chose pour plusieurs patients, lus ensemble : vingt lectures pour cinquante dossiers, pas mille.
 *
 * @returns {Promise<Map<string, object>>}  par patient, ce que rend `collectPatientData`
 */
export async function collectManyPatients(patientIds, { only }) {
  const ids = { $in: patientIds };
  const { records: patients } = await fetchAll('Patient', { id: ids });
  const all = new Map(patients.map((patient) => [patient.id, { patient, sections: [], incomplete: [], relatives: 0 }]));
  for (const section of SECTIONS.filter(({ entity }) => only.includes(entity))) {
    const { records, complete } = await fetchAll(section.entity, section.query?.(ids) || { patient_id: ids }).catch((error) => {
      console.error(`Export groupé, ${section.entity} illisible :`, error);
      return { records: [], complete: false };
    });
    all.forEach((found, id) => {
      const theirs = records.filter((r) => r.patient_id === id || r.related_patient_id === id);
      const his = section.isHis ? theirs.filter(section.isHis) : theirs;
      found.sections.push({ ...section, records: his, complete, leftOut: theirs.length - his.length });
      if (!complete) found.incomplete.push(section.label);
      if (section.entity === 'FamilyLink') found.relatives = theirs.length - his.length;
    });
  }
  return all;
}

const READ_LIMIT = "Cet export contient ce que la personne qui l'a créé a le droit de lire. Ce qu'un autre médecin du cabinet garde pour lui peut manquer : consultations non terminées, notes personnelles, messages au patient, fichiers privés et factures. Demandez-lui sa part.";

/** Avertissements à faire figurer sur l'export. */
export const exportWarnings = ({ incomplete }) => [
  READ_LIMIT,
  incomplete.length > 0 && `Attention, liste incomplète : ${incomplete.join(', ')}. Recommencez l'export.`,
].filter(Boolean);

/** Un code ou un jeton ouvre un accès : il ne fait pas partie des données du patient. */
const isAccessKey = (name) => /token|access_code|connection_info/.test(name);

export const toJson = (data) => JSON.stringify({
  exporte_le: new Date().toISOString(),
  avertissements: exportWarnings(data),
  patient: data.patient,
  // `draft_data` est l'état de l'écran de saisie : le même contenu est déjà dans les champs lisibles.
  ...Object.fromEntries(data.sections.map((s) => [s.entity, s.records.map(({ draft_data, ...record }) => record)])),
}, (name, value) => (isAccessKey(name) ? undefined : value), 2);

const byDate = (field) => (a, b) => String(b[field] || '').localeCompare(String(a[field] || ''));

const archived = (record) => (record.deleted_at
  ? `Archivé le ${showDate(record.deleted_at)}${record.deletion_reason ? ` : ${record.deletion_reason}` : ''}`
  : '');

const sectionHtml = ({ label, records, complete, date, list, name, type, rows, pictures }) => {
  const title = `<h2>${tr(label)} (${records.length}${complete ? '' : `, ${tr('liste incomplète')}`})</h2>`;
  if (!records.length) return title + paragraphs([complete ? 'Aucun élément.' : "Cette partie n'a pas pu être lue en entier."]);
  if (!list && !rows) return title + paragraphs(['Le détail est dans le fichier JSON.']);
  const sorted = [...records].sort(byDate(date));
  if (list) {
    return title + table(['Date', 'Document', 'Type', 'Remarque'],
      sorted.map((r) => [showDate(r[date] || r.created_date), name(r), type(r), archived(r)]));
  }
  return title + sorted
    .map((r) => `<article><h3>${showDate(r[date]) || 'Sans date'}</h3>${fields([...rows(r), ['Remarque', archived(r)]])}${pictures?.(r) || ''}</article>`)
    .join('');
};

/** Traitement en cours : une liste structurée, ou un ancien texte libre. */
const currentTreatment = (value) => {
  try {
    const list = JSON.parse(value);
    if (Array.isArray(list)) return list.filter(Boolean).map((m) => (typeof m === 'string' ? m : [m.name, m.dosage, m.frequency, m.archived && 'arrêté'].filter(Boolean).join(', '))).join('\n');
  } catch { /* texte libre */ }
  return value;
};

const sharingChoice = (patient) => {
  const when = patient.partage_note_le ? `, noté le ${showDate(patient.partage_note_le)}` : '';
  return `${isPrivatePatient(patient) ? 'refusé' : 'accepté ou non demandé'}${when}`;
};

const identityHtml = (patient, name) => {
  const address = (patient.address || [])[0];
  return fields([
    ['Nom', name],
    ['Date de naissance', showDate(patient.birthDate)],
    ['Adresse', address && [(address.line || []).join(' '), [address.postalCode, address.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
    ['Coordonnées', (patient.telecom || []).map((t) => t?.value).filter(Boolean).join(', ')],
    ['Langue des e-mails', LANGUAGES.find(([code]) => code === patient.langue)?.[1]],
    ['Numéro national', getPatientNISS(patient)],
    ['Mutuelle', [patient.mutuelle, patient.numero_mutuelle].filter(Boolean).join(', ')],
    ['Intervention majorée (BIM)', patient.bim === undefined || patient.bim === null ? '' : `${yesNo(patient.bim)}${patient.bim_note_le ? `, noté le ${showDate(patient.bim_note_le)}` : ''}`],
    ['Dossier médical global au cabinet', yesNo(patient.dmg_au_cabinet)],
    ['Dossier médical global chez un généraliste', yesNo(patient.dmg_generaliste)],
    ['Médecin traitant', physicianName(patient.attending_physician)],
    ['Groupe sanguin', patient.groupe_sanguin],
    ['Allergies notées', patient.allergies],
    ['Antécédents notés', patient.antecedents_medicaux],
    ['Traitement en cours', currentTreatment(patient.medicaments_actuels)],
    ['Notes importantes', patient.notes_importantes],
    ['Volontés de soins', patient.care_wishes],
    ['Partage avec les médecins du cabinet', sharingChoice(patient)],
  ]);
};

/**
 * Corps HTML de la version imprimable ; chaque valeur est échappée.
 *
 * @param {(email: string) => string} [nameOf]  le nom d'un médecin : le patient ne le connaît pas par son e-mail
 */
export const toHtml = (data, name, nameOf = () => '') => [
  paragraphs([`Imprimé le ${new Date().toLocaleString(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`, ...exportWarnings(data)]),
  '<h2>Identité</h2>',
  identityHtml(data.patient, name),
  ...data.sections.map((section) => sectionHtml({
    ...section,
    records: section.records.map((record) => ({ ...record, ...Object.fromEntries(['medecin_email', 'medecin_assigne'].filter((key) => nameOf(record[key])).map((key) => [key, nameOf(record[key])])) })),
  })),
].join('');
