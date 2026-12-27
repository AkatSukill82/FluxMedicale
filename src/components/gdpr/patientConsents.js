import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';

/**
 * Accords du patient.
 *
 * Les soins et la tenue du dossier n'en demandent pas (RGPD, art. 9.2.h). Ne
 * figurent ici que les usages qui en dépendent.
 */
export const CONSENTS = [
  {
    key: 'hub_access_consent',
    label: 'Partage par les réseaux de santé',
    description: 'RSW, Vitalink, CoZo, Abrumet : échanger des documents du dossier avec les autres soignants du patient.',
  },
  {
    key: 'communication_consent',
    label: 'Contact par e-mail',
    description: "Rendez-vous, lien de la consultation vidéo, rappels, paiements, avis d'un nouveau message. Ces e-mails ne disent pas pourquoi le patient consulte. Sans accord, aucun e-mail ne part.",
  },
  {
    key: 'research_consent',
    label: 'Recherche et statistiques',
    description: "Utiliser des données du dossier, sans le nom, pour des statistiques de santé. Sans cet accord, le médecin peut encore compter ses patients pour organiser les soins ; le patient peut s'y opposer.",
  },
  {
    key: 'ai_text_consent',
    label: 'IA sur du texte',
    description: "Faire résumer un document ou proposer un texte par une IA. Le nom et les numéros sont retirés avant l'envoi, autant que possible.",
  },
  {
    key: 'ai_media_consent',
    label: 'IA sur photo ou voix',
    description: "Faire transcrire une dictée ou résumer un scan par une IA. Le visage, la voix et le nom écrit sur un document ne peuvent pas être masqués.",
  },
  {
    key: 'ai_listening_consent',
    label: 'Écoute de la consultation par une IA',
    description: "Enregistrer toute la visite, voix du patient comprise, pour qu'une IA prépare le compte rendu. L'enregistrement part tel quel chez le fournisseur d'IA, puis reste dans le stockage privé de Base44. Redemandez à chaque visite, à toutes les personnes présentes.",
  },
];

/** Version du texte présenté au patient : à changer si CONSENTS change. */
export const CONSENT_VERSION = '3.4';

const isPast = (value) => Boolean(value) && new Date(value) < new Date();

export const hasConsent = (patient, key) => {
  const consent = patient?.gdpr_consent;
  if (!consent || consent.revoked || consent[key] !== true) return false;
  // Les anciens accords de partage portaient une échéance.
  return !(key === 'hub_access_consent' && isPast(consent.expires_at));
};

/**
 * Enregistre ou retire un seul accord, sans toucher aux autres. Renvoie faux si
 * le changement est enregistré mais n'a pas pu être inscrit au journal.
 */
export async function setConsent({ patient, key, granted }) {
  const [user, [current]] = await Promise.all([
    base44.auth.me(),
    base44.entities.Patient.filter({ id: patient.id }),
  ]);
  if (!current) throw new Error("Le dossier n'est plus accessible");

  const now = new Date().toISOString();
  const state = Object.fromEntries(CONSENTS.map((c) => [c.key, hasConsent(current, c.key)]));
  state[key] = granted;
  const previous = current.gdpr_consent || {};
  const withdrawal = granted
    ? { revoked_date: previous.revoked_date, revoked_by: previous.revoked_by }
    : { revoked_date: now, revoked_by: user.email };

  await base44.entities.Patient.update(patient.id, {
    gdpr_consent: {
      ...state,
      data_sharing_consent: state.hub_access_consent,
      // L'onglet Hubs lit ce champ comme l'accord de partage : il ne doit pas
      // devenir vrai parce que le patient a accepté les e-mails.
      has_consented: state.hub_access_consent,
      consent_date: now,
      // Date du dernier choix pour chaque accord : c'est la preuve à montrer.
      consent_dates: { ...previous.consent_dates, [key]: now },
      consent_version: CONSENT_VERSION,
      recorded_by: user.email,
      method: 'manual',
      revoked: false,
      // Un ancien accord de partage garde son échéance tant qu'il n'est pas redonné.
      ...(state.hub_access_consent && key !== 'hub_access_consent' && previous.expires_at
        && { expires_at: previous.expires_at }),
      ...(withdrawal.revoked_date && withdrawal),
    },
  });

  return recordAudit({
    action: granted ? 'CONSENTEMENT_DONNE' : 'CONSENTEMENT_RETIRE',
    target_entity: 'Patient',
    target_id: patient.id,
    patient_id: patient.id,
    access_action: 'UPDATE',
    resource_type: 'Consentement',
    details: JSON.stringify({ accord: key, version: CONSENT_VERSION }),
  });
}
