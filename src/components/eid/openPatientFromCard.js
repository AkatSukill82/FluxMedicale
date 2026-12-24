import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { findPatientsByNiss } from '@/lib/patientLookup';
import { nissValidator } from './nissValidator';

const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

const audit = (action, details, patientId) => recordAudit({
  action,
  target_entity: 'Patient',
  ...(patientId && { target_id: patientId, patient_id: patientId }),
  details,
});

const hasAddress = (patient) =>
  (patient.address || []).some((a) => a?.city || a?.postalCode || a?.line?.some(Boolean));

/**
 * Ouvre le dossier correspondant à une carte lue, ou le crée.
 *
 * À l'insertion automatique, rien n'est créé sans un oui : la carte peut être celle du
 * médecin ou d'un accompagnant (`create: false` renvoie alors NOT_FOUND).
 *
 * Chaque étape est journalisée, sans numéro national. L'adresse n'est gardée que si
 * le dossier n'en a pas ; la photo n'est jamais lue.
 *
 * @param {object} card    identité lue sur la carte
 * @param {string} source  « Web eID », « fichier .eid »…, pour le journal
 * @returns {Promise<{status: 'MATCH'|'CREATED'|'DUPLICATES'|'NOT_FOUND', patient?: object, addressAdded?: boolean}>}
 * @throws {Error} message affichable si la carte ou la recherche ne permet pas de conclure
 */
export async function openPatientFromCard(card, source, { create = true } = {}) {
  const niss = nissValidator.normalize(card.nationalNumber);
  const validation = nissValidator.validate(niss);
  if (!validation.isValid) throw new Error(`Carte lue, mais ${validation.error.charAt(0).toLowerCase()}${validation.error.slice(1)}`);

  await audit('EID_READ_SUCCESS', `Carte eID remise par le patient et lue (${source})`);

  const { matches, truncated } = await findPatientsByNiss(niss);

  if (matches.length > 1) {
    await audit('EID_DUPLICATES_DETECTED', `${matches.length} dossiers portent le même numéro national`);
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

  if (!create) return { status: 'NOT_FOUND' };
  return { status: 'CREATED', patient: await createPatientFromCard(card) };
}

/** Crée le dossier d'une carte dont on a vérifié qu'aucun dossier ne porte le numéro. */
export async function createPatientFromCard(card) {
  const niss = nissValidator.normalize(card.nationalNumber);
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
  return patient;
}
