import { strFromU8, unzipSync } from 'fflate';

const BUILT_IN = { 0: 'General', 3: '#,##0', 49: '@' };
const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/_x005F_/g, '_');
const attribute = (tag, name) => decode(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1] ?? '');

/** Chaque balise ouverte est fermée, dans l'ordre, et aucun signe interdit ne traîne. */
function checkXml(xml, path) {
  const open = [];
  const text = xml.replace(/^<\?xml[^>]*\?>/, '').replace(/<(\/?)([\w:.]+)((?:\s+[\w:.]+="[^"<]*")*)\s*(\/?)>/g, (_, close, name, __, alone) => {
    if (close) { if (open.pop() !== name) throw new Error(`${path} : </${name}> inattendu`); } else if (!alone) open.push(name);
    return '';
  });
  if (open.length || /[<>]|&(?!(amp|lt|gt|quot);)/.test(text)) throw new Error(`${path} : XML mal formé`);
}

/**
 * Relit un classeur : valeurs, formules, formats.
 *
 * @param {Uint8Array} bytes
 * @returns {{ name: string, values: any[][], formulas: Record<string, string>, formats: Record<string, string>, filter: string, frozenRows: number, widths: number[] }[]}
 *   Les dates sont rendues en « aaaa-mm-jj », les montants en euros.
 */
export function readXlsx(bytes) {
  const files = Object.fromEntries(Object.entries(unzipSync(new Uint8Array(bytes))).map(([path, content]) => [path, strFromU8(content)]));
  Object.entries(files).forEach(([path, xml]) => checkXml(xml, path));
  const styles = files['xl/styles.xml'];
  const custom = Object.fromEntries([...styles.matchAll(/<numFmt [^>]*>/g)].map(([tag]) => [attribute(tag, 'numFmtId'), attribute(tag, 'formatCode')]));
  const formats = [.../<cellXfs[^>]*>(.*)<\/cellXfs>/s.exec(styles)[1].matchAll(/<xf [^>]*>/g)].map(([tag]) => custom[attribute(tag, 'numFmtId')] || BUILT_IN[attribute(tag, 'numFmtId')]);
  const targets = Object.fromEntries([...files['xl/_rels/workbook.xml.rels'].matchAll(/<Relationship [^>]*>/g)].map(([tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')]));

  return [...files['xl/workbook.xml'].matchAll(/<sheet [^>]*>/g)].map(([tag]) => {
    const xml = files[`xl/${targets[attribute(tag, 'r:id')]}`];
    const sheet = {
      name: attribute(tag, 'name'), values: [], formulas: {}, formats: {},
      filter: /<autoFilter ref="([^"]+)"/.exec(xml)?.[1] || '', frozenRows: Number(/<pane ySplit="(\d+)"/.exec(xml)?.[1] || 0),
      widths: [...xml.matchAll(/<col [^>]*>/g)].map(([col]) => Number(attribute(col, 'width'))),
    };
    for (const [, body] of xml.matchAll(/<row [^>]*>(.*?)<\/row>/gs)) {
      const row = [];
      for (const [, head, content = ''] of body.matchAll(/<c ([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
        const ref = attribute(head, 'r');
        const column = [...ref.replace(/\d+/, '')].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
        const format = formats[Number(attribute(head, 's'))];
        const text = /<t[^>]*>(.*)<\/t>/s.exec(content)?.[1];
        const number = /<v>(.*)<\/v>/.exec(content)?.[1];
        const formula = /<f>(.*)<\/f>/.exec(content)?.[1];
        if (formula) sheet.formulas[ref] = decode(formula);
        sheet.formats[ref] = format;
        while (row.length < column) row.push(null);
        row.push(text !== undefined ? decode(text)
          : number === undefined ? null
            : format === 'dd/mm/yyyy' ? new Date((Number(number) - 25569) * 86_400_000).toISOString().slice(0, 10) : Number(number));
      }
      sheet.values.push(row);
    }
    return sheet;
  });
}
