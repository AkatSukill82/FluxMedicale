import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { isMember } from '@/lib/practice';
import { isDoctorAccount, isNurse, mayBill } from '@/lib/staff';
import { formFromPatient, officeFields } from '../patients/patientFields';

/** Secrétaire, médicale ou non : ses factures passent par le serveur, au nom d'un médecin qui l'autorise. */
export const isSecretariat = (user) => !!user && !isDoctorAccount(user) && !isNurse(user);

export const callSecretariat = async (action, payload = {}) => (await base44.functions.invoke('secretariat', { action, ...payload })).data;

/**
 * Nouveau dossier : un médecin l'écrit lui-même ; pour le secrétariat et l'infirmière, le serveur n'en écrit que la partie administrative.
 *
 * @param {string} [ref]  la même d'un essai à l'autre : une coupure ne crée pas deux dossiers
 * @returns {Promise<{ patient: object, existing?: boolean }>}  `existing` : ce numéro national avait déjà un dossier
 */
export async function createPatient(record, ref = crypto.randomUUID()) {
  if (isDoctorAccount(await base44.auth.me())) return { patient: await base44.entities.Patient.create(record) };
  return callSecretariat('create_patient', { ref, fields: officeFields(formFromPatient(record)) });
}

/** Correction d'un dossier, de la même façon. `changes` : voir patientChanges. */
export async function updatePatient(patient, changes) {
  if (isDoctorAccount(await base44.auth.me())) return base44.entities.Patient.update(patient.id, changes);
  const fields = officeFields(formFromPatient({ ...patient, ...changes }), formFromPatient(patient));
  return (await callSecretariat('update_patient', { patient_id: patient.id, fields })).patient;
}

const LAST_DOCTOR = 'fluxmed_facture_pour';
/** Le dernier médecin choisi sur ce poste, s'il autorise toujours. */
export const lastDoctorId = () => { try { return localStorage.getItem(LAST_DOCTOR); } catch { return null; } };
export const rememberDoctor = (id) => { try { localStorage.setItem(LAST_DOCTOR, id); } catch { /* navigation privée */ } };

/**
 * Médecins pour qui cette personne facture. Vide pour un médecin : il facture en son nom.
 * `others` : ceux du cabinet qui ne l'ont pas autorisée.
 */
export function useBillingDoctors(user) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['billingDoctors', user?.id],
    queryFn: () => callSecretariat('doctors'),
    enabled: mayBill(user) && isMember(user),
    staleTime: 60_000,
  });
  return { doctors: data?.doctors || [], others: data?.others || [], isLoading, isError };
}
