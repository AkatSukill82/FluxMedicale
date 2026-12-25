/** Genres de documents, tels que l'app les nomme : clés de traduction pour ceux qu'elle écrit, textes pour les fichiers ajoutés. */
export const WRITTEN_TYPES = {
  ATTESTATION: 'docs.type.attestation', LETTER: 'docs.type.letter', LAB_ORDER: 'docs.type.labOrder', IMAGING_ORDER: 'docs.type.imagingOrder',
  CERTIFICATE: 'docs.type.certificate', PRESCRIPTION: 'docs.type.prescription', REPORT: 'docs.type.report', DEMANDE_EXAMEN: 'docs.type.examRequest',
  LETTRE_LIAISON: 'docs.type.liaisonLetter', CERTIFICAT_MEDICAL: 'docs.type.certificate',
};
export const FILE_TYPES = {
  resultat_labo: 'Résultat de laboratoire', radiographie: 'Radiographie', scanner: 'Scanner', irm: 'IRM', echographie: 'Échographie', ecg: 'ECG',
  compte_rendu: 'Compte-rendu', ordonnance: 'Ordonnance', courrier: 'Courrier', certificat: 'Certificat', facture: 'Facture', autre: 'Autre',
};
/** Lettre écrite dans la page Lettres : elle s'y rouvre, avec sa mise en page. */
export const isLetter = (doc) => doc.type === 'LETTER' && (doc.tags || []).includes('lettre');
