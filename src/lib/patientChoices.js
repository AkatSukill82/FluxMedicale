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
