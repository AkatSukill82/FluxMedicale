import { getDrugName } from '../prescriptions/drugSafety';
import { COLON } from '@/i18n/language';
import { tr } from '@/i18n/translate';

export const FREQUENCY_OPTIONS = [
  { value: '1x/jour', label: '1x par jour' },
  { value: '2x/jour', label: '2x par jour' },
  { value: '3x/jour', label: '3x par jour' },
  { value: '4x/jour', label: '4x par jour' },
  { value: 'matin', label: 'Le matin' },
  { value: 'soir', label: 'Le soir' },
  { value: 'matin+soir', label: 'Matin et soir' },
  { value: 'midi', label: 'À midi' },
  { value: 'au_repas', label: 'Aux repas' },
  { value: 'avant_repas', label: 'Avant les repas' },
  { value: 'apres_repas', label: 'Après les repas' },
  { value: 'au_coucher', label: 'Au coucher' },
  { value: 'si_necessaire', label: 'Si nécessaire' },
  { value: '1x/semaine', label: '1x par semaine' },
  { value: 'autre', label: 'Autre (préciser)' },
];

/** Une fréquence choisie dans la liste, en mots ; une posologie écrite par le médecin reste telle quelle. */
const posologyOf = (drug) => tr(FREQUENCY_OPTIONS.find(({ value }) => value === drug?.frequency)?.label) || drug?.frequency || drug?.posologie;

const describeDrug = (drug) => [
  getDrugName(drug), drug?.dosage, posologyOf(drug),
].filter(Boolean).join(', ');

/**
 * Une ligne par médicament : quand la fiche note librement un médicament aussi prescrit,
 * les deux posologies sont réunies pour qu'il ne paraisse pas pris deux fois.
 */
export const describeTreatment = (drugs) => treatmentLines(drugs).map((line) => line.text);

/** Les mêmes lignes, avec le nom et la posologie à part. Deux posologies qui diffèrent : `posology` manque, et seul le texte compte. */
export function treatmentLines(drugs) {
  const prescribed = drugs.filter((d) => d?.frequency || d?.posologie || d?.dosage);
  const lines = prescribed.map((d) => ({ name: getDrugName(d).toLowerCase(), title: getDrugName(d), dosage: d.dosage, posology: posologyOf(d), text: describeDrug(d) }));
  drugs.filter((d) => !prescribed.includes(d)).forEach((d) => {
    const noted = getDrugName(d);
    const same = lines.find(({ name }) => noted.toLowerCase().startsWith(name) && !/^[\p{L}\d]/u.test(noted.slice(name.length)));
    const rest = same && noted.slice(same.name.length).replace(/^[\s,:;-]+/, '');
    if (!same) lines.push({ name: noted.toLowerCase(), title: noted, text: noted });
    // La même posologie, écrite deux fois, n'apprend rien.
    else if (rest && !same.text.toLowerCase().endsWith(rest.toLowerCase())) { same.text += ` (${tr('noté dans la fiche')}${COLON}${rest})`; same.posology = undefined; }
  });
  return lines;
}
