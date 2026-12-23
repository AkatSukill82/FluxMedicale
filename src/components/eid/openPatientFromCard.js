import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { findPatientsByNiss } from '@/lib/patientLookup';
import { nissValidator } from './nissValidator';

const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

const hasAddress = (patient) =>
  (patient.address || []).some((a) => a?.city || a?.postalCode || a?.line?.some(Boolean));

/**
 * Ouvre le dossier correspondant à une carte lue, ou le crée.
 *
 * @returns {Promise<{status: 'MATCH'|'CREATED'|'DUPLICATES', patient?: object, addressAdded?: boolean}>}
 * @throws {Error} message affichable si la carte ou la recherche ne permet pas de conclure
 */
export async function openPatientFromCard(card) {
  const niss = nissValidator.normalize(card.nationalNumber);
  const validation = nissValidator.validate(niss);
  if (!validation.isValid) throw new Error(`Carte lue, mais ${validation.error.charAt(0).toLowerCase()}${validation.error.slice(1)}`);

  const user = await base44.auth.me();
  const audit = (action, details, targetId) => recordAudit({
    user_email: user.email,
    action,
    target_entity: 'Patient',
    ...(targetId && { target_id: targetId }),
    details,
    timestamp: new Date().toISOString(),
  }).catch(console.error);
  await audit('EID_READ_SUCCESS', `Carte eID lue : NISS ${nissValidator.format(niss, true)}`);

  const { matches, truncated } = await findPatientsByNiss(niss);

  if (matches.length > 1) {
    await audit('EID_DUPLICATES_DETECTED', `${matches.length} dossiers portent le NISS ${nissValidator.format(niss, true)}`);
    return { status: 'DUPLICATES', patients: matches, eidData: card, niss };
  }

  if (matches.length === 1) {
    let patient = matches[0];
    // L'adresse de la carte ne remplace jamais celle du dossier : elle comble un vide.
    const addressAdded = !!card.address && !hasAddress(patient);
    if (addressAdded) {
      await base44.entities.Patient.update(patient.id, { address: [card.address] });
      patient = { ...patient, address: [card.address] };
    }
    await audit('EID_PATIENT_OPENED', `Dossier ouvert par carte eID${addressAdded ? ' ; adresse ajoutée' : ''}`, patient.id);
    return { status: 'MATCH', patient, addressAdded };
  }

  // Sans recherche complète, créer un dossier risquerait un doublon.
  if (truncated) {
    throw new Error('Recherche incomplète : cherchez le patient par son nom avant de créer un dossier.');
  }

  const nissDate = nissValidator.extractBirthDate(niss);
  const birthDate = card.birthDate || (nissDate ? format(nissDate, 'yyyy-MM-dd') : null);
  if (!birthDate || !card.lastName) {
    throw new Error('Données de la carte incomplètes : créez le dossier par la saisie du NISS.');
  }
  const patient = await base44.entities.Patient.create({
    identifier: [{ system: SSIN_SYSTEM, value: niss }],
    name: [{ use: 'official', family: card.lastName, given: card.firstName ? [card.firstName] : [] }],
    gender: ['male', 'female'].includes(card.gender) ? card.gender : nissValidator.extractGender(niss),
    birthDate,
    address: card.address ? [card.address] : [],
    statut: 'Actif',
  });
  await audit('EID_PATIENT_CREATED', 'Dossier créé par carte eID', patient.id);
  return { status: 'CREATED', patient };
}
