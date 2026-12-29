/**
 * Choix du patient qui s'imposent aux usages autres que les soins.
 *
 * Le dossier limité (RGPD, art. 18) reste lisible pour soigner, mais plus rien
 * n'en sort : ni e-mail, ni IA, ni statistique. Une opposition (art. 21) porte
 * sur un seul usage.
 */
export const OBJECTIONS = {
  email: 'Contact par e-mail',
  ia: 'Intelligence artificielle',
  statistiques: 'Statistiques et recherche',
  rappels: 'Rappels de vaccins et de dépistages',
  messages: 'Messages en ligne',
};

/** Pourquoi cet usage est refusé, ou null s'il est possible. */
export const usageRefusal = (patient, use) => {
  if (patient?.processing_restricted) {
    return "Le patient a demandé de limiter l'usage de son dossier. Il sert aux soins uniquement.";
  }
  if ((patient?.objections || []).some((o) => o.subject === OBJECTIONS[use])) {
    return `Le patient s'est opposé à cet usage de ses données (${OBJECTIONS[use].toLowerCase()}).`;
  }
  return null;
};

/**
 * Accords pour l'IA, un par usage. Le serveur refait ce contrôle avant chaque envoi : base44/shared/aiConsent.ts,
 * comparé par tests/unit/aiConsent.test.js.
 */
const agreed = (patient, field) => Boolean(patient.gdpr_consent && !patient.gdpr_consent.revoked && patient.gdpr_consent[field] === true);

/** Pourquoi un texte tiré du dossier de ce patient ne peut pas partir, ou null. */
export const aiTextRefusal = (patient) => usageRefusal(patient, 'ia')
  || (patient && !agreed(patient, 'ai_text_consent')
    ? "Le patient n'a pas donné son accord pour l'IA sur du texte (fiche administrative, accords du patient)."
    : null);

/** Pourquoi une photo, une voix ou un scan de ce patient ne peut pas partir, ou null. */
export const aiFileRefusal = (patient) => usageRefusal(patient, 'ia')
  || (patient && !agreed(patient, 'ai_media_consent')
    ? "Le patient n'a pas donné son accord pour l'IA sur photo ou voix (fiche administrative, accords du patient)."
    : null);

/** Pourquoi toute la visite de ce patient ne peut pas être enregistrée, ou null. L'accord pour une dictée ne suffit pas. */
export const aiListeningRefusal = (patient) => usageRefusal(patient, 'ia')
  || (!patient || !agreed(patient, 'ai_listening_consent')
    ? "Le patient n'a pas donné son accord pour l'écoute de la consultation (fiche administrative, accords du patient)."
    : null);
