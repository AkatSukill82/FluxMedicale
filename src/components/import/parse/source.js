import { bytesOf } from './text.js';
import { ImportError } from './xml.js';

/**
 * Fichiers à lire : ceux choisis par le médecin, et ceux contenus dans une archive ZIP
 * (le format PMF fait un fichier par patient, souvent livrés ensemble).
 *
 * Une source : { name, size, open() } où `open` redonne les octets depuis le début.
 */
export const ZIP_LIMITS = {
  entries: 20_000,
  directory: 32 * 1024 * 1024,
  total: 2 * 1024 * 1024 * 1024, // une fois décompressé
  ratio: 200, // l'XML se réduit de 10 à 50 fois ; au-delà, l'archive est suspecte
};

const refuse = (message) => new ImportError(message, 'zip');
const isZip = (bytes) => bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03, 0x05].includes(bytes[2]);
const read = async (blob, from, to) => new DataView(await blob.slice(from, to).arrayBuffer());

/** Contenu d'une archive, d'après sa table finale. Rien n'est encore décompressé. */
async function zipDirectory(file, limits) {
  const tail = await read(file, Math.max(0, file.size - 65_557), file.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw refuse("L'archive ZIP est incomplète.");
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  if (count === 0xffff || offset === 0xffffffff) throw refuse("Cette archive ZIP est trop grande pour être lue ici. Décompressez-la, puis choisissez les fichiers qu'elle contient.");
  if (count > limits.entries || size > limits.directory) throw refuse(`Cette archive contient trop de fichiers (${limits.entries} au maximum).`);

  const table = await read(file, offset, offset + size);
  const entries = [];
  for (let at = 0, i = 0; i < count; i += 1) {
    if (at + 46 > table.byteLength || table.getUint32(at, true) !== 0x02014b50) throw refuse("L'archive ZIP est abîmée.");
    const nameLength = table.getUint16(at + 28, true);
    const flags = table.getUint16(at + 8, true);
    const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'windows-1252')
      .decode(new Uint8Array(table.buffer, table.byteOffset + at + 46, nameLength));
    entries.push({
      name,
      encrypted: Boolean(flags & 1),
      method: table.getUint16(at + 10, true),
      packed: table.getUint32(at + 20, true),
      size: table.getUint32(at + 24, true),
      offset: table.getUint32(at + 42, true),
    });
    at += 46 + nameLength + table.getUint16(at + 30, true) + table.getUint16(at + 32, true);
  }
  return { entries: entries.filter((entry) => !entry.name.endsWith('/')), end: offset };
}

/** Une petite archive piégée peut se déplier en milliards d'octets : tout est vérifié avant et pendant. */
function checkEntries({ entries, end }, limits) {
  if (entries.some((entry) => entry.encrypted)) throw refuse("Cette archive est protégée par un mot de passe. Décompressez-la, puis choisissez les fichiers qu'elle contient.");
  if (entries.some((entry) => ![0, 8].includes(entry.method))) throw refuse("Cette archive utilise une compression inconnue ici. Décompressez-la, puis choisissez les fichiers qu'elle contient.");
  const total = entries.reduce((sum, entry) => sum + entry.size, 0);
  const packed = entries.reduce((sum, entry) => sum + entry.packed, 0);
  if (total > limits.total || total > Math.max(packed, 4096) * limits.ratio) throw refuse("Cette archive est refusée par sécurité : son contenu est anormalement grand une fois décompressé.");
  const ordered = [...entries].sort((a, b) => a.offset - b.offset);
  ordered.forEach((entry, i) => {
    if (entry.offset + 30 + entry.packed > (ordered[i + 1]?.offset ?? end)) throw refuse("Cette archive est refusée par sécurité : ses fichiers se chevauchent.");
  });
}

async function* unzipped(file, entry) {
  const header = await read(file, entry.offset, entry.offset + 30);
  if (header.byteLength < 30 || header.getUint32(0, true) !== 0x04034b50) throw refuse("L'archive ZIP est abîmée.");
  const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const packed = file.slice(start, start + entry.packed).stream();
  const stream = entry.method === 0 ? packed : packed.pipeThrough(new DecompressionStream('deflate-raw'));
  let length = 0;
  for await (const chunk of bytesOf(stream)) {
    length += chunk.length;
    if (length > entry.size) throw refuse("Cette archive est refusée par sécurité : un fichier est plus grand qu'annoncé.");
    yield chunk;
  }
  if (length !== entry.size) throw refuse("L'archive ZIP est abîmée.");
}

/** @returns les sources contenues dans les fichiers choisis */
export async function openSources(files, limits = {}) {
  const sources = [];
  for (const file of files) {
    if (!file.size) throw new ImportError('Ce fichier est vide.', 'empty');
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (!isZip(head)) {
      sources.push({ name: file.name, size: file.size, open: () => bytesOf(file.stream()) });
      continue;
    }
    if (typeof DecompressionStream === 'undefined') throw refuse("Ce navigateur ne lit pas les archives ZIP. Décompressez-la, puis choisissez les fichiers qu'elle contient.");
    const max = { ...ZIP_LIMITS, ...limits };
    const directory = await zipDirectory(file, max);
    checkEntries(directory, max);
    for (const entry of directory.entries) {
      sources.push({ name: entry.name, size: entry.size, open: () => unzipped(file, entry) });
    }
  }
  return sources;
}
