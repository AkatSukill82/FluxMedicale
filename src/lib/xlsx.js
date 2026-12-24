/**
 * Écriture d'un vrai classeur Excel (.xlsx), sans rien envoyer sur le réseau.
 *
 * Une cellule est `null`, un texte, un nombre, ou `{ value, type, style, formula }` :
 * - `type` : `text`, `date` (« aaaa-mm-jj »), `money` (centimes) ou `integer` ;
 * - `style` : `title`, `header`, `total`, `label` ou `note` ;
 * - `formula` : seule façon d'écrire une formule. Un texte n'en devient jamais une.
 */
import { strToU8, zipSync } from 'fflate';

const MAX_TEXT = 32767;
const MONEY_FORMAT = '#,##0.00\\ "€";[Red]\\-#,##0.00\\ "€"';
const DATE_FORMAT = 'dd/mm/yyyy';
/** Formats de nombre d'Excel : 49 garde un texte tel quel, même « =1+1 » modifié à la main. */
const NUMBER_FORMATS = { text: 49, date: 165, money: 164, integer: 3 };
const TYPES = Object.keys(NUMBER_FORMATS);
const FONTS = {
  normal: '<sz val="11"/><color rgb="FF1F1B3A"/><name val="Calibri"/><family val="2"/>',
  bold: '<b/><sz val="11"/><color rgb="FF1F1B3A"/><name val="Calibri"/><family val="2"/>',
  title: '<b/><sz val="16"/><color rgb="FF1F1B3A"/><name val="Calibri"/><family val="2"/>',
  note: '<sz val="10"/><color rgb="FF5B5870"/><name val="Calibri"/><family val="2"/>',
};
const STYLES = {
  normal: { font: 'normal', fill: 0, border: 0 },
  title: { font: 'title', fill: 0, border: 0 },
  header: { font: 'bold', fill: 2, border: 1 },
  total: { font: 'bold', fill: 0, border: 2 },
  label: { font: 'bold', fill: 0, border: 0 },
  note: { font: 'note', fill: 0, border: 0 },
};
const STYLE_NAMES = Object.keys(STYLES);
const styleIndex = (style, type) => STYLE_NAMES.indexOf(style) * TYPES.length + TYPES.indexOf(type);

/** Texte sûr pour Excel : caractères interdits en XML retirés, longueur limitée. */
export const xmlText = (value) => String(value ?? '')
  .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .slice(0, MAX_TEXT)
  // Une coupe au milieu d'un caractère double laisserait une moitié illisible.
  .replace(/[\uD800-\uDBFF]$/, '')
  // Excel lit « _x0041_ » comme un code de caractère.
  .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Colonne 0 → « A », 26 → « AA ». */
export const columnName = (index) => {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};

/** « aaaa-mm-jj » → numéro de jour d'Excel, ou `null` si la date n'existe pas. */
export const dateSerial = (day) => {
  const [, year, month, date] = /^(\d{4})-(\d{2})-(\d{2})/.exec(day || '') || [];
  const time = Date.UTC(year, month - 1, date);
  if (!year || new Date(time).getUTCMonth() !== month - 1 || time < Date.UTC(1900, 2, 1)) return null;
  return Math.round(time / 86_400_000) + 25_569;
};

/** Noms de feuilles admis par Excel : sans []:*?/\, 31 caractères au plus, tous différents. */
export const sheetNames = (names) => {
  const used = new Set();
  return names.map((name, index) => {
    const clean = String(name ?? '').replace(/[[\]:*?/\\\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '');
    const base = clean.slice(0, 31).trim() || `Feuille ${index + 1}`;
    let result = base;
    for (let n = 2; used.has(result.toLowerCase()); n += 1) result = `${base.slice(0, 31 - ` (${n})`.length)} (${n})`;
    used.add(result.toLowerCase());
    return result;
  });
};

const cellXml = (cell, ref) => {
  if (cell === null || cell === undefined) return '';
  const { value, type = typeof value === 'number' ? 'integer' : 'text', style = 'normal', formula } = typeof cell === 'object' ? cell : { value: cell };
  const attributes = `r="${ref}" s="${styleIndex(style, type)}"`;
  const number = type === 'date' ? dateSerial(value) : type === 'money' ? value / 100 : value;
  if (type !== 'text' && typeof number === 'number' && Number.isFinite(number)) {
    return `<c ${attributes}>${formula ? `<f>${xmlText(formula)}</f>` : ''}<v>${number}</v></c>`;
  }
  if (value === null || value === undefined || value === '') return `<c ${attributes}/>`;
  // L'en-tête d'une colonne de montants s'aligne sur eux.
  return `<c r="${ref}" s="${styleIndex(style, style === 'header' ? type : 'text')}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
};

/** Place qu'occupe une cellule, en caractères : une colonne trop étroite afficherait « #### ». */
const cellWidth = (cell) => {
  if (cell === null || cell === undefined) return 0;
  const { value, type, style } = typeof cell === 'object' ? cell : { value: cell };
  // Titres et phrases débordent sur les cellules vides voisines.
  if (style === 'title' || style === 'note' || value === null || value === undefined) return 0;
  // La flèche du filtre se pose sur l'en-tête.
  if (style === 'header') return String(value).length * 1.1 + 5;
  if (type === 'date') return 13;
  // Les capitales d'un numéro de facture sont plus larges que la moyenne.
  const length = type === 'money' ? (Math.abs(value) / 100).toFixed(2).length * 1.3 + 3 : String(value).length * 1.2;
  return style === 'total' ? length * 1.1 + 2 : length + 2;
};

const sheetXml = ({ rows, frozenRows = 0, filter, portrait = false }, isFirst) => {
  const count = Math.max(1, ...rows.map((row) => row.length));
  const widths = Array.from({ length: count }, (_, i) => Math.min(60, Math.max(9, ...rows.map((row) => Math.ceil(cellWidth(row[i]))))));
  const area = `A1:${columnName(count - 1)}${Math.max(1, rows.length)}`;
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
    `<dimension ref="${area}"/>`,
    `<sheetViews><sheetView workbookViewId="0"${isFirst ? ' tabSelected="1"' : ''}${portrait ? ' showGridLines="0"' : ''}>`,
    frozenRows ? `<pane ySplit="${frozenRows}" topLeftCell="A${frozenRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${frozenRows + 1}" sqref="A${frozenRows + 1}"/>` : '',
    '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>',
    `<cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`,
    '<sheetData>',
    ...rows.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => cellXml(cell, `${columnName(c)}${r + 1}`)).join('')}</row>`),
    '</sheetData>',
    filter ? `<autoFilter ref="${filter}"/>` : '',
    '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>',
    `<pageSetup paperSize="9" orientation="${portrait ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/>`,
    // Un numéro de facture n'est pas un nombre : pas de triangle vert.
    `<ignoredErrors><ignoredError sqref="${area}" numberStoredAsText="1"/></ignoredErrors>`,
    '</worksheet>',
  ].join('');
};

const stylesXml = () => {
  const xf = (style, type) => {
    const { font, fill, border } = STYLES[style];
    // Un petit retrait sépare un texte du montant qui le précède.
    const align = type === 'text' || type === 'date' ? '<alignment horizontal="left" vertical="center" indent="1"/>' : '<alignment horizontal="right" vertical="center"/>';
    return `<xf numFmtId="${NUMBER_FORMATS[type]}" fontId="${Object.keys(FONTS).indexOf(font)}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf>`;
  };
  const line = (side, color) => `<${side} style="thin"><color rgb="${color}"/></${side}>`;
  const cells = STYLE_NAMES.flatMap((style) => TYPES.map((type) => xf(style, type)));
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + `<numFmts count="2"><numFmt numFmtId="164" formatCode="${xmlText(MONEY_FORMAT)}"/><numFmt numFmtId="165" formatCode="${DATE_FORMAT}"/></numFmts>`
    + `<fonts count="${Object.keys(FONTS).length}">${Object.values(FONTS).map((font) => `<font>${font}</font>`).join('')}</fonts>`
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FFEAE6F5"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + `<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/>${line('bottom', 'FFB9B0D6')}<diagonal/></border>`
    + `<border><left/><right/>${line('top', 'FF1F1B3A')}<bottom/><diagonal/></border></borders>`
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${cells.length}">${cells.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
};

/**
 * Tableau avec en-têtes figés, filtre et, sous une ligne vide, le total.
 *
 * @param {object} options
 * @param {string} options.name
 * @param {{ header: string, type?: string, total?: boolean }[]} options.columns
 * @param {any[][]} options.rows  valeurs brutes, dans l'ordre des colonnes
 * @param {string} [options.empty]  phrase affichée quand il n'y a rien
 */
export const tableSheet = ({ name, columns, rows, empty = 'Rien sur cette période.' }) => {
  const last = rows.length + 1;
  const header = columns.map(({ header: value, type = 'text' }) => ({ value, type, style: 'header' }));
  if (!rows.length) return { name, rows: [header, [{ value: empty, style: 'note' }]], frozenRows: 1 };
  const total = columns.map(({ type = 'text', total: isTotal }, i) => (isTotal
    ? { value: rows.reduce((sum, row) => sum + (row[i] || 0), 0), type, style: 'total', formula: `SUM(${columnName(i)}2:${columnName(i)}${last})` }
    : { value: i === 0 ? 'Total' : null, type: 'text', style: 'total' }));
  return {
    name,
    rows: [
      header,
      ...rows.map((row) => row.map((value, i) => ({ value, type: columns[i].type || 'text' }))),
      // Une ligne vide, sinon Excel prend le total pour une donnée et le cache avec le filtre.
      ...(columns.some((c) => c.total) ? [[], total] : []),
    ],
    frozenRows: 1,
    filter: `A1:${columnName(columns.length - 1)}${last}`,
  };
};

/**
 * @param {{ sheets: { name: string, rows: any[][], frozenRows?: number, filter?: string, portrait?: boolean }[], title?: string, createdAt?: Date }} workbook
 *   `portrait` : une page à lire, sans quadrillage, plutôt qu'un tableau
 * @returns {Uint8Array} le contenu du fichier .xlsx
 */
export function writeXlsx({ sheets, title = '', createdAt = new Date() }) {
  const names = sheetNames(sheets.map(({ name }) => name));
  const quoted = names.map((name) => `'${name.replace(/'/g, "''")}'`);
  const absolute = (range) => range.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2');
  const definedNames = sheets.flatMap(({ frozenRows, filter }, i) => [
    filter && `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xmlText(`${quoted[i]}!${absolute(filter)}`)}</definedName>`,
    // L'en-tête est répété sur chaque page imprimée.
    frozenRows && `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${xmlText(`${quoted[i]}!$1:$${frozenRows}`)}</definedName>`,
  ].filter(Boolean));
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006';
  const packages = 'http://schemas.openxmlformats.org/package/2006';
  const content = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="${packages}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${content}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${content}.styles+xml"/>`
      + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${content}.worksheet+xml"/>`).join('')
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    '_rels/.rels': `${head}<Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${office}/relationships/officeDocument" Target="xl/workbook.xml"/>`
      + `<Relationship Id="rId2" Type="${packages}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${head}<cp:coreProperties xmlns:cp="${packages}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
      + `<dc:title>${xmlText(title)}</dc:title><dc:creator>FluxMed</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${createdAt.toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`,
    'xl/workbook.xml': `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${office}/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>`
      + names.map((name, i) => `<sheet name="${xmlText(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
      + `</sheets>${definedNames.length ? `<definedNames>${definedNames.join('')}</definedNames>` : ''}</workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${packages}/relationships">`
      + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${office}/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${sheets.length + 1}" Type="${office}/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': stylesXml(),
    ...Object.fromEntries(sheets.map((sheet, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sheet, i === 0)])),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(xml)])), { mtime: createdAt });
}
