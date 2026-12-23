import { getPatientDisplayName } from '../agenda/agendaUtils';

/**
 * EHealthBoxMessage décrit un message reçu : ni direction, ni statut « envoyé ».
 * Un message sortant est donc reconnu au préfixe de son message_id et rangé en
 * ARCHIVED, pour ne jamais apparaître comme un message à traiter.
 */
export const PREFIXE_SORTANT = 'FLUX_OUT_';

export const estMessageSortant = (message) => !!message?.message_id?.startsWith(PREFIXE_SORTANT);

/** Numéro INAMI réduit à ses chiffres ; null s'il n'en compte pas 8 (institution) ou 11. */
export function normaliserInami(valeur) {
  const chiffres = String(valeur || '').replace(/\D/g, '');
  return chiffres.length === 8 || chiffres.length === 11 ? chiffres : null;
}

export function getPatientNiss(patient) {
  return patient?.identifier?.find(id => id?.system?.includes('ssin'))?.value || '';
}

/** Message sortant conforme au schéma EHealthBoxMessage. */
export function construireMessageSortant({
  messageId, user, patient, destinataire, sujet, contenu, type = 'OTHER', priorite = 'NORMAL', piecesJointes = []
}) {
  // Le nom du destinataire n'a pas de champ dédié : il est conservé en tête du message.
  const entete = `Destinataire : ${destinataire.nom} (INAMI ${destinataire.nihii})`;
  const texte = contenu?.trim() || `Document concernant ${getPatientDisplayName(patient) || 'le patient'}`;
  return {
    message_id: messageId,
    sender: user.numero_inami || user.email,
    sender_name: user.full_name || user.email,
    recipient: destinataire.nihii,
    subject: sujet,
    content: `${entete}\n\n${texte}`,
    message_type: type,
    priority: priorite,
    status: 'ARCHIVED',
    received_date: new Date().toISOString(),
    patient_niss: getPatientNiss(patient) || undefined,
    assigned_to_patient_id: patient?.id || undefined,
    attachments: piecesJointes
  };
}

export const nouvelIdSortant = () => `${PREFIXE_SORTANT}${crypto.randomUUID()}`;
