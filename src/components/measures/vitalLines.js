import { showNumber } from './measures.js';

const VITALS = [
  ['Tension', (v) => (v.systolic_bp || v.diastolic_bp) && `${v.systolic_bp ?? '?'}/${v.diastolic_bp ?? '?'} mmHg`],
  ['Pouls', (v) => v.heart_rate && `${v.heart_rate} bpm`],
  ['Température', (v) => v.temperature && `${showNumber(v.temperature)} °C`],
  ['Saturation', (v) => v.oxygen_saturation && `${v.oxygen_saturation} %`],
  ['Fréquence respiratoire', (v) => v.respiratory_rate && `${v.respiratory_rate} /min`],
  ['Poids', (v) => v.weight && `${showNumber(v.weight)} kg`],
  ['Taille', (v) => v.height && `${showNumber(v.height)} cm`],
  ['IMC', (v) => v.bmi && `${showNumber(v.bmi)} kg/m²`],
  ['Glycémie', (v) => v.glycemia && `${showNumber(v.glycemia)} mg/dL`],
  ['Douleur', (v) => v.pain_score != null && `${v.pain_score} sur 10`],
];

/** Une fiche de mesures, ligne par ligne : [nom, valeur], avec les mesures créées par le médecin. */
export const vitalLines = (vital) => [
  ...VITALS.map(([label, read]) => [label, read(vital)]).filter(([, value]) => value),
  ...(vital.own_values || []).map((own) => [own.name, own.text || `${showNumber(own.value)} ${own.unit || ''}`.trim()]),
  ...(vital.notes ? [['Autres', vital.notes]] : []),
];
