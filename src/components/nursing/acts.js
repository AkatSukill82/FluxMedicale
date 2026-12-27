/**
 * Soins qu'une infirmière note, du plus courant au plus rare.
 *
 * `asked` : il faut la demande d'un médecin. `detailed` : la demande dit quoi, et combien (`hint`).
 * Le serveur a la même liste (base44/shared/nursing.ts) et refuse le reste ; tests/unit/nursing.test.js les compare.
 */
export const ACTS = [
  { key: 'parametres', label: 'Tension et mesures', asked: false, detailed: false },
  { key: 'plaie', label: 'Soin de plaie', asked: false, detailed: false },
  { key: 'sang', label: 'Prise de sang', asked: true, detailed: true, hint: 'Analyses demandées, à jeun ou non' },
  { key: 'injection', label: 'Injection', asked: true, detailed: true, hint: 'Produit, dose, voie et endroit' },
  { key: 'vaccin', label: 'Vaccin', asked: true, detailed: true, hint: 'Quel vaccin' },
  { key: 'suivi', label: "Suivi d'une maladie chronique", asked: false, detailed: false },
  { key: 'education', label: 'Éducation et conseils', asked: false, detailed: false },
  { key: 'fils', label: 'Retrait de fils ou agrafes', asked: true, detailed: false },
  { key: 'bandage', label: 'Bandage ou bas de contention', asked: true, detailed: false },
  { key: 'oreilles', label: "Lavage d'oreilles", asked: true, detailed: false },
  { key: 'prelevement', label: 'Frottis, urine ou autre prélèvement', asked: true, detailed: true, hint: 'Quel prélèvement, et pour quelle analyse' },
  { key: 'ecg', label: 'ECG', asked: true, detailed: false },
  { key: 'spirometrie', label: 'Spirométrie', asked: true, detailed: false },
  { key: 'tension24', label: 'Tension sur 24 heures', asked: true, detailed: false },
  { key: 'medicament', label: 'Autre médicament à donner', asked: true, detailed: true, hint: 'Produit, dose et voie' },
  { key: 'sonde', label: 'Sonde urinaire', asked: true, detailed: false },
  { key: 'autre', label: 'Autre soin', asked: false, detailed: true, hint: 'Décrivez le soin' },
];
const BY_KEY = new Map(ACTS.map((act) => [act.key, act]));
export const actOf = (key) => BY_KEY.get(key) || BY_KEY.get('autre');
export const needsDoctor = (key) => actOf(key).asked;
/** Une procédure écrite du cabinet suffit pour vacciner, pas pour les autres. */
export const BY_PROCEDURE = ['vaccin'];

export const PLACES = [['cabinet', 'Au cabinet'], ['domicile', 'À domicile'], ['telephone', 'Par téléphone']];
export const RHYTHMS = [
  [0, 'Une seule fois'], [1, 'Tous les jours'], [2, 'Tous les 2 jours'], [3, 'Tous les 3 jours'], [7, 'Chaque semaine'],
  [14, 'Toutes les 2 semaines'], [28, 'Toutes les 4 semaines'], [84, 'Toutes les 12 semaines'],
];
export const rhythmOf = (days) => RHYTHMS.find(([value]) => value === (days || 0))?.[1] || `Tous les ${days} jours`;

export const WOUND_FIELDS = [['endroit', 'Endroit'], ['longueur_mm', 'Longueur (mm)'], ['largeur_mm', 'Largeur (mm)'], ['aspect', 'Aspect'], ['pansement', 'Pansement']];

/** À faire aujourd'hui ou en retard d'abord, l'urgent avant le reste. */
export const byUrgency = (a, b) => Number(!!b.urgent) - Number(!!a.urgent) || String(a.prochain_le).localeCompare(String(b.prochain_le));

/** Demandes en cours, rangées pour la journée. */
export function sortOrders(orders, today, until) {
  const active = orders.filter((order) => order.statut === 'active').sort(byUrgency);
  return {
    late: active.filter((order) => order.prochain_le < today),
    today: active.filter((order) => order.prochain_le === today),
    next: active.filter((order) => order.prochain_le > today && order.prochain_le <= until),
  };
}
/** Demande faite de vive voix, que ce médecin doit encore confirmer. */
export const awaitsConfirmation = (order, doctorId) => order.forme === 'orale' && !order.confirme_le && order.statut !== 'arretee' && order.medecin_id === doctorId;
export const awaitsReading = (care, doctorId) => care.a_voir && !care.vu_le && !care.retire_le && care.medecin_id === doctorId;
