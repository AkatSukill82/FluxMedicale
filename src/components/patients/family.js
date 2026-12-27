import { differenceInMonths, differenceInYears } from 'date-fns';
import { getPatientDisplayName } from '../agenda/agendaUtils.js';

/**
 * Liens de parenté entre patients.
 *
 * Un seul lien par paire : `relation` dit ce que l'autre personne est pour `patient_id`. Depuis son
 * dossier à elle, le même lien se lit à l'envers. Le nom d'un dossier lié ne se trouve que dans sa
 * fiche : qui n'a pas le droit de la lire ne voit rien du tout.
 */

/** Pour chaque lien : ce qu'il devient vu de l'autre côté, et ses mots (femme, homme, sexe inconnu). */
const RELATIONS = {
  PARENT: { inverse: 'ENFANT', labels: ['Mère', 'Père', 'Parent'], his: ['Sa mère', 'Son père', 'Son parent'] },
  EPOUX: { inverse: 'EPOUX', labels: ['Épouse', 'Mari', 'Époux ou épouse'], his: ['Sa femme', 'Son mari', 'Son époux ou épouse'] },
  PARTENAIRE: { inverse: 'PARTENAIRE', labels: ['Partenaire', 'Partenaire', 'Partenaire'], his: ['Sa partenaire', 'Son partenaire', 'Son ou sa partenaire'] },
  ENFANT: { inverse: 'PARENT', labels: ['Fille', 'Fils', 'Enfant'], his: ['Sa fille', 'Son fils', 'Son enfant'] },
  FRATRIE: { inverse: 'FRATRIE', labels: ['Sœur', 'Frère', 'Frère ou sœur'], his: ['Sa sœur', 'Son frère', 'Son frère ou sa sœur'] },
  GRAND_PARENT: { inverse: 'PETIT_ENFANT', labels: ['Grand-mère', 'Grand-père', 'Grand-parent'], his: ['Sa grand-mère', 'Son grand-père', 'Son grand-parent'] },
  PETIT_ENFANT: { inverse: 'GRAND_PARENT', labels: ['Petite-fille', 'Petit-fils', 'Petit-enfant'], his: ['Sa petite-fille', 'Son petit-fils', 'Son petit-enfant'] },
  TUTEUR: { inverse: 'SOUS_TUTELLE', labels: ['Tutrice', 'Tuteur', 'Tuteur ou tutrice'], his: ['Sa tutrice', 'Son tuteur', 'Son tuteur ou sa tutrice'] },
  SOUS_TUTELLE: { inverse: 'TUTEUR', labels: ['Personne sous tutelle', 'Personne sous tutelle', 'Personne sous tutelle'], his: ['Une personne sous sa tutelle', 'Une personne sous sa tutelle', 'Une personne sous sa tutelle'] },
  AUTRE: { inverse: 'AUTRE', labels: ['Autre lien', 'Autre lien', 'Autre lien'], his: ['Autre lien', 'Autre lien', 'Autre lien'] },
};
const ORDER = Object.keys(RELATIONS);
const word = (list, gender) => list[{ female: 0, male: 1 }[gender] ?? 2];

/** « Mère », « Frère »… `note` : le lien écrit en toutes lettres, pour « Autre lien ». */
export const relationLabel = (relation, gender, note) => (relation === 'AUTRE' && note) || word((RELATIONS[relation] || RELATIONS.AUTRE).labels, gender);

/** Choix possibles pour une personne de ce sexe ; sans dossier, son sexe se déduit du mot choisi. */
export function relationChoices(gender, hasRecord = true) {
  if (hasRecord) return ORDER.map((relation) => ({ relation, label: word(RELATIONS[relation].his, gender) }));
  return ORDER.flatMap((relation) => {
    const [female, male] = RELATIONS[relation].his;
    return female === male ? [{ relation, label: female }] : [{ relation, gender: 'female', label: female }, { relation, gender: 'male', label: male }];
  });
}

/** « 8 ans », ou en mois avant deux ans. Vide si la date de naissance manque. */
export function ageText(birthDate, today = new Date()) {
  const born = birthDate ? new Date(birthDate) : null;
  if (!born || Number.isNaN(born.getTime()) || born > today) return '';
  const months = differenceInMonths(today, born);
  return months < 24 ? `${months} mois` : `${differenceInYears(today, born)} ans`;
}

const otherEnd = (patient, link) => (link.patient_id === patient.id ? link.related_patient_id : link.patient_id);

/** Dossiers à lire pour afficher la famille de ce patient. */
export const relatedIds = (patient, links) => [...new Set(links.map((link) => otherEnd(patient, link)).filter(Boolean))];

/**
 * La famille d'un patient, dans l'ordre : parents, couple, enfants, fratrie…
 *
 * @param {object} patient
 * @param {object[]} links     fiches FamilyLink, des deux côtés ; les autres sont ignorées
 * @param {object[]} patients  dossiers que la personne connectée peut lire
 * @returns {{ id: string, relation: string, label: string, name: string, phone: string, patient: object|null, link: object }[]}
 *   `patient` : son dossier, ou null si elle n'en a pas ici
 */
export function familyOf(patient, links, patients) {
  const byId = new Map(patients.map((p) => [p.id, p]));
  return links.filter((link) => [link.patient_id, link.related_patient_id].includes(patient.id)).flatMap((link) => {
    const isOwn = link.patient_id === patient.id;
    const id = otherEnd(patient, link);
    const record = id ? byId.get(id) : null;
    // Dossier illisible ou supprimé : dire qu'il existe trahirait déjà cette personne.
    if (id && !record) return [];
    const relation = isOwn ? link.relation : (RELATIONS[link.relation] || RELATIONS.AUTRE).inverse;
    const label = isOwn || relation !== 'AUTRE' || !link.relation_note
      ? relationLabel(relation, record ? record.gender : link.related_gender, link.relation_note)
      : `Lien noté dans son dossier : ${link.relation_note}`;
    return [{
      id: link.id, link, patient: record, relation, label,
      name: record ? getPatientDisplayName(record) || 'Patient sans nom' : link.related_name || 'Sans nom',
      phone: record ? record.telecom?.find((c) => c.system === 'phone')?.value || '' : link.related_phone || '',
    }];
  }).sort((a, b) => ORDER.indexOf(a.relation) - ORDER.indexOf(b.relation)
    || String(a.patient?.birthDate || '9').localeCompare(String(b.patient?.birthDate || '9')) || a.name.localeCompare(b.name, 'fr'));
}

const OLDER = ['PARENT', 'GRAND_PARENT'];
const YOUNGER = ['ENFANT', 'PETIT_ENFANT'];

/** Pourquoi ce lien n'est pas possible, en une phrase ; vide s'il l'est. */
export function linkProblem({ patient, person, relation, links }) {
  if (!person) return '';
  if (person.id === patient.id) return 'Un patient ne peut pas être lié à lui-même.';
  if (relatedIds(patient, links).includes(person.id)) return 'Ces deux dossiers sont déjà liés.';
  const [older, younger] = OLDER.includes(relation) ? [person, patient] : YOUNGER.includes(relation) ? [patient, person] : [];
  if (older?.birthDate && younger?.birthDate && older.birthDate >= younger.birthDate) {
    return `${getPatientDisplayName(older)} n'est pas plus âgé${older.gender === 'female' ? 'e' : older.gender === 'male' ? '' : '(e)'} que ${getPatientDisplayName(younger)}. Vérifiez le lien ou les dates de naissance.`;
  }
  return '';
}
