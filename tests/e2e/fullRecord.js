import { addDays, format } from 'date-fns';
import data, { people } from './data.js';
import { healthOne, labMessage, medidoc } from '../support/labMessages.js';

/** Un patient inventé au dossier bien rempli, ajouté aux autres pour la démo, les captures et l'essai de sa page. */

const { claire, tom } = people;
const day = (offset) => format(addDays(new Date(), offset), 'yyyy-MM-dd');
const at = (offset, time = '10:20') => new Date(`${day(offset)}T${time}:00`).toISOString();
const by = (author, id, offset, fields) => ({
  id, created_by: author.email, created_by_id: author.id, created_date: at(offset), updated_date: at(offset), cabinet_id: 'oak', patient_id: 'georges', ...fields,
});
const visit = (author, offset, motif, diagnostic, fields = {}) => by(author, `georges-visit${offset}`, offset, {
  medecin_email: author.email, date_consultation: at(offset), motif, diagnostic, statut: 'Verrouillee', ...fields,
});
const history = (id, type, title, fields = {}) => by(tom, `georges-${id}`, -900, { type, title, is_active: true, ...fields });
const vitals = (offset, fields) => by(tom, `georges-vitals${offset}`, offset, { measured_at: at(offset), ...fields });
const analysis = (name, value, unit, reference_low, reference_high, flag = 'normal') => ({ name, value: String(value).replace('.', ','), numeric_value: value, unit, reference_low, reference_high, flag });

export const fullRecord = {
  Patient: [{
    ...data.Patient[1], id: 'georges', name: [{ use: 'official', family: 'Lemaire', given: ['Georges'] }], birthDate: '1954-03-08', gender: 'male',
    allergies: 'Pénicilline', patient_id: undefined,
    care_wishes: 'Pas de réanimation. Déclaration anticipée signée en 2024.', groupe_sanguin: 'A+',
    trusted_person: { name: 'Anne Lemaire', relation: 'fille', phone: '0470 00 00 22' },
    notes_importantes: 'Entend mal à gauche : parler face à lui.\nVient avec sa fille le mardi.\nPréfère les comprimés à croquer.',
  }],
  MedicalHistory: [
    history('hta', 'maladie_chronique', 'Hypertension artérielle', { date_onset: '2009-05-01' }),
    history('diabete', 'maladie_chronique', 'Diabète de type 2', { date_onset: '2016-02-01' }),
    history('fa', 'maladie_chronique', 'Fibrillation auriculaire', { date_onset: '2021-09-01' }),
    history('hanche', 'chirurgie', 'Prothèse de hanche droite', { date_onset: '2019-11-12' }),
    history('appendice', 'chirurgie', 'Appendicectomie', { date_onset: '1971-01-01' }),
    history('pneumonie', 'maladie_passee', 'Pneumonie', { date_onset: '2018-01-15' }),
    history('pere', 'antecedent_familial', 'Infarctus à 58 ans', { family_member: 'pere' }),
  ],
  Prescription: [by(tom, 'georges-rx', -21, {
    medecin_email: tom.email, date_prescription: at(-21), tracking_status: 'ACTIVE',
    medicaments: [
      ['Bisoprolol 5 mg', '1 le matin'], ['Apixaban 5 mg', '1 matin et soir'], ['Metformine 850 mg', '1 matin et soir'], ['Périndopril 5 mg', '1 le matin'], ['Atorvastatine 20 mg', '1 le soir'],
    ].map(([nom_produit, posologie]) => ({ nom_produit, posologie, duree_traitement: '90 jours' })),
  })],
  Consultation: [
    visit(tom, -21, 'Contrôle tension et diabète', 'Hypertension mal équilibrée', {
      anamnese: 'Se sent bien. Pas de vertige ni de douleur thoracique. Oublie parfois le comprimé du soir.',
      examen_clinique: 'Cœur irrégulier, sans souffle. Poumons clairs. Pas d’œdème.',
      prescriptions: 'Périndopril augmenté à 5 mg. Tension à la maison pendant 7 jours. Revoir dans un mois.',
    }),
    visit(claire, -74, 'Toux depuis 10 jours', 'Bronchite aiguë', { anamnese: 'Toux grasse, pas de fièvre.', prescriptions: 'Repos, hydratation. Revoir si fièvre ou essoufflement.' }),
    visit(tom, -132, 'Renouvellement du traitement', 'Diabète équilibré', { prescriptions: 'Même traitement pour 3 mois. Prise de sang avant la prochaine visite.' }),
    visit(tom, -201, 'Douleur au genou gauche', 'Arthrose du genou', { prescriptions: 'Paracétamol si douleur. Kinésithérapie, 9 séances.' }),
    visit(claire, -260, 'Vaccin contre la grippe', 'Vaccination'),
    visit(tom, -318, 'Fatigue', 'Anémie légère', { prescriptions: 'Bilan sanguin complet, ferritine.' }),
    visit(tom, -380, 'Contrôle annuel', 'Bilan stable', { prescriptions: 'Examen des yeux et des pieds demandé.' }),
    visit(tom, -455, 'Lombalgie', 'Lumbago', { prescriptions: 'Rester actif. Paracétamol 1 g, 3 fois par jour, 5 jours.' }),
    visit(claire, -530, 'Plaie à la main', 'Plaie superficielle', { prescriptions: 'Nettoyage, 2 points. Fils à retirer dans 10 jours.' }),
    visit(tom, -610, 'Contrôle tension', 'Hypertension équilibrée'),
  ],
  VitalSigns: [
    vitals(-21, { consultation_id: 'georges-visit-21', systolic_bp: 158, diastolic_bp: 92, heart_rate: 78, weight: 86.5, height: 174, bmi: 28.6 }),
    vitals(-132, { consultation_id: 'georges-visit-132', systolic_bp: 142, diastolic_bp: 85, heart_rate: 74, weight: 87.2, glycemia: 131 }),
  ],
  LabResult: [
    by(tom, 'georges-lab-old', -140, { laboratory_name: 'Labo Namur', sample_date: at(-140), source: 'manual', status: 'validated', read_at: at(-139), results: [analysis('HbA1c', 6.8, '%', undefined, 6, 'high'), analysis('eGFR', 68, 'mL/min', 60), analysis('LDL', 62, 'mg/dL', undefined, 70)] }),
    by(tom, 'georges-lab', -25, { laboratory_name: 'Labo Namur', sample_date: at(-25), source: 'manual', status: 'validated', read_at: at(-24), has_abnormal: true, results: [analysis('HbA1c', 7.6, '%', undefined, 6, 'high'), analysis('eGFR', 57, 'mL/min', 60, undefined, 'low'), analysis('LDL', 64, 'mg/dL', undefined, 70)] }),
  ],
  Vaccination: [
    by(claire, 'georges-flu', -260, { vaccine_name: 'Vaxigrip Tetra', vaccine_type: 'GRIPPE', vaccination_date: day(-260) }),
    by(tom, 'georges-pneumo', -700, { vaccine_name: 'Prevenar 20', vaccine_type: 'PNEUMOCOQUE', vaccination_date: day(-700) }),
  ],
  FollowUpTask: [by(tom, 'georges-task', -21, { task_type: 'CUSTOM', title: 'Revoir la tension', due_date: day(6), status: 'PENDING', assigned_to: tom.email })],
};

const compact = (offset) => day(offset).split('-').reverse().join('');
const georges = { family: 'Lemaire', given: 'Georges', birth: '08031954' };
fullRecord.EHealthBoxMessage = [
  labMessage(tom, 'labo-georges', at(-1), { sender: 'Labo Namur' }),
  labMessage(tom, 'labo-culture', at(-2), { sender: 'Labo de la Gare', subject: 'Bactériologie' }),
  labMessage(tom, 'labo-inconnu', at(-3), { sender: 'Labo Namur' }),
];
/** Pièces jointes des messages. */
export const fullFiles = {
  'prive/labo-georges': Buffer.from(healthOne({ ...georges, sex: 'M', order: 'N26-1184', laboratory: 'Labo Namur', date: compact(-2), text: 'Prélèvement à jeun.', results: [
    ['HBA1C', 'HbA1c', '<6', '%', '+', '7,9'], ['GFR', 'eGFR', '>60', 'mL/min', '-', '54'], ['K', 'Potassium', '3,5 - 5,1', 'mmol/L', '', '4,6'], ['LDL', 'LDL', '<70', 'mg/dL', '', '66'],
  ] })),
  'prive/labo-culture': Buffer.from(medidoc({ ...georges, sex: 'Y', order: 'G-552', laboratory: 'LABO DE LA GARE', date: day(-3).replaceAll('-', ''), title: 'CULTURE D\'URINE', lines: ['Aspect            clair', 'Leucocytes        < 10 /µL', 'Culture           négative', '', 'Pas de germe pathogène.'] })),
  'prive/labo-inconnu': Buffer.from(healthOne({ family: 'Dumont', given: 'Alice', sex: 'V', birth: '17051988', order: 'N26-1171', laboratory: 'Labo Namur', date: compact(-4), results: [
    ['TSH', 'TSH', '0,4 - 4,0', 'mU/L', '+', '6,2'], ['FER', 'Ferritine', '15 - 150', 'µg/L', '', '48'],
  ] })),
};

/** Les patients habituels, et celui-ci. */
export const withFullRecord = Object.fromEntries(
  [...new Set([...Object.keys(data), ...Object.keys(fullRecord)])].map((name) => [name, [...(data[name] || []), ...(fullRecord[name] || [])]]),
);
