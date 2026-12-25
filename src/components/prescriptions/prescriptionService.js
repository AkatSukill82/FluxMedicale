import { base44 } from '@/api/base44Client';
import { isSimulated } from '@/lib/integrationStatus';
import { toast } from 'sonner';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import { renewalUpdates } from './renewals';

/** NISS du patient, quel que soit le système d'identification utilisé à l'encodage. */
export const getPatientNISS = (patient) =>
  patient?.identifier?.find(id => id.system?.includes('ssin') || id.system === 'nn')?.value || '';

export const getPatientFullName = (patient) => {
  const name = patient?.name?.find(n => n.use === 'official') || patient?.name?.[0];
  return name ? `${(name.given || []).join(' ')} ${name.family || ''}`.trim() || 'Patient' : 'Patient';
};

/**
 * Seule affirmation exacte tant que Recip-e n'est pas connecté. Obligation et exceptions : INAMI,
 * « Obligation de prescrire les médicaments de façon électronique » (lu le 24/12/2026).
 */
export const NOT_SENT_MESSAGE =
  "Rien n'est envoyé à la pharmacie. Au cabinet, l'ordonnance électronique est obligatoire : faites-la dans PARIS. Le papier signé reste permis en visite à domicile, en maison de repos ou en cas de force majeure.";

/** Ne garde que les champs du schéma Prescription.medicaments. */
export function toMedicament(med) {
  const cnk = med.cnk ? String(med.cnk) : '';
  return {
    nom_produit: String(med.nom_produit || med.product_name || med.nom || med.name || '').trim(),
    ...(cnk ? { cnk } : {}),
    posologie: String(med.posologie || med.posology || '').trim(),
    duree_traitement: String(med.duree_traitement || med.duration || '').trim(),
    quantite: Math.max(1, Math.round(Number(med.quantite || med.quantity)) || 1),
    ...(med.instructions ? { instructions: String(med.instructions).trim() } : {})
  };
}

/**
 * Crée UNE ordonnance et la renvoie.
 *
 * La fonction backend recipE enregistre elle-même l'entité Prescription : il ne
 * faut donc jamais créer l'entité ET l'appeler. Tant que Recip-e est simulé,
 * l'écriture est locale, au statut « Brouillon » (non transmise).
 *
 * @param {{ref: string, records: object}} options.attempt  gardé d'un essai à l'autre : après une
 *   coupure, le nouvel essai retrouve l'ordonnance au lieu d'en créer une seconde
 */
export async function savePrescription({ patient, currentUser, medicaments, attempt = newAttempt(), ...extras }) {
  const items = medicaments.map(toMedicament);
  if (items.length === 0) throw new Error('Aucun médicament à prescrire');
  if (items.some(m => !m.nom_produit || !m.posologie)) {
    throw new Error('Chaque médicament doit avoir un nom et une posologie');
  }
  // Les valeurs vides ne sont pas envoyées : le schéma les refuserait.
  const fields = Object.fromEntries(
    Object.entries({ tracking_status: 'ACTIVE', ...extras }).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );

  if (isSimulated('recipE')) {
    return keepRecord(base44.entities.Prescription, attempt.records, 'prescription', {
      patient_id: patient.id,
      medecin_email: currentUser.email,
      dossier_medecin: patient.created_by,
      date_prescription: new Date().toISOString(),
      statut_recip_e: 'Brouillon',
      ...fields,
      medicaments: items
    }, { ref: attempt.ref });
  }

  const niss = getPatientNISS(patient);
  if (!niss) throw new Error('NISS du patient requis pour une prescription électronique');
  const { data } = await base44.functions.invoke('recipE', {
    action: 'create_prescription',
    patient_id: patient.id,
    patient_niss: niss,
    medications: items,
    prescriber_nihii: currentUser.numero_inami
  });
  if (!data?.prescription_id) throw new Error(data?.error || 'Prescription non enregistrée');
  await base44.entities.Prescription.update(data.prescription_id, fields);
  return { ...data.prescription, id: data.prescription_id, ...fields };
}

/** Les ordonnances récurrentes entièrement represcrites ne sont plus « à renouveler ». Un échec n'annule pas l'ordonnance faite. */
export async function followRenewals(medications) {
  try {
    await Promise.all(renewalUpdates(medications).map(({ id, changes }) => base44.entities.Prescription.update(id, changes)));
  } catch (error) {
    console.warn('Échéance de renouvellement non avancée :', error);
    toast.warning("L'ancienne ordonnance reste marquée « à renouveler »", { description: 'La nouvelle est bien enregistrée.' });
  }
}

/**
 * Médecin d'un enregistrement : son nom s'il est connu, sinon son adresse, jamais un nom deviné.
 *
 * @param {(email: string) => string | undefined} [nameOf]  noms des collègues, voir usePractice
 */
export const getDoctorLabel = (email, currentUser, nameOf) => {
  if (!email) return 'médecin non renseigné';
  const name = email === currentUser?.email ? currentUser.full_name : nameOf?.(email);
  return name ? `Dr ${name}` : email;
};
