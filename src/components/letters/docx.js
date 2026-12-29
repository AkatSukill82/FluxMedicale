import { LOCALE } from '../../i18n/language.js';
import { DEFAULT_FONT, DEFAULT_SIZE, MARGINS, MM, PAGE, pageBox, SIGNATURE_BOX, widestImage } from './letterStyle.js';
import { doctorName, formatInami, needsPatient, SIGNATURE, valueOf } from './macros.js';

/** Unités de Word : un vingtième de point. */
const pt = (value) => Math.round(value * 20);
const mm = (value) => Math.round((value * 1440) / 25.4);
const px = (value) => mm(value / MM);
const HEADINGS = { 1: { size: 18, after: 9 }, 2: { size: 14, after: 7 }, 3: { size: 12, after: 7 } };
/** Hauteur d'une ligne « simple » dans Word, par rapport à la taille des lettres. */
const WORD_LINE = 1.15;
const INDENT_CM = 1.25;

const hex = (colour) => {
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(colour || '');
  if (rgb) return rgb.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
  const [, value] = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(colour || '') || [];
  return value && (value.length === 3 ? [...value].map((c) => c + c).join('') : value).toUpperCase();
};
const bytesOf = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const fontName = (family) => family?.split(',')[0].replace(/["']/g, '').trim();

/**
 * Lettres remplies, dans un fichier Word : une partie par destinataire, chacune avec ses
 * propres numéros de page.
 *
 * @param {object} json      contenu de l'éditeur
 * @param {Array} contexts   voir valueOf, un par lettre
 * @param {object} docx      la bibliothèque « docx », chargée à la demande
 */
export function letterDocument({ json, contexts, settings, title }, docx) {
  const {
    AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, HeadingLevel, ImageRun, LevelFormat, PageBreak, PageNumber,
    PageOrientation, Paragraph, ShadingType, Table, TableCell, TableLayoutType, TableRow, TabStopType, TextRun, UnderlineType, VerticalAlignTable, WidthType,
  } = docx;
  const margins = MARGINS[settings.margins] || MARGINS.normal;
  const paperWidth = settings.landscape ? PAGE.height : PAGE.width;
  const inner = mm(paperWidth - 2 * margins.side);
  const none = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  const line = { style: BorderStyle.SINGLE, size: 6, color: '77727F' };
  const bordersOf = (border) => ({ top: border, bottom: border, left: border, right: border });
  let lists = 0;

  const styleOf = (marks = []) => {
    const has = (type) => marks.find((mark) => mark.type === type);
    const { color, backgroundColor, fontFamily, fontSize } = has('textStyle')?.attrs || {};
    return {
      bold: !!has('bold') || undefined, italics: !!has('italic') || undefined, strike: !!has('strike') || undefined,
      underline: has('underline') ? { type: UnderlineType.SINGLE } : undefined,
      subScript: !!has('subscript') || undefined, superScript: !!has('superscript') || undefined,
      color: hex(color), font: fontName(fontFamily), size: parseFloat(fontSize) ? Math.round(parseFloat(fontSize) * 2) : undefined,
      shading: hex(backgroundColor) ? { type: ShadingType.CLEAR, color: 'auto', fill: hex(backgroundColor) } : undefined,
    };
  };

  /** Une image déjà chargée, dans une place donnée en pixels. */
  const imageRun = ({ dataUrl, width, height }, box) => {
    const ratio = Math.min(box.width / width, box.height / height);
    return new ImageRun({ type: 'png', data: bytesOf(dataUrl.split(',')[1]), transformation: { width: Math.round(width * ratio), height: Math.round(height * ratio) } });
  };

  /** Texte d'un paragraphe. Rend `null` si toutes ses macros sont vides : la ligne disparaît, comme sur le papier. */
  const runsOf = (node, context, base = {}) => {
    const runs = [];
    let hasMacro = false;
    let hasText = false;
    (node.content || []).forEach((child) => {
      const style = { ...base, ...Object.fromEntries(Object.entries(styleOf(child.marks)).filter(([, value]) => value !== undefined)) };
      if (child.type === 'hardBreak') { runs.push(new TextRun({ ...style, text: '', break: 1 })); return; }
      if (child.type === 'macro' && child.attrs.key === SIGNATURE) {
        hasText = true; // sans image, la ligne vide reste, pour signer à la main
        if (context.doctor?.signature) runs.push(imageRun(context.doctor.signature, SIGNATURE_BOX));
        return;
      }
      let text = child.text || '';
      if (child.type === 'macro') {
        hasMacro = true;
        // Sans destinataire, le nom de la macro montre ce qui viendra à cette place.
        text = context.patient || !needsPatient([child.attrs.key]) ? valueOf(child.attrs.key, context) : `«${child.attrs.label}»`;
      }
      if (text.trim()) hasText = true;
      const parts = text.split('\n').flatMap((part, i) => (part || !i ? [new TextRun({ ...style, text: part, ...(i && { break: 1 }) })] : [new TextRun({ ...style, text: '', break: 1 })]));
      const link = child.marks?.find((mark) => mark.type === 'link')?.attrs.href;
      runs.push(...(link ? [new ExternalHyperlink({ link, children: parts })] : parts));
    });
    return hasMacro && !hasText ? null : runs;
  };

  const paragraph = (node, context, extra = {}, base = {}) => {
    const heading = node.type === 'heading' ? HEADINGS[node.attrs.level] : null;
    const { textAlign, indent, lineHeight, tight } = node.attrs || {};
    const runs = runsOf(node, context, { ...base, ...(heading && { bold: true, size: heading.size * 2 }) });
    if (!runs) return [];
    return [new Paragraph({
      children: runs,
      heading: heading ? HeadingLevel[`HEADING_${node.attrs.level}`] : undefined,
      keepNext: heading ? true : undefined,
      alignment: { center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }[textAlign],
      indent: indent ? { left: mm(indent * INDENT_CM * 10) } : undefined,
      spacing: { before: 0, after: tight ? 0 : pt(heading?.after || 7), line: Math.round(((lineHeight || 1.35) / WORD_LINE) * 240) },
      ...extra,
    })];
  };

  const picture = ({ attrs }) => {
    const [, type, body] = /^data:image\/(png|jpe?g|gif);base64,(.*)$/s.exec(attrs.src || '') || [];
    if (!type) return [];
    const wanted = attrs.width || 200;
    const tall = attrs.height || 200;
    const width = Math.min(wanted, widestImage(wanted, tall, pageBox(settings)));
    return [new Paragraph({
      alignment: { center: AlignmentType.CENTER, right: AlignmentType.RIGHT }[attrs.place],
      spacing: { after: pt(7) },
      children: [new ImageRun({ type: type === 'jpeg' ? 'jpg' : type, data: bytesOf(body), transformation: { width, height: Math.round((width * tall) / wanted) } })],
    })];
  };

  const table = (node, context) => {
    const borders = bordersOf(node.attrs?.borderless ? none : line);
    const first = node.content[0].content.flatMap((cell) => Array.from({ length: cell.attrs.colspan || 1 }, (_, i) => cell.attrs.colwidth?.[i] || 0));
    const known = first.reduce((sum, width) => sum + px(width), 0);
    const free = first.filter((width) => !width).length;
    const widths = first.map((width) => (width ? px(width) : Math.max(px(30), Math.floor((inner - known) / free))));
    return [
      new Table({
        width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
        rows: node.content.map((row) => new TableRow({
          cantSplit: true,
          children: row.content.map((cell) => {
            const fill = hex(cell.attrs.background) || (cell.type === 'tableHeader' ? 'EFEDF4' : undefined);
            const children = blocks(cell.content, context, cell.type === 'tableHeader' ? { bold: true } : {});
            return new TableCell({
              children: children.length ? children : [new Paragraph('')],
              columnSpan: cell.attrs.colspan > 1 ? cell.attrs.colspan : undefined, rowSpan: cell.attrs.rowspan > 1 ? cell.attrs.rowspan : undefined,
              shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined, borders,
              verticalAlign: VerticalAlignTable.TOP, margins: { top: pt(3.5), bottom: pt(1), left: pt(5), right: pt(5) },
            });
          }),
        })),
      }),
      new Paragraph({ children: [], spacing: { before: 0, after: 0, line: 120 } }),
    ];
  };

  function blocks(content = [], context = {}, base = {}, list = null) {
    return content.flatMap((node) => {
      switch (node.type) {
        case 'paragraph': case 'heading': return paragraph(node, context, {}, base);
        case 'bulletList': case 'orderedList': {
          const level = list ? list.level + 1 : 0;
          const here = { level, isOrdered: node.type === 'orderedList', instance: node.type === 'orderedList' ? ++lists : 0 };
          return node.content.flatMap((item) => item.content.flatMap((child, i) => (['bulletList', 'orderedList'].includes(child.type) ? blocks([child], context, base, here)
            : child.type !== 'paragraph' ? blocks([child], context, base)
              : paragraph(child, context, i ? { indent: { left: mm(10.5 * (level + 1)) } } : { numbering: { reference: here.isOrdered ? 'numeros' : 'puces', level: Math.min(level, 4), instance: here.instance } }, base))));
        }
        case 'blockquote': return node.content.flatMap((child) => (child.type === 'paragraph' ? paragraph(child, context, { indent: { left: mm(6) }, border: { left: { style: BorderStyle.SINGLE, size: 16, space: 8, color: 'B9B4C7' } } }, base) : blocks([child], context, base)));
        case 'horizontalRule': return [new Paragraph({ children: [], spacing: { after: pt(8), line: 120 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: '555555' } } })];
        case 'pageBreak': return [new Paragraph({ children: [new PageBreak()] })];
        case 'image': return picture(node);
        case 'table': return table(node, context);
        default: return [];
      }
    });
  }

  const head = (doctor) => {
    if (settings.header === false || !doctor) return [];
    const row = (text, bold) => new Paragraph({ children: [new TextRun({ text, bold, size: bold ? 26 : 19 })], spacing: { after: 0 } });
    const inami = formatInami(doctor.numero_inami);
    const left = [
      ...(doctor.logo ? [new Paragraph({ children: [imageRun(doctor.logo, { width: 170, height: 76 })], spacing: { after: pt(4) } })] : []),
      row(doctorName(doctor), true),
      ...[valueOf('medecin.specialite', { doctor }), inami && `INAMI ${inami}`].filter(Boolean)
        .map((text) => row(text)),
    ];
    const right = [...(doctor.adresse_cabinet?.trim().replace(/,\s*(?=\d{4}\b)/, '\n').split('\n') || []), doctor.telephone_cabinet && `Tél. ${doctor.telephone_cabinet}`, doctor.email, doctor.site_web].filter(Boolean);
    const cell = (children, align) => new TableCell({ borders: { ...bordersOf(none), bottom: line }, margins: { bottom: pt(8) }, children: children.length ? children : [new Paragraph('')], verticalAlign: align });
    return [
      new Table({
        width: { size: inner, type: WidthType.DXA }, columnWidths: [Math.round(inner * 0.55), inner - Math.round(inner * 0.55)], layout: TableLayoutType.FIXED,
        rows: [new TableRow({ children: [cell(left), cell(right.map((text) => new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 0 }, children: [new TextRun({ text, size: 18 })] })))] })],
      }),
      new Paragraph({ children: [], spacing: { after: pt(10) } }),
    ];
  };

  const foot = new Footer({
    children: [new Paragraph({
      tabStops: [{ type: TabStopType.RIGHT, position: inner }],
      children: [new TextRun({ size: 17, color: '555555', children: [(settings.footer || '').trim(), '\t', 'Page ', PageNumber.CURRENT, ' sur ', PageNumber.TOTAL_PAGES_IN_SECTION] })],
    })],
  });
  const levels = (format, texts) => texts.map((text, level) => ({ level, format: format(level), text, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: mm(10.5 * (level + 1)), hanging: mm(6) } } } }));

  return new Document({
    title, creator: 'FluxMed',
    styles: { default: { document: { run: { font: DEFAULT_FONT, size: DEFAULT_SIZE * 2, color: '000000', language: { value: LOCALE } } }, ...Object.fromEntries([1, 2, 3].map((n) => [`heading${n}`, { run: { font: DEFAULT_FONT, color: '000000' } }])) } },
    numbering: { config: [
      { reference: 'puces', levels: levels(() => LevelFormat.BULLET, ['•', '◦', '•', '◦', '•']) },
      { reference: 'numeros', levels: levels((level) => (level % 2 ? LevelFormat.LOWER_LETTER : LevelFormat.DECIMAL), ['%1.', '%2.', '%3.', '%4.', '%5.']) },
    ] },
    sections: contexts.map((context) => ({
      properties: { page: {
        size: { width: mm(PAGE.width), height: mm(PAGE.height), orientation: settings.landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
        margin: { top: mm(margins.top), bottom: mm(margins.bottom), left: mm(margins.side), right: mm(margins.side), footer: mm(margins.bottom * 0.4) },
        pageNumbers: { start: 1 },
      } },
      footers: { default: foot },
      children: [...head(context.doctor), ...blocks(json.content, context)],
    })),
  });
}

/** Enregistre les lettres dans un fichier Word, sur l'ordinateur. */
export async function downloadDocx(letter) {
  const docx = await import('docx');
  const blob = await docx.Packer.toBlob(letterDocument(letter, docx));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${letter.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Lettre'}.docx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
