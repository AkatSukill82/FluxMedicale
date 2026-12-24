/**
 * Prestations qui ne vont pas ensemble sur une même attestation.
 *
 * Ces règles viennent des libellés officiels de la nomenclature (src/data/tarifs/officiel.js).
 * Elles ne remplacent pas les règles de cumul de l'INAMI : sans message, rien n'est garanti.
 */
const CONSULTATIONS = ['101010', '101032', '101076', '101673', '101710', '101732', '107435', '107472'];
const VISITS = [
  '103110', '103132', '103213', '103235', '103412', '103434', '104215', '104230', '104252', '104510', '104532', '104554',
  '106610', '106691', '107494', '107516', '107531', '107553',
];

/** Suppléments d'horaire : week-end et fériés de 8 à 21 h, ou de 21 à 8 h. Jamais les deux à la fois. */
const TIME_SUPPLEMENTS = [
  { codes: ['102410', '102432'], goWith: ['101032', '101076'] },
  { codes: ['102454', '102476'], goWith: ['101010'] },
];

/** @returns {string[]} ce qu'il faut vérifier, en phrases */
export function validateAllActs(acts) {
  const codes = acts.map((act) => act.code);
  const among = (list) => codes.filter((code) => list.includes(code));
  const consultations = among(CONSULTATIONS);
  const visits = among(VISITS);
  const messages = [];

  if (consultations.length > 1) messages.push(`Deux consultations sur la même attestation (${consultations.join(' et ')}) : gardez la bonne.`);
  if (visits.length > 1) messages.push(`Deux visites sur la même attestation (${visits.join(' et ')}) : gardez la bonne.`);
  if (consultations.length > 0 && visits.length > 0) {
    messages.push('Une consultation et une visite à domicile sur la même attestation : gardez celle qui a eu lieu.');
  }
  for (const { codes: supplements, goWith } of TIME_SUPPLEMENTS) {
    const chosen = among(supplements);
    if (chosen.length > 1) messages.push(`${supplements[0]} est pour le week-end de 8 à 21 h, ${supplements[1]} pour la nuit : gardez l'un des deux.`);
    if (chosen.length > 0 && among(goWith).length === 0) messages.push(`Le supplément ${chosen[0]} va avec la consultation ${goWith.join(' ou ')}.`);
  }
  return messages;
}
