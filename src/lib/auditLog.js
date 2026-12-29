import { base44 } from '@/api/base44Client';
import { statusOf } from '@/lib/plainError';

const BUSY_WAITS = [2_000, 5_000, 10_000];

/** Un serveur trop demandé n'a rien écrit : la trace repart, sinon un accès au dossier manquerait dans le journal. */
async function send(entry) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await base44.functions.invoke('auditLog', entry);
    } catch (error) {
      if (statusOf(error) !== 429 || attempt >= BUSY_WAITS.length) throw error;
      await new Promise((done) => { setTimeout(done, BUSY_WAITS[attempt]); });
    }
  }
}

/**
 * Écriture d'une entrée de journal d'audit.
 *
 * Remplace les écritures directes sur l'entité AuditLog. Celle-ci n'est plus
 * accessible en écriture depuis le navigateur : c'est la fonction backend
 * `auditLog` qui écrit, avec l'identité issue de la session vérifiée,
 * l'horodatage de l'horloge serveur et l'adresse IP réelle.
 *
 * Les champs `user_email` et `timestamp` éventuellement passés ici sont donc
 * ignorés par le serveur. Ils restent tolérés dans la charge utile pour ne pas
 * casser les appels existants.
 *
 * La journalisation ne doit jamais interrompre l'action de l'utilisateur : les
 * échecs sont signalés en console et la promesse est toujours tenue.
 */
export async function recordAudit(entry) {
  try {
    await send(entry);
    return true;
  } catch (err) {
    console.warn('Journalisation audit échouée:', err?.message || err);
    return false;
  }
}

/**
 * Journalise un accès à des données patient : alimente le journal d'audit et
 * le registre RGPD des accès en une seule écriture serveur.
 */
export function recordPatientAccess({
  patientId,
  action,
  resourceType,
  resourceId,
  justification = '',
  dataFieldsAccessed = [],
  details,
}) {
  return recordAudit({
    action: `${action}_${resourceType}`.toUpperCase(),
    target_entity: resourceType,
    target_id: resourceId || patientId,
    details: details ?? JSON.stringify({ justification, fields: dataFieldsAccessed }),
    patient_id: patientId,
    access_action: action,
    resource_type: resourceType,
    resource_id: resourceId || patientId,
    justification,
    data_fields_accessed: dataFieldsAccessed,
  });
}

const EXPORT_STEP = 500;

/**
 * Liste de patients qui sort de l'application : la trace apparaît dans l'historique de chaque dossier.
 * Rend `false` dès qu'une partie n'a pas été notée : la liste ne doit alors pas sortir.
 */
export async function recordPatientsExport(patients, { action, details, resourceType = 'Liste de patients' }) {
  const patientIds = [...new Set(patients.filter(Boolean))];
  for (let i = 0; i < patientIds.length; i += EXPORT_STEP) {
    const isWritten = await recordAudit({ action, details, target_entity: 'Patient', access_action: 'EXPORT', resource_type: resourceType, patient_ids: patientIds.slice(i, i + EXPORT_STEP) });
    if (!isWritten) return false;
  }
  return true;
}

/** Plusieurs entrées en un seul appel (max 50 côté serveur). */
export async function recordAuditBatch(entries) {
  if (!entries?.length) return true;
  try {
    await send({ entries });
    return true;
  } catch (err) {
    console.warn('Journalisation audit (lot) échouée:', err?.message || err);
    return false;
  }
}