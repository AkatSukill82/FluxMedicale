import { LANG } from '../../i18n/language.js';
import { paperName } from '../../lib/names.js';
import { createPaper, letterhead, plain, TONES } from '../../lib/paper.js';
import { formatDate } from '../prescriptions/drugSafety.js';
import { foodOf, momentsOf, stepLines } from './posology.js';

/** Les mots de la feuille, dans la langue du patient et non dans celle du médecin. */
export const SHEET_LANGUAGES = {
  fr: {
    title: 'Mon traitement', name: 'Patient', born: 'Né(e) le', head: ['Médicament', 'Matin', 'Midi', 'Soir', 'Coucher', 'À savoir'],
    food: { before: 'Avant le repas', during: 'Pendant le repas', after: 'Après le repas' },
    empty: 'Aucun traitement noté.', allergies: 'Allergies', phone: 'Tél. :',
    end: 'Montrez cette feuille à chaque médecin, à l\'hôpital et à la pharmacie. Ne changez rien sans en parler à votre médecin ou à votre pharmacien. Urgence : 112.',
  },
  nl: {
    title: 'Mijn behandeling', name: 'Patiënt', born: 'Geboren op', head: ['Geneesmiddel', 'Ochtend', 'Middag', 'Avond', 'Slapengaan', 'Goed om te weten'],
    food: { before: 'Voor de maaltijd', during: 'Tijdens de maaltijd', after: 'Na de maaltijd' },
    empty: 'Geen behandeling genoteerd.', allergies: 'Allergieën', phone: 'Tel.:',
    end: 'Toon dit blad aan elke arts, in het ziekenhuis en in de apotheek. Verander niets zonder uw arts of apotheker te raadplegen. Noodgeval: 112.',
  },
  de: {
    title: 'Meine Behandlung', name: 'Patient', born: 'Geboren am', head: ['Medikament', 'Morgens', 'Mittags', 'Abends', 'Zur Nacht', 'Gut zu wissen'],
    food: { before: 'Vor dem Essen', during: 'Zum Essen', after: 'Nach dem Essen' },
    empty: 'Keine Behandlung eingetragen.', allergies: 'Allergien', phone: 'Tel.:',
    end: 'Zeigen Sie dieses Blatt jedem Arzt, im Krankenhaus und in der Apotheke. Ändern Sie nichts ohne Rücksprache mit Ihrem Arzt oder Apotheker. Notfall: 112.',
  },
  en: {
    title: 'My treatment', name: 'Patient', born: 'Born on', head: ['Medicine', 'Morning', 'Noon', 'Evening', 'Bedtime', 'Good to know'],
    food: { before: 'Before meals', during: 'With meals', after: 'After meals' },
    empty: 'No treatment recorded.', allergies: 'Allergies', phone: 'Tel.:',
    end: 'Show this sheet to every doctor, at the hospital and at the pharmacy. Do not change anything without talking to your doctor or pharmacist. Emergency: 112.',
  },
};
const MOMENTS = ['matin', 'midi', 'soir', 'coucher'];

/**
 * Une ligne par médicament : la quantité à chaque moment quand la posologie est tout à fait claire, sinon le texte du
 * médecin tel quel : ni interprété, ni traduit à moitié.
 *
 * @param {object[]} lines  résultat de `treatmentLines`
 */
export const sheetRows = (lines, { food }) => lines.map(({ title, dosage, posology, text }) => {
  if (!posology) return [text, '', '', '', '', ''];
  const name = [title, dosage].filter(Boolean).join(' ');
  const moments = momentsOf(posology);
  if (moments) return [name, ...MOMENTS.map((moment) => moments[moment] || ''), food[foodOf(posology)] || ''];
  return [name, '', '', '', '', (stepLines(posology) || [posology]).join('\n')];
});

/** Le métier et le numéro INAMI s'écrivent dans la langue du médecin : sur une feuille dans une autre langue, l'adresse et le téléphone suffisent. */
const plainHead = (doctor, words) => ({
  name: paperName(doctor), logo: doctor?.logo,
  lines: [doctor?.adresse_cabinet, doctor?.telephone_cabinet && `${words.phone} ${doctor.telephone_cabinet}`].filter(Boolean).map(plain),
});

/** La feuille à garder dans le portefeuille ou sur le frigo. */
export function treatmentSheet({ patient, name, allergies, lines, doctor, language }) {
  const words = SHEET_LANGUAGES[language];
  const paper = createPaper({
    tone: TONES.ordonnance, title: plain(words.title), from: language === LANG ? letterhead(doctor) : plainHead(doctor, words),
    who: [[plain(words.name), plain(name)], [plain(words.born), formatDate(patient.birthDate)], [plain(words.allergies), plain(allergies)]],
  });
  if (lines.length) paper.table(words.head.map(plain), sheetRows(lines, words).map((row) => row.map(plain)));
  else paper.write(plain(words.empty), { gap: 4 });
  paper.write(plain(words.end), { size: 11, gap: 2 });
  return paper.finish();
}
