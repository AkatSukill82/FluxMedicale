import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { usageRefusal } from '@/lib/patientChoices';

/**
 * E-mails aux patients.
 *
 * Un e-mail ordinaire circule en clair et s'affiche sur un téléphone verrouillé :
 * il ne dit ni pourquoi la personne consulte, ni ce qu'elle prend, ni ce que
 * contient un document. Le contenu se remet au cabinet.
 */
const KINDS = {
  document: {
    subject: 'Un document vous attend au cabinet',
    body: 'Un document est prêt pour vous. Vous pouvez venir le chercher au cabinet ou nous appeler pour convenir de la façon de vous le remettre.',
  },
  renouvellement: {
    subject: 'Votre demande au cabinet',
    body: 'Le médecin a répondu à votre demande. Appelez le cabinet ou passez-y pour la suite.',
  },
  rappel: {
    subject: 'Rappel de votre cabinet médical',
    body: 'Votre médecin souhaite vous revoir. Appelez le cabinet pour fixer un rendez-vous.',
  },
  rendezvous: {
    subject: 'Votre rendez-vous au cabinet',
    body: 'Votre rendez-vous est enregistré.',
  },
  paiement: {
    subject: 'Rappel de paiement',
    body: 'Un montant reste à régler auprès du cabinet.',
  },
};

/** Le patient a-t-il accepté d'être contacté par e-mail ? L'absence de réponse vaut refus. */
export const acceptsEmail = (patient) => {
  const consent = patient?.gdpr_consent;
  return Boolean(consent && !consent.revoked && consent.communication_consent === true);
};

export const emailOf = (patient) =>
  (patient?.telecom || []).find((t) => t?.system === 'email' && t.value)?.value || null;

/**
 * Pourquoi l'e-mail ne peut pas partir, ou null s'il peut partir. À afficher à
 * côté du bouton, désactivé dans ce cas.
 */
export const emailRefusal = (patient) => {
  const refusal = usageRefusal(patient, 'email');
  if (refusal) return refusal;
  if (!emailOf(patient)) return "Le patient n'a pas d'adresse e-mail dans sa fiche.";
  if (!acceptsEmail(patient)) return "Le patient n'a pas accepté d'être contacté par e-mail (fiche administrative, accords du patient).";
  return null;
};

/**
 * Envoie un e-mail neutre à un patient et laisse une trace, sans le contenu.
 *
 * @param {object} mail
 * @param {object} mail.patient  fiche complète
 * @param {'document'|'renouvellement'|'rappel'|'rendezvous'|'paiement'} mail.kind
 * @param {string[]} [mail.details] lignes sans donnée de santé : date et heure, montant, référence de paiement
 * @param {string} [mail.cabinet] nom du cabinet
 * @param {string} [mail.phone] téléphone du cabinet
 */
export async function emailPatient({ patient, kind, details = [], cabinet, phone }) {
  const refusal = emailRefusal(patient);
  if (refusal) throw new Error(refusal);
  const text = KINDS[kind];
  if (!text) throw new Error(`Type d'e-mail inconnu : ${kind}`);

  await base44.integrations.Core.SendEmail({
    to: emailOf(patient),
    subject: text.subject,
    ...(cabinet && { from_name: cabinet }),
    body: [
      'Bonjour,',
      [text.body, ...details].join('\n'),
      [phone && `Téléphone : ${phone}`, cabinet || 'Votre cabinet médical'].filter(Boolean).join('\n'),
      'Ne répondez pas à ce message avec des informations médicales. En cas d\'urgence, appelez le 112.',
    ].join('\n\n'),
  });

  await recordAudit({
    action: 'EMAIL_PATIENT',
    target_entity: 'Patient',
    target_id: patient.id,
    patient_id: patient.id,
    access_action: 'EXPORT',
    resource_type: 'E-mail',
    details: JSON.stringify({ type: kind }),
  });
}
