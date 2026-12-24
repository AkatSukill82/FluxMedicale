/** Page du rapport au médecin traitant, rempli avec cette consultation (à passer à createPageUrl). */
export const reportPage = (patientId, consultationId) => `Lettres?patient=${patientId}&modele=rapport&consultation=${consultationId}`;

/** Le libellé officiel de certains codes de spécialiste demande un rapport écrit au médecin traitant. */
const REQUIRED = /rapport (écrit|médical) obligatoire au médecin (traitant|généraliste)/i;
export const codesWithReport = (codes) => codes.filter(({ title_fr: label }) => REQUIRED.test(label || '')).map(({ code }) => code);
