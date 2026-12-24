import { addDays, addYears, format } from 'date-fns';

/** Un cabinet inventé de deux médecins et une secrétaire, et une médecin d'ailleurs. */

const today = new Date();
const day = (offset) => format(addDays(today, offset), 'yyyy-MM-dd');
const at = (offset, time = '10:00') => new Date(`${day(offset)}T${time}:00`).toISOString();
const born = (age) => format(addDays(addYears(today, -age), -40), 'yyyy-MM-dd');

const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
export const people = {
  claire: { id: 'claire', email: 'claire.fontaine@example.be', full_name: 'Claire Fontaine', role: 'admin', numero_inami: '10000000001', specialite: 'Médecine Générale', ...OAK },
  tom: { id: 'tom', email: 'tom.maes@example.be', full_name: 'Tom Maes', role: 'editor', numero_inami: '10000000002', specialite: 'Médecine Générale', ...OAK },
  sofia: { id: 'sofia', email: 'accueil@example.be', full_name: 'Sofia Rossi', role: 'user', ...OAK },
  lena: { id: 'lena', email: 'lena.vos@example.be', full_name: 'Lena Vos', role: 'editor', numero_inami: '10000000003' },
};

const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: at(-90), updated_date: at(-90), cabinet_id: author.cabinet_id || author.id, ...fields });
const patient = (author, id, given, family, gender, age, fields) => by(author, id, {
  name: [{ use: 'official', family, given: [given] }], gender, birthDate: born(age), statut: 'Actif',
  telecom: [{ system: 'phone', value: '0470 00 00 10' }], address: [{ line: ['Rue des Tilleuls 14'], postalCode: '5000', city: 'Namur', country: 'BE' }],
  gdpr_consent: { has_consented: true, data_processing_consent: true, consent_date: at(-200) }, ...fields,
});

const potassium = (value, flag) => ({ name: 'Potassium', value: String(value).replace('.', ','), numeric_value: value, unit: 'mmol/L', reference_low: 3.5, reference_high: 5.1, flag });
const hba1c = (value) => ({ name: 'HbA1c', value: String(value).replace('.', ','), numeric_value: value, unit: '%', reference_high: 6, flag: 'high' });
const { claire, tom, lena } = people;

export default {
  User: Object.values(people),
  Feedback: [
    by(tom, 'fb-bug', { author_id: 'tom', author_email: tom.email, author_name: tom.full_name, kind: 'probleme', impact: 'bloque', text: 'Le bouton Payé ne répond pas sur ma tablette.', page: 'Facturation', app_version: '0.8', screen: '1180x820', browser: 'Safari 18', status: 'recu', priority: 1 }),
    by(tom, 'fb-idea', { author_id: 'tom', author_email: tom.email, author_name: tom.full_name, kind: 'idee', text: 'Imprimer la liste des patients à rappeler.', page: 'Patients', app_version: '0.8', status: 'a_valider', priority: 3, proposal: 'Ajouter un bouton « Imprimer » dans la liste. Le papier contiendrait des noms de patients.', proposal_id: 'p1', files: ['src/components/recalls/recalls.js'] }),
    by(claire, 'fb-done', { author_id: 'claire', author_email: claire.email, author_name: claire.full_name, kind: 'idee', text: 'Agrandir les lettres.', page: 'Dashboard', app_version: '0.5', status: 'fait', priority: 3, fixed_in: '0.6', reply: 'Dans Paramètres, onglet Affichage.' }),
  ],
  Cabinet: [{ id: 'oak', created_by: claire.email, created_date: at(-300), nom: 'Cabinet du Chêne', adresse: 'Rue du Chêne 2', ville: 'Namur' }],
  CabinetConfig: [{ id: 'cfg', created_by: claire.email, created_date: at(-300), cabinet_name: 'Cabinet du Chêne' }],
  Patient: [
    patient(claire, 'helene', 'Hélène', 'Vandamme', 'female', 62, { allergies: 'Pénicilline', antecedents_medicaux: 'Diabète de type 2', medicaments_actuels: 'Metformine 850 mg, 1 matin et soir' }),
    patient(tom, 'marc', 'Marc', 'Delvaux', 'male', 77, { allergies: 'Aspirine' }),
    patient(claire, 'jeanne', 'Jeanne', 'Lambert', 'female', 81, { cabinet_id: '', notes_importantes: 'Refuse le partage' }),
    patient(lena, 'ines', 'Inès', 'Mertens', 'female', 34),
  ],
  Allergy: [by(claire, 'allergy-1', { patient_id: 'helene', allergen: 'Pénicilline', allergen_type: 'MEDICATION', severity: 'SEVERE', status: 'ACTIVE' })],
  LabResult: [
    by(claire, 'lab-1', { patient_id: 'helene', laboratory_name: 'Labo Namur', sample_date: at(-200), source: 'manual', status: 'validated', read_at: at(-199), has_abnormal: true, results: [potassium(4.2, 'normal'), hba1c(7.9)] }),
    by(claire, 'lab-2', { patient_id: 'helene', laboratory_name: 'Labo Namur', sample_date: at(-30), source: 'manual', status: 'validated', read_at: at(-29), has_abnormal: true, results: [potassium(5.6, 'high'), hba1c(7.1)] }),
    // Repris d'un autre logiciel : indicateur que l'app ne connaît pas.
    by(lena, 'lab-3', { patient_id: 'ines', laboratory_name: 'Labo Dinant', sample_date: at(-900), source: 'manual', status: 'validated', read_at: at(-899), results: [{ name: 'Créatinine', value: '1,4', unit: 'mg/dL', flag: 'H' }] }),
  ],
  FollowUpTask: [
    by(claire, 'task-late', { patient_id: 'helene', task_type: 'CUSTOM', title: 'Contrôle du potassium', due_date: day(-3), status: 'PENDING', assigned_to: claire.email }),
    by(claire, 'task-far', { patient_id: 'marc', task_type: 'CUSTOM', title: 'Contrôle annuel', due_date: day(200), status: 'PENDING', assigned_to: claire.email }),
  ],
  Vaccination: [by(tom, 'vaccine-1', { patient_id: 'marc', vaccine_name: 'Prevenar 20', vaccine_type: 'PNEUMOCOQUE', vaccination_date: day(-400), next_dose_date: day(10) })],
  Consultation: [
    by(claire, 'consult-1', { patient_id: 'helene', medecin_email: claire.email, date_consultation: at(-30), motif: 'Contrôle du diabète', diagnostic: 'Diabète équilibré', statut: 'Completee' }),
    by(claire, 'consult-draft', { patient_id: 'marc', medecin_email: claire.email, date_consultation: at(-2), motif: 'Brouillon de Claire', statut: 'Brouillon' }),
  ],
  Prescription: [
    by(claire, 'rx-1', { patient_id: 'helene', medecin_email: claire.email, date_prescription: at(-30), medicaments: [{ nom_produit: 'Metformine 850 mg', posologie: '1 matin et soir', duree_traitement: '90 jours' }], tracking_status: 'ACTIVE' }),
    by(tom, 'rx-2', { patient_id: 'marc', medecin_email: tom.email, date_prescription: at(-10), medicaments: [{ nom_produit: 'Bisoprolol 2,5 mg', posologie: '1 le matin', duree_traitement: '90 jours' }], tracking_status: 'ACTIVE' }),
  ],
  RendezVous: [
    by(claire, 'rdv-1', { patient_id: 'helene', date: day(0), heure_debut: '09:00', heure_fin: '09:20', type_consultation: 'Consultation', motif: 'Contrôle', statut: 'Confirmé', medecin_assigne: claire.email }),
    by(tom, 'rdv-2', { patient_id: 'marc', date: day(0), heure_debut: '10:00', heure_fin: '10:20', type_consultation: 'Consultation', motif: 'Tension', statut: 'Planifié', medecin_assigne: tom.email }),
  ],
};
