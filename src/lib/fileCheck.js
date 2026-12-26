/**
 * Contrôle d'un fichier avant de le déposer : son type, sa taille, et ce qu'il contient vraiment.
 *
 * Le nom ne prouve rien : une page web renommée « radio.pdf » s'ouvrirait chez le collègue qui la reçoit.
 * Les premiers octets doivent donc correspondre. `privateFiles.js` refait ce contrôle pour tout dépôt ;
 * un écran l'appelle avant, pour répondre dès que le fichier est choisi.
 */
export const PICTURES = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'tif', 'tiff', 'bmp'];
export const PAPERS = ['pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp'];
export const LETTERS = [...PAPERS, 'doc', 'docx'];
export const LOGOS = ['png', 'jpg', 'jpeg'];

const OFFICE = ['doc', 'docx', 'xls', 'xlsx', 'odt', 'rtf', 'zip'];
const TEXTS = ['txt', 'csv', 'xml', 'json'];
const SOUNDS = ['webm', 'mp4', 'm4a', 'ogg', 'mp3', 'wav'];

const HEAD = 1024;
const at = (text, place = 0) => (head) => head.startsWith(text, place);
const PICTURE_STARTS = [at('\xFF\xD8\xFF'), at('\x89PNG'), at('GIF8'), (head) => at('RIFF')(head) && at('WEBP', 8)(head), at('ftyp', 4), at('II*\0'), at('MM\0*'), at('BM')];

/** Une photo renommée « .png » reste une photo : le contenu est comparé à la famille, pas à la terminaison. */
const FAMILIES = [
  [['pdf'], [(head) => head.includes('%PDF-')]],
  [PICTURES, PICTURE_STARTS],
  [OFFICE, [at('PK\x03\x04'), at('\xD0\xCF\x11\xE0'), at('{\\rtf')]],
  [SOUNDS, [at('\x1A\x45\xDF\xA3'), at('ftyp', 4), at('OggS'), at('RIFF'), at('ID3'), at('\xFF')]],
  [TEXTS, [(head) => !head.includes('\0'), at('\xFF\xFE'), at('\xFE\xFF')]],
  [['dcm'], [at('DICM', 128)]],
];
const EVERY = FAMILIES.flatMap(([ends]) => ends);

const endOf = (name) => /\.([a-z0-9]+)$/i.exec(name || '')?.[1].toLowerCase();

/** Ce qui empêche de prendre ce fichier, en une phrase ; null si tout va bien. */
export async function fileRefusal(file, { types = EVERY, maxMb = 10 } = {}) {
  const end = endOf(file?.name);
  if (!types.includes(end) || /html|svg|script/i.test(file.type)) {
    if (types === LOGOS) return 'Choisissez une image PNG ou JPG.';
    if (types === PICTURES) return 'Choisissez une image.';
    if (types === PAPERS) return 'Choisissez un PDF ou une image.';
    if (types === LETTERS) return 'Choisissez un PDF, une image ou un document Word.';
    return "Ce type de fichier n'est pas accepté.";
  }
  if (!file.size) return 'Ce fichier est vide.';
  if (file.size > maxMb * 1024 * 1024) return `Le fichier dépasse ${maxMb} Mo.`;
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, HEAD).arrayBuffer()));
  const [, starts] = FAMILIES.find(([ends]) => ends.includes(end));
  return starts.some((matches) => matches(head)) ? null : "Ce fichier est abîmé, ou son contenu n'est pas ce que son nom annonce.";
}

export async function checkFile(file, rules) {
  const refusal = await fileRefusal(file, rules);
  if (refusal) throw new Error(refusal);
}

/** Pour l'attribut `accept` d'un champ : « .pdf,.jpg ». */
export const acceptOf = (types) => types.map((end) => `.${end}`).join();
