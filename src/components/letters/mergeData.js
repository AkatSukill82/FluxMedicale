import { format } from 'date-fns';
import { COLON } from '@/i18n/language';
import { tr } from '@/i18n/translate';
import { fetchAll } from '../gdpr/fetchAll';
import { vitalLines } from '../measures/vitalLines';
import { FAMILY_MEMBERS } from '../patients/historyTypes';
import { getInvoiceLabel, getPatientDue } from '../facturation/invoiceUtils';
import { describeAllergies, getDrugName, mergeAllergies, normalizeText, ongoingMedicines, toDrugList } from '../prescriptions/drugSafety';

const GROUP = 100;
/** Le rendez-vous n'aura pas lieu. */
const CANCELLED = ['Annulé', 'Report'];

/** Fiches de ces patients, par petits groupes. Une lecture incomplète donnerait une lettre fausse. */
async function readFor(entity, ids, extra = {}) {
  const found = [];
  for (let i = 0; i < ids.length; i += GROUP) {
    const group = ids.slice(i, i + GROUP);
    const { records, complete } = await fetchAll(entity, { ...(typeof extra === 'function' ? extra(group) : extra), patient_id: { $in: group } });
    if (!complete) throw new Error("Les données des patients n'ont pas pu être lues en entier.");
    found.push(...records);
  }
  return found;
}

const groupBy = (records) => {
  const groups = new Map();
  records.forEach((r) => { if (groups.has(r.patient_id)) groups.get(r.patient_id).push(r); else groups.set(r.patient_id, [r]); });
  return (id) => groups.get(id) || [];
};

/** Une e-prescription encore en préparation n'est pas un traitement. */
const FINAL = ['signe', 'envoye', 'delivre'];
/** Médicament et prise, tels qu'écrits dans le dossier. */
const medicineLine = (medicine) => {
  if (typeof medicine === 'string') return medicine;
  const name = getDrugName(medicine);
  const dose = medicine.dosage && !normalizeText(name).includes(normalizeText(medicine.dosage)) ? medicine.dosage : '';
  return [[name, dose].filter(Boolean).join(' '), medicine.posologie || medicine.posology || medicine.frequency].filter(Boolean).join(', ');
};
const treatmentsOf = (patient, prescriptions) => {
  const found = new Map();
  toDrugList([...toDrugList(patient.medicaments_actuels), ...prescriptions.flatMap((p) => ongoingMedicines(p))]).forEach((medicine) => {
    const key = normalizeText(getDrugName(medicine));
    if (!found.has(key)) found.set(key, medicineLine(medicine));
  });
  return [...found.values()];
};
/** Ce qui se soigne encore d'abord, puis le passé, les opérations et la famille. */
const rank = ({ type, is_active }) => ({ maladie_chronique: is_active === false ? 1 : 0, chirurgie: 2, antecedent_familial: 3 }[type] ?? 1);
const problemLine = (h) => {
  const isFamily = h.type === 'antecedent_familial';
  const isOver = h.type === 'maladie_chronique' && h.is_active === false && !h.date_end;
  const years = [...new Set([h.date_onset, h.date_end].filter(Boolean).map((date) => date.slice(0, 4)))].join(' - ');
  const details = [isFamily && h.family_member && h.family_member !== 'autre' && tr(FAMILY_MEMBERS[h.family_member] || '').toLowerCase(), years, isOver && tr('terminé')].filter(Boolean).join(', ');
  return [isFamily ? `${tr('Famille')}${COLON}${h.title}` : h.title, details && `(${details})`].filter(Boolean).join(' ');
};
/** Tous les antécédents, guéris et opérés compris : un confrère doit les connaître. */
export const problemsOf = (patient, histories) => {
  const written = (patient.antecedents_medicaux || '').split(/[\n;]/).map((line) => line.trim()).filter(Boolean);
  const listed = histories.filter((h) => h.type !== 'allergie' && h.title && !h.deleted_at)
    .sort((a, b) => rank(a) - rank(b) || String(b.date_onset || '').localeCompare(String(a.date_onset || '')));
  const known = new Set(listed.map(({ title }) => normalizeText(title)));
  return [...new Set(listed.map(problemLine)), ...written.filter((line) => !known.has(normalizeText(line.replace(/\s*\(\d{4}\)$/, ''))))];
};

const READERS = {
  async appointments(ids) {
    const today = format(new Date(), 'yyyy-MM-dd');
    const now = format(new Date(), 'HH:mm');
    const of = groupBy(await readFor('RendezVous', ids, { date: { $gte: today } }));
    return (patient) => {
      const [appointment] = of(patient.id)
        .filter((r) => !CANCELLED.includes(r.statut) && (r.date > today || (r.heure_debut || '') > now))
        .sort((a, b) => `${a.date} ${a.heure_debut}`.localeCompare(`${b.date} ${b.heure_debut}`));
      return { appointment };
    };
  },
  async invoices(ids) {
    const of = groupBy(await readFor('Invoice', ids));
    return (patient) => {
      const invoices = of(patient.id).map((i) => ({ label: getInvoiceLabel(i), date: i.invoice_date, due: getPatientDue(i) }))
        .filter((i) => i.due > 0).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      return { invoices, due: invoices.reduce((sum, i) => sum + i.due, 0) };
    };
  },
  async medical(ids) {
    const [allergiesOf, historiesOf, paperOf, electronicOf] = (await Promise.all(['Allergy', 'MedicalHistory', 'Prescription', 'EPrescription'].map((entity) => readFor(entity, ids)))).map(groupBy);
    return (patient) => {
      const known = describeAllergies({ allergies: mergeAllergies({ freeText: patient.allergies, allergies: allergiesOf(patient.id), histories: historiesOf(patient.id) }), freeText: patient.allergies });
      return {
        allergies: known.status === 'known' ? known.label : known.status === 'none' ? tr('Aucune allergie connue') : '',
        treatments: treatmentsOf(patient, [...paperOf(patient.id), ...electronicOf(patient.id).filter((p) => FINAL.includes(p.statut))]),
        problems: problemsOf(patient, historiesOf(patient.id)),
      };
    };
  },
  async consultation(ids) {
    const of = groupBy(await readFor('Consultation', ids));
    const last = new Map(ids.map((id) => [id, of(id).filter((c) => c.statut !== 'Brouillon')
      .sort((a, b) => String(b.date_consultation).localeCompare(String(a.date_consultation)))[0]]));
    const seen = ids.filter((id) => last.get(id));
    const vitals = groupBy(await readFor('VitalSigns', seen, (group) => ({ consultation_id: { $in: group.map((id) => last.get(id).id) } })));
    return (patient) => ({ consultation: last.get(patient.id), measures: vitals(patient.id).flatMap(vitalLines).map(([label, value]) => `${tr(label)}${COLON}${value}`).join('\n') });
  },
};

/** Données en plus du patient, pour les macros placées dans la lettre. */
export async function readMergeData(needs, patients) {
  const ids = patients.map((p) => p.id);
  const readers = await Promise.all(needs.map((need) => READERS[need](ids)));
  return new Map(patients.map((patient) => [patient.id, Object.assign({}, ...readers.map((read) => read(patient)))]));
}
