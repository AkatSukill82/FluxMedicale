/** Lecture d'une feuille .xlsx sans dépendance : chaque ligne devient un tableau de textes (A, B, C…). */
import { inflateRawSync } from 'node:zlib';

function unzip(buffer) {
  let end = buffer.length - 22;
  while (buffer.readUInt32LE(end) !== 0x06054b50) end--;
  const files = new Map();
  let p = buffer.readUInt32LE(end + 16);
  for (let n = buffer.readUInt16LE(end + 10); n > 0; n--) {
    const nameLength = buffer.readUInt16LE(p + 28);
    files.set(buffer.toString('utf8', p + 46, p + 46 + nameLength), {
      method: buffer.readUInt16LE(p + 10), size: buffer.readUInt32LE(p + 20), at: buffer.readUInt32LE(p + 42),
    });
    p += 46 + nameLength + buffer.readUInt16LE(p + 30) + buffer.readUInt16LE(p + 32);
  }
  return (name) => {
    const f = files.get(name);
    const start = f.at + 30 + buffer.readUInt16LE(f.at + 26) + buffer.readUInt16LE(f.at + 28);
    const data = buffer.subarray(start, start + f.size);
    return (f.method === 8 ? inflateRawSync(data) : data).toString('utf8');
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? all;
  return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
});

export function readSheet(buffer, sheet = 'xl/worksheets/sheet1.xml') {
  const read = unzip(buffer);
  const strings = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  return [...read(sheet).matchAll(/<row [^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((row) => {
    const cells = [];
    for (const c of (row[1] || '').matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const value = /<v>([\s\S]*?)<\/v>/.exec(c[3] || '')?.[1] ?? '';
      const column = [...c[1]].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
      cells[column] = /t="s"/.test(c[2]) ? strings[Number(value)] : decode(value);
    }
    return cells;
  });
}
