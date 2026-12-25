import { getDrugName } from '../prescriptions/drugSafety';
import { COLON } from '@/i18n/language';
import { tr } from '@/i18n/translate';

const describeDrug = (drug) => [
  getDrugName(drug), drug?.dosage, drug?.frequency || drug?.posologie,
].filter(Boolean).join(', ');

/**
 * Une ligne par médicament : quand la fiche note librement un médicament aussi prescrit,
 * les deux posologies sont réunies pour qu'il ne paraisse pas pris deux fois.
 */
export function describeTreatment(drugs) {
  const prescribed = drugs.filter((d) => d?.frequency || d?.posologie || d?.dosage);
  const lines = prescribed.map((d) => ({ name: getDrugName(d).toLowerCase(), text: describeDrug(d) }));
  drugs.filter((d) => !prescribed.includes(d)).forEach((d) => {
    const noted = getDrugName(d);
    const same = lines.find(({ name }) => noted.toLowerCase().startsWith(name) && !/^[\p{L}\d]/u.test(noted.slice(name.length)));
    const rest = same && noted.slice(same.name.length).replace(/^[\s,:;-]+/, '');
    if (!same) lines.push({ name: noted.toLowerCase(), text: noted });
    // La même posologie, écrite deux fois, n'apprend rien.
    else if (rest && !same.text.toLowerCase().endsWith(rest.toLowerCase())) same.text += ` (${tr('noté dans la fiche')}${COLON}${rest})`;
  });
  return lines.map((l) => l.text);
}
