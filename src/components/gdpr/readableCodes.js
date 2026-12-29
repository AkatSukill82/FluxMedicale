import { tr } from '@/i18n/translate';
import { FAMILY_MEMBERS } from '@/components/patients/historyTypes';

/** Les codes gardés dans les fiches, écrits en mots : un patient ou un confrère les lit sur le papier. */
export const CODES = {
  severity: { MILD: 'Légère', MODERATE: 'Modérée', SEVERE: 'Sévère', LIFE_THREATENING: 'Vitale' },
  allergy: { ACTIVE: 'Active', INACTIVE: 'Inactive', RESOLVED: 'Résolue' },
  history: { maladie_passee: 'Maladie passée', maladie_chronique: 'Maladie chronique', allergie: 'Allergie', chirurgie: 'Opération', antecedent_familial: 'Antécédent familial' },
  relative: FAMILY_MEMBERS,
  certificate: {
    incapacite_travail: 'Incapacité de travail', aptitude: 'Aptitude', accident_travail: 'Accident du travail',
    maladie_professionnelle: 'Maladie professionnelle', reprise_travail: 'Reprise du travail',
  },
  chapterIV: { DRAFT: 'Brouillon', PENDING: 'En attente', SUBMITTED: 'Envoyée', APPROVED: 'Acceptée', REJECTED: 'Refusée', EXPIRED: 'Expirée', CANCELLED: 'Annulée' },
  message: { pending: 'En attente', sent: 'Envoyé', delivered: 'Reçu', failed: 'Non envoyé' },
  document: {
    ATTESTATION: 'Attestation', LETTER: 'Lettre', LAB_ORDER: "Demande d'analyses", IMAGING_ORDER: "Demande d'imagerie", EFORM: 'Formulaire', CERTIFICATE: 'Certificat', PRESCRIPTION: 'Ordonnance', REPORT: 'Rapport',
    resultat_labo: 'Résultat de laboratoire', radiographie: 'Radiographie', scanner: 'Scanner', irm: 'IRM', echographie: 'Échographie', ecg: 'ECG', compte_rendu: 'Compte rendu',
    ordonnance: 'Ordonnance', courrier: 'Courrier', certificat: 'Certificat', facture: 'Facture', autre: 'Autre',
  },
};

CODES.resource = {
  Patient: 'Fiche du patient', Dossier: 'Dossier', Consultation: 'Consultation', ConsultationPhoto: 'Photo', Document: 'Document', PatientDocument: 'Document reçu', SecureDocument: 'Fichier privé',
  LabResult: 'Résultat de laboratoire', MedicalHistory: 'Antécédents', Prescription: 'Ordonnance', EPrescription: 'Ordonnance', VitalSigns: 'Mesures', MedicalReport: 'Rapport médical', FollowUpReport: 'Rapport de suivi',
  GeneratedReport: 'Rapport', ChapterIVRequest: 'Demande de remboursement (chapitre IV)', EHealthBoxMessage: 'Message eHealthBox', InternalMessage: 'Message interne', Invoice: 'Facture', Journal: 'Liste des accès',
};

/** Un code inconnu reste écrit tel quel : mieux qu'un vide. */
export const named = (list, code) => (code ? tr(CODES[list][code] || code) : '');
