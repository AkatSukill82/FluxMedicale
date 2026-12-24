/**
 * Seule table de croissance de l'application.
 *
 * Source : OMS, « Simplified field tables, weight-for-age BOYS, birth to 5 years
 * (percentiles) ». Une ligne par mois révolu, de 0 à 60 : [P3, P15, P50, P85, P97] en kg.
 *
 * Les autres courbes (filles, taille, périmètre crânien, poids de 5 à 10 ans) ne
 * sont pas là : leurs tables officielles restent à intégrer. Les anciennes tables
 * du logiciel étaient fausses, et une courbe absente vaut mieux qu'une courbe
 * fausse. Ne rien ajouter ici sans le fichier de l'OMS sous les yeux.
 */
const BOYS_WEIGHT = [
  [2.5, 2.9, 3.3, 3.9, 4.3], [3.4, 3.9, 4.5, 5.1, 5.7], [4.4, 4.9, 5.6, 6.3, 7.0], [5.1, 5.6, 6.4, 7.2, 7.9],
  [5.6, 6.2, 7.0, 7.9, 8.6], [6.1, 6.7, 7.5, 8.4, 9.2], [6.4, 7.1, 7.9, 8.9, 9.7], [6.7, 7.4, 8.3, 9.3, 10.2],
  [7.0, 7.7, 8.6, 9.6, 10.5], [7.2, 7.9, 8.9, 10.0, 10.9], [7.5, 8.2, 9.2, 10.3, 11.2], [7.7, 8.4, 9.4, 10.5, 11.5],
  [7.8, 8.6, 9.6, 10.8, 11.8], [8.0, 8.8, 9.9, 11.1, 12.1], [8.2, 9.0, 10.1, 11.3, 12.4], [8.4, 9.2, 10.3, 11.6, 12.7],
  [8.5, 9.4, 10.5, 11.8, 12.9], [8.7, 9.6, 10.7, 12.0, 13.2], [8.9, 9.7, 10.9, 12.3, 13.5], [9.0, 9.9, 11.1, 12.5, 13.7],
  [9.2, 10.1, 11.3, 12.7, 14.0], [9.3, 10.3, 11.5, 13.0, 14.3], [9.5, 10.5, 11.8, 13.2, 14.5], [9.7, 10.6, 12.0, 13.4, 14.8],
  [9.8, 10.8, 12.2, 13.7, 15.1], [10.0, 11.0, 12.4, 13.9, 15.3], [10.1, 11.1, 12.5, 14.1, 15.6], [10.2, 11.3, 12.7, 14.4, 15.9],
  [10.4, 11.5, 12.9, 14.6, 16.1], [10.5, 11.6, 13.1, 14.8, 16.4], [10.7, 11.8, 13.3, 15.0, 16.6], [10.8, 11.9, 13.5, 15.2, 16.9],
  [10.9, 12.1, 13.7, 15.5, 17.1], [11.1, 12.2, 13.8, 15.7, 17.3], [11.2, 12.4, 14.0, 15.9, 17.6], [11.3, 12.5, 14.2, 16.1, 17.8],
  [11.4, 12.7, 14.3, 16.3, 18.0], [11.6, 12.8, 14.5, 16.5, 18.3], [11.7, 12.9, 14.7, 16.7, 18.5], [11.8, 13.1, 14.8, 16.9, 18.7],
  [11.9, 13.2, 15.0, 17.1, 19.0], [12.1, 13.4, 15.2, 17.3, 19.2], [12.2, 13.5, 15.3, 17.5, 19.4], [12.3, 13.6, 15.5, 17.7, 19.7],
  [12.4, 13.8, 15.7, 17.9, 19.9], [12.5, 13.9, 15.8, 18.1, 20.1], [12.7, 14.1, 16.0, 18.3, 20.4], [12.8, 14.2, 16.2, 18.5, 20.6],
  [12.9, 14.3, 16.3, 18.7, 20.9], [13.0, 14.5, 16.5, 18.9, 21.1], [13.1, 14.6, 16.7, 19.1, 21.3], [13.3, 14.7, 16.8, 19.3, 21.6],
  [13.4, 14.9, 17.0, 19.5, 21.8], [13.5, 15.0, 17.2, 19.7, 22.1], [13.6, 15.2, 17.3, 19.9, 22.3], [13.7, 15.3, 17.5, 20.1, 22.5],
  [13.8, 15.4, 17.7, 20.3, 22.8], [13.9, 15.6, 17.8, 20.5, 23.0], [14.1, 15.7, 18.0, 20.7, 23.3], [14.2, 15.8, 18.2, 20.9, 23.5],
  [14.3, 16.0, 18.3, 21.1, 23.8],
];

const TABLES = { male: { weight: BOYS_WEIGHT } };
const BANDS = ['sous le P3', 'entre P3 et P15', 'entre P15 et P50', 'entre P50 et P85', 'entre P85 et P97', 'au-dessus du P97'];

/** Courbes de référence à tracer, ou liste vide. */
export const referenceCurve = (measure, gender) => (TABLES[gender]?.[measure] || [])
  .map(([p3, p15, p50, p85, p97], month) => ({ month, p3, p15, p50, p85, p97 }));

/** Pourquoi une mesure n'a pas de percentile, à afficher tel quel ; null si elle en a un. */
export function whyNoPercentile(measure, gender, ageMonths) {
  if (!['male', 'female'].includes(gender)) {
    return "Pas de percentile : le sexe (homme ou femme) n'est pas indiqué dans la fiche administrative, et les courbes en dépendent.";
  }
  if (measure === 'weight' && ageMonths > 120) {
    return "Pas de percentile : l'OMS ne publie pas de poids pour l'âge après 10 ans.";
  }
  const table = TABLES[gender]?.[measure];
  if (!table) {
    return "Pas de percentile : la table officielle de l'OMS pour cette mesure et ce sexe n'est pas encore intégrée au logiciel.";
  }
  if (!table[ageMonths]) return `Pas de percentile : la table intégrée va de 0 à ${(table.length - 1) / 12} ans.`;
  return null;
}

/** Position d'une mesure dans la table, à l'âge en mois révolus. Hors table : null, jamais d'extrapolation. */
export function percentileBand(value, measure, gender, ageMonths) {
  if (!(value > 0) || whyNoPercentile(measure, gender, ageMonths)) return null;
  const limits = TABLES[gender][measure][ageMonths];
  const index = limits.findIndex((limit) => value < limit);
  return BANDS[index === -1 ? BANDS.length - 1 : index];
}
