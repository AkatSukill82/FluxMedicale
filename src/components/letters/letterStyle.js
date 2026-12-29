/**
 * Une seule feuille de style pour l'écran, l'aperçu et le papier. Tout y est écrit, même
 * ce qui paraît évident : la lettre doit avoir les mêmes lignes et les mêmes pages partout.
 * Seules des marges en bas : aucun écart ne disparaît en haut d'une page.
 */
export const MM = 96 / 25.4;
export const PAGE = { width: 210, height: 297 };
export const MARGINS = {
  normal: { label: 'Normales', top: 20, side: 25, bottom: 22 },
  narrow: { label: 'Étroites', top: 14, side: 14, bottom: 16 },
  wide: { label: 'Larges', top: 25, side: 35, bottom: 25 },
};
/** Espace entre deux feuilles à l'écran, en pixels. */
export const SHEET_GAP = 24;

/** Dimensions d'une page pour ces réglages, en pixels. */
export function pageBox({ margins = 'normal', landscape = false } = {}) {
  const m = MARGINS[margins] || MARGINS.normal;
  const [width, height] = landscape ? [PAGE.height, PAGE.width] : [PAGE.width, PAGE.height];
  return {
    width: width * MM, height: height * MM,
    top: m.top * MM, side: m.side * MM, bottom: m.bottom * MM,
    innerWidth: (width - 2 * m.side) * MM, innerHeight: (height - m.top - m.bottom) * MM,
    landscape,
  };
}

/** Place d'une signature sur la feuille, en pixels : environ 6 cm sur 1,8. */
export const SIGNATURE_BOX = { width: 227, height: 68 };

/** Largeur la plus grande d'une image de ces proportions : une feuille coupe ce qui la dépasse. */
export const widestImage = (width, height, { innerWidth, innerHeight }) => Math.floor(Math.min(innerWidth, ((innerHeight - 1) * width) / height));

/** Polices présentes sur Windows, Mac et iPad, avec leur remplaçante. */
export const FONTS = [
  ['Arial', 'Arial, Helvetica, sans-serif'],
  ['Calibri', 'Calibri, Carlito, Arial, sans-serif'],
  ['Cambria', 'Cambria, Georgia, serif'],
  ['Courier New', '"Courier New", Courier, monospace'],
  ['Georgia', 'Georgia, serif'],
  ['Tahoma', 'Tahoma, Verdana, sans-serif'],
  ['Times New Roman', '"Times New Roman", Times, serif'],
  ['Trebuchet MS', '"Trebuchet MS", Tahoma, sans-serif'],
  ['Verdana', 'Verdana, Tahoma, sans-serif'],
];
export const DEFAULT_FONT = 'Arial';
export const DEFAULT_SIZE = 11;
export const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48];

export const LETTER_CSS = `
.lettre, .lettre * { box-sizing: border-box; }
.lettre { margin: 0; color: #000; font: normal 400 11pt/1.35 Arial, Helvetica, sans-serif; letter-spacing: normal; text-align: left; white-space: pre-wrap; overflow-wrap: break-word; tab-size: 1.25cm; -webkit-text-size-adjust: none; text-size-adjust: none; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.lettre p, .lettre h1, .lettre h2, .lettre h3, .lettre ul, .lettre ol, .lettre blockquote { margin: 0 0 7pt; padding: 0; border: 0; font-family: inherit; color: inherit; letter-spacing: normal; text-wrap: wrap; }
.lettre p { font-size: inherit; font-weight: inherit; line-height: inherit; }
.lettre h1 { font-size: 18pt; font-weight: 700; line-height: 1.25; margin-bottom: 9pt; }
.lettre h2 { font-size: 14pt; font-weight: 700; line-height: 1.3; }
.lettre h3 { font-size: 12pt; font-weight: 700; line-height: 1.35; }
.lettre ul, .lettre ol { padding-left: 1.05cm; list-style-position: outside; }
.lettre ul { list-style-type: disc; }
.lettre ul ul { list-style-type: circle; }
.lettre ol { list-style-type: decimal; }
.lettre ol ol { list-style-type: lower-alpha; }
.lettre li { margin: 0; padding: 0 0 0 0.1cm; }
.lettre li > p { margin-bottom: 3pt; }
.lettre li > ul, .lettre li > ol { margin-bottom: 0; }
.lettre blockquote { padding-left: 0.6cm; border-left: 2pt solid #b9b4c7; }
.lettre strong, .lettre b { font-weight: 700; }
.lettre em, .lettre i { font-style: italic; }
.lettre u { text-decoration: underline; }
.lettre s { text-decoration: line-through; }
.lettre sub, .lettre sup { font-size: 0.7em; line-height: 0; position: relative; vertical-align: baseline; }
.lettre sup { top: -0.45em; }
.lettre sub { bottom: -0.2em; }
.lettre a { color: #1a4d99; text-decoration: underline; }
.lettre hr { display: block; height: 0.75pt; margin: 0 0 8pt; padding: 0; border: 0; background: #555; }
.lettre img { display: block; max-width: 100%; height: auto; margin: 0 0 7pt; padding: 0; border: 0; }
.lettre img.centre { margin-left: auto; margin-right: auto; }
.lettre img.droite { margin-left: auto; }
.lettre table { width: 100%; max-width: 100%; margin: 0 0 9pt; border: 0; border-collapse: collapse; border-spacing: 0; table-layout: fixed; font-size: inherit; font-variant-numeric: normal; }
.lettre td, .lettre th { position: relative; height: auto; padding: 3.5pt 5pt; border: 0.75pt solid #77727f; background: transparent; color: inherit; font-size: inherit; font-weight: inherit; line-height: inherit; text-align: left; vertical-align: top; }
.lettre th { background: #efedf4; font-weight: 700; }
.lettre td > :last-child, .lettre th > :last-child { margin-bottom: 0; }
.lettre .sans-bordure td, .lettre .sans-bordure th { border-color: transparent; }
.lettre .saut-page { height: 0; margin: 0; padding: 0; border: 0; }
.lettre [data-macro] { white-space: pre-line; }
.entete { display: flex; align-items: flex-start; gap: 5mm; margin: 0; padding: 0 0 4mm; border-bottom: 0.75pt solid #55505f; color: #000; font: normal 400 9pt/1.4 Arial, Helvetica, sans-serif; }
.entete img { display: block; max-width: 45mm; max-height: 20mm; margin: 0; }
.entete .nom { font-size: 13pt; font-weight: 700; line-height: 1.3; }
.entete .coordonnees { margin-left: auto; text-align: right; white-space: pre-line; }
.pied { position: absolute; display: flex; justify-content: space-between; gap: 8mm; color: #3d3947; font: normal 400 8.5pt/1.3 Arial, Helvetica, sans-serif; }
`;

/** Seulement pendant l'écriture : repères, champs en couleur, poignées. Rien de tout cela ne s'imprime. */
export const EDITOR_CSS = `
.feuille-texte .ProseMirror { min-height: 12rem; outline: none; caret-color: #000; }
.feuille-texte [data-macro] { border-radius: 4px; background: #ffe4e7; box-shadow: 0 0 0 2px #ffe4e7; box-decoration-break: clone; -webkit-box-decoration-break: clone; cursor: default; }
.feuille-texte [data-macro][data-etat='valeur'] { background: #f1eefa; box-shadow: 0 0 0 1px #f1eefa; }
.feuille-texte [data-macro][data-etat='manque'] { background: #ffe3a3; box-shadow: 0 0 0 2px #ffe3a3; }
.feuille-texte [data-macro].ProseMirror-selectednode { outline: 2px solid #8b6bc7; outline-offset: 1px; }
.feuille-texte .saut-ecran { display: block; margin: 0; padding: 0; border: 0; line-height: 0; pointer-events: none; user-select: none; }
.feuille-texte tr.saut-ecran { display: table-row; }
.feuille-texte tr.saut-ecran td { padding: 0; border: 0; background: transparent; }
.feuille-texte .tableWrapper { margin: 0; overflow: visible; }
.feuille-texte .column-resize-handle { position: absolute; top: 0; right: -2px; bottom: 0; width: 4px; background: #8b6bc7; pointer-events: none; }
.feuille-texte .resize-cursor { cursor: col-resize; }
.feuille-texte .selectedCell::after { content: ''; position: absolute; inset: 0; background: rgba(139, 107, 199, 0.18); pointer-events: none; }
.feuille-texte .sans-bordure td, .feuille-texte .sans-bordure th { outline: 1px dashed #c9c4d4; outline-offset: -0.5px; }
.feuille-texte .saut-page { position: relative; }
.feuille-texte .saut-page::after { content: 'Saut de page'; position: absolute; right: 0; top: -4px; padding: 0 6px; border-radius: 4px; background: #f1eefa; color: #5b5470; font: 400 10px/16px system-ui, sans-serif; }
.feuille-texte .saut-page.ProseMirror-selectednode::after { outline: 2px solid #8b6bc7; }
.feuille-texte .image-lettre { position: relative; width: fit-content; max-width: 100%; margin: 0 0 7pt; }
.feuille-texte .image-lettre img { margin: 0; }
.feuille-texte .image-lettre[data-place='center'] { margin-left: auto; margin-right: auto; }
.feuille-texte .image-lettre[data-place='right'] { margin-left: auto; }
.feuille-texte .image-lettre.ProseMirror-selectednode { outline: 2px solid #8b6bc7; }
.feuille-texte .poignee { position: absolute; right: -9px; bottom: -9px; display: none; width: 18px; height: 18px; border: 2px solid #fff; border-radius: 50%; background: #8b6bc7; cursor: nwse-resize; touch-action: none; }
.feuille-texte .image-lettre.ProseMirror-selectednode .poignee { display: block; }
.feuille-texte [data-place='right'] .poignee { right: auto; left: -9px; cursor: nesw-resize; }
.feuille-texte .trouve { background: #ffe89a; }
.feuille-texte .trouve-ici { background: #ffb648; }
.feuille-texte .ProseMirror-gapcursor::after { border-top: 1px solid #000; }
.feuille-texte.souple { white-space: pre-wrap; }
.feuille-texte.souple .tableWrapper { overflow-x: auto; }
.feuille-texte.souple [style*='margin-left']:not([style*='margin-left: 1.25cm']):not([style*='margin-left: 2.5cm']) { margin-left: 35% !important; }
`;
