import { COLON } from '../../i18n/language.js';
import { tr } from '../../i18n/translate.js';
import { modelOf } from './models.js';

/**
 * Dessin annoté : { id, modele, elements, legende }. `elements` garde l'ordre des gestes, pour défaire le dernier :
 * un trait { couleur, points: 'x,y x,y…' } ou un repère numéroté { x, y, texte }.
 */

export const COLORS = { rouge: ['Crayon rouge', '#CD3549'], bleu: ['Crayon bleu', '#1F5FBF'], noir: ['Crayon noir', '#211D30'] };
/** Au-delà, la fiche deviendrait trop lourde à ouvrir. */
export const MAX_ELEMENTS = 400;
const MAX_POINTS = 1500;
/** Un doigt immobile envoie des dizaines de points au même endroit. */
const MIN_STEP = 1.2;

export const isMark = (element) => typeof element.x === 'number';
/** Repères avec leur numéro, dans l'ordre où ils ont été posés. */
export const marksOf = (drawing) => (drawing.elements || []).filter(isMark).map((mark, index) => ({ ...mark, number: index + 1 }));
export const strokesOf = (drawing) => (drawing.elements || []).filter((element) => !isMark(element));
export const newDrawing = (modele) => ({ id: crypto.randomUUID(), modele, elements: [] });

/** Ajoute un point au trait en cours, sauf s'il touche le précédent. */
export function extend(points, [x, y]) {
  const last = points.at(-1);
  if (points.length >= MAX_POINTS || (last && Math.hypot(x - last[0], y - last[1]) < MIN_STEP)) return points;
  return [...points, [Math.round(x * 10) / 10, Math.round(y * 10) / 10]];
}
export const writePoints = (points) => points.map((point) => point.join(',')).join(' ');
/** Points d'un trait enregistré. Un point seul devient un petit trait : il se voit. */
export function readPoints(written) {
  const points = String(written || '').split(' ').map((pair) => pair.split(',').map(Number)).filter((pair) => pair.length === 2 && pair.every(Number.isFinite));
  return points.length === 1 ? [points[0], [points[0][0] + 0.1, points[0][1]]] : points;
}

/** « Dessin : Corps. 1. Plaque de 2 cm ; 2. Cicatrice » : ce que garde un document sans image. */
export function legendOf(drawing) {
  const marks = marksOf(drawing).filter(({ texte }) => texte?.trim()).map(({ number, texte }) => `${number}. ${texte.trim().replace(/\s+/g, ' ')}`);
  return `${tr('Dessin')}${COLON}${tr(modelOf(drawing.modele).label)}${marks.length ? `. ${marks.join(' ; ')}` : ''}`;
}

/** Les dessins à enregistrer, avec leur légende. Un schéma choisi mais laissé vide n'en est pas un. */
export const drawingsToKeep = (drawings) => drawings.filter(({ elements }) => elements.length > 0).map((drawing) => ({ ...drawing, legende: legendOf(drawing) }));

/** Le texte de l'examen sans les légendes ajoutées à l'enregistrement. */
export const withoutLegends = (text = '', drawings = []) => (drawings || []).reduceRight((rest, { legende }) => {
  const at = legende ? rest.lastIndexOf(legende) : -1;
  return at < 0 ? rest : `${rest.slice(0, at)}${rest.slice(at + legende.length)}`.trim();
}, text || '');
