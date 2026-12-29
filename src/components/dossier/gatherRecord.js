import { base44 } from '@/api/base44Client';
import { getPatientDisplayName } from '@/components/agenda/agendaUtils';
import { collectPatientData, SECTIONS } from '@/components/gdpr/patientExport';
import { getDrugName, isPrescriptionCurrent, mergeAllergies, normalizeText, toDrugList } from '@/components/prescriptions/drugSafety';
import { nissValidator } from '@/components/eid/nissValidator';
import { sanitizeRichText } from '@/lib/sanitizeHtml';
import { tr } from '@/i18n/translate';
import { SSIN_SYSTEM } from '@/components/import/parse/values';
import { isMedia } from './smf';

/** Fiches du dossier médical. Ni facture, ni rendez-vous, ni message : ils ne servent pas à soigner ailleurs. */
const CORE = ['FamilyLink', 'Allergy', 'MedicalHistory', 'Vaccination', 'Consultation', 'VitalSigns', 'Prescription', 'EPrescription', 'LabResult', 'PatientDocument', 'Document'];
/** Fiches sans équivalent chez les autres logiciels : elles partent en texte. */
const AS_TEXT = {
  ConsultationNote: 'Note de consultation', VisitQuestionnaire: 'Questionnaire rempli par le patient', GrowthMeasurement: 'Croissance', Screening: 'Dépistage', CareTrajectory: 'Trajet de soins', Pregnancy: 'Grossesse', TreatmentPlan: 'Plan de traitement',
  MedexCertificate: "Certificat d'incapacité", ChapterIVRequest: 'Demande de remboursement (chapitre IV)', MedicalReport: 'Rapport médical',
};
/** Tout ce qui se lit pour un dossier exporté. */
export const RECORD_ENTITIES = [...CORE, ...Object.keys(AS_TEXT)];
/** Au-delà, un fichier ne passe plus dans une boîte de messagerie. */
const MAX_ATTACHED = 20 * 1024 * 1024;

/** Marquée confidentielle, ici ou dans le logiciel d'où elle vient. */
const isSecret = (record) => Boolean(record.is_confidential) || ['Confidentiel', 'Très confidentiel'].includes(record.confidentialite)
  || /marqué confidentiel dans l'ancien logiciel/i.test([record.notes, record.anamnese, record.description].filter(Boolean).join(' '));
/** Une allergie, un traitement ou un vaccin protège le patient : il part toujours, avec sa marque. */
const canStayBehind = (entity, record) => !(entity === 'MedicalHistory' && record.type === 'allergie') && !['Allergy', 'Vaccination', 'FamilyLink', 'VitalSigns'].includes(entity);

/** Combien de fiches confidentielles le médecin peut choisir de joindre. */
export async function countConfidential(patientId) {
  const lists = await Promise.all(['PatientDocument', 'MedicalHistory', 'Consultation', 'ConsultationNote', 'LabResult'].map(async (entity) => (await base44.entities[entity].filter({ patient_id: patientId }, '-created_date', 5000))
    .filter((record) => !record.deleted_at && isSecret(record) && canStayBehind(entity, record))));
  return lists.flat().length;
}

const toText = (html) => {
  const broken = sanitizeRichText(html || '').replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|tr)>/gi, '$&\n').replace(/<\/t[dh]>/gi, '$&  ');
  return (new DOMParser().parseFromString(broken, 'text/html').body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
};

/** « Metformine 850 mg, 1 matin et soir » : le nom avec son dosage, puis la posologie. */
const splitTreatment = (written) => {
  const [, name, frequency] = /^(.*?\d[\d.,/]*\s?(?:mg|g|µg|mcg|ml|ui|%)(?![a-z]))[\s,:]*(.*)$/i.exec(written) || [null, written, ''];
  return { name: name.trim(), frequency: frequency.trim() };
};

/** Traitement de la fiche, puis ce que disent les ordonnances encore en cours. */
function treatments(patient, prescriptions) {
  let listed = [];
  try {
    const stored = JSON.parse(patient.medicaments_actuels || '[]');
    if (Array.isArray(stored)) listed = stored.map((m) => (typeof m === 'string' ? splitTreatment(m) : m)).filter((m) => m?.name);
  } catch {
    listed = toDrugList(patient.medicaments_actuels).map(splitTreatment);
  }
  const names = new Set(listed.map(({ name }) => normalizeText(name)));
  const prescribed = prescriptions.filter((p) => !p.deleted_at && p.statut !== 'brouillon' && isPrescriptionCurrent(p)).flatMap((p) => (p.medicaments || []).map((m, i) => ({
    id: `${p.id}-t${i + 1}`, name: getDrugName(m), cnk: m.cnk || m.code_cnk, frequency: m.posologie, duration: m.duree_traitement || (m.duree_jours && `${m.duree_jours} jours`), startDate: (p.date_prescription || '').slice(0, 10),
  }))).filter(({ name }) => name && !names.has(normalizeText(name)) && names.add(normalizeText(name)));
  return [...listed, ...prescribed];
}

export const readFile = async (entity, id, index) => (await base44.functions.invoke('patientFile', { entity, id, ...(index !== undefined && { index }) })).data;

/**
 * Rassemble le dossier, prêt pour `toKmehr` et `dossierPdf`.
 * `leftOut` : ce qui n'y est pas, à dire au médecin avant qu'il ne remette le fichier.
 *
 * @param {{ withFiles?: boolean, withConfidential?: boolean, onProgress?: (text: string) => void, maxAttached?: number, source?: { collected: object, doctor: object, letterheads: object } }} [options]
 *   `source` : déjà lu, pour un export de plusieurs dossiers (exportMany.js)
 */
export async function gatherRecord(patientId, { withFiles = false, withConfidential = false, onProgress, maxAttached = MAX_ATTACHED, source } = {}) {
  onProgress?.('Lecture du dossier…');
  const [{ patient, sections, incomplete, relatives }, doctor, { data: letterheads }] = source ? [source.collected, source.doctor, { data: source.letterheads }] : await Promise.all([
    collectPatientData(patientId, { only: RECORD_ENTITIES }),
    base44.auth.me(),
    base44.functions.invoke('cabinet', { action: 'letterheads' }).catch(() => ({ data: {} })),
  ]);
  let hidden = 0;
  const all = Object.fromEntries(sections.map(({ entity, records: found }) => [entity, found.filter((record) => !record.deleted_at).map((record) => (isSecret(record) ? { ...record, isSecret: true } : record)).filter((record) => {
    const isLeft = record.isSecret && !withConfidential && canStayBehind(entity, record);
    if (isLeft) hidden += 1;
    return !isLeft;
  })]));
  const leftOut = [];
  const say = (count, one, many) => { if (count) leftOut.push(count > 1 ? `${count} ${many}` : `1 ${one}`); };

  const records = Object.fromEntries(CORE.map((entity) => [entity, all[entity]]));
  say(hidden, 'élément marqué confidentiel', 'éléments marqués confidentiels');
  say(all.Consultation.filter((r) => r.statut === 'Brouillon').length, 'consultation non terminée', 'consultations non terminées');
  say(relatives, 'lien avec un autre patient', "liens avec d'autres patients");

  const people = letterheads.doctors || [];
  const nameOf = (email) => (email === doctor.email ? doctor : people.find((one) => one.email === email))?.full_name || '';
  records.Consultation = records.Consultation.map((r) => ({ ...r, author: nameOf(r.medecin_email) }));

  const notes = [
    ...Object.entries(AS_TEXT).flatMap(([entity, title]) => {
      const section = SECTIONS.find((one) => one.entity === entity);
      return all[entity].filter((r) => !/^(draft|brouillon)$/i.test(r.status || r.statut || '')).map((r) => ({
        id: r.id, isSecret: r.isSecret, by: r.medecin_email, date: r[section.date] || r.created_date, title: r.title || tr(title), ...(entity === 'MedicalReport' && { type: 'result' }),
        text: section.rows(r).filter(([, value]) => value && value !== r.title).map(([label, value]) => [tr(label), value].join(' : ')).join('\n'),
      }));
    }),
    ...records.Document.filter((r) => r.status !== 'DRAFT').map((r) => ({ id: r.id, by: r.created_by, date: r.created_date, title: r.title, text: toText(r.content_html) })),
  ].filter(({ text }) => text);

  const files = new Map();
  if (withFiles) {
    const wanted = [
      ...records.PatientDocument.filter((r) => r.file_uri || r.file_url).map((r) => ['PatientDocument', r, r.file_type]),
      ...records.LabResult.filter((r) => r.pdf_url && r.status !== 'archived').map((r) => ['LabResult', r, 'application/pdf']),
    ];
    let size = 0;
    let missing = 0;
    for (const [i, [entity, record, type]] of wanted.entries()) {
      onProgress?.(`Pièces jointes : ${i + 1} sur ${wanted.length}`);
      try {
        const file = await readFile(entity, record.id);
        const mime = isMedia(type) ? type : file.mime;
        size += file.size;
        if (isMedia(mime) && size <= maxAttached) files.set(record.id, { mime, base64: file.base64 });
        else missing += 1;
      } catch (error) {
        console.error('Pièce jointe non lue :', error?.message);
        missing += 1;
      }
    }
    say(missing, 'pièce jointe, à envoyer à part', 'pièces jointes, à envoyer à part');
  }
  if (incomplete.length) leftOut.push(`une partie de : ${incomplete.join(', ').toLowerCase()} (lecture interrompue, recommencez)`);

  const niss = patient.identifier?.find((id) => id.system === SSIN_SYSTEM)?.value;
  return {
    patient, records, notes, files, doctor, people, leftOut,
    name: getPatientDisplayName(patient) || 'Patient sans nom',
    niss: niss ? nissValidator.format(niss, true) : '',
    medications: treatments(patient, [...records.Prescription, ...records.EPrescription]),
    allergies: mergeAllergies({ freeText: patient.allergies, allergies: records.Allergy, histories: records.MedicalHistory }),
  };
}
