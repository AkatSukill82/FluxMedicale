import { widestImage } from './letterStyle';

const MAX_SIDE = 1400;
/** Une lettre reste légère : elle s'enregistre pendant qu'on l'écrit. */
export const MAX_LETTER_SIZE = 4_000_000;
/** Une image ajoutée laisse de la place au texte. Le médecin peut ensuite l'agrandir. */
const FIRST_HEIGHT = 0.6;
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/**
 * Réduit une photo ou un logo et le garde dans la lettre. L'original n'est envoyé nulle part.
 *
 * @param {File} file
 * @param {{ innerWidth: number, innerHeight: number }} box  place dans la feuille
 * @returns {Promise<{ src: string, width: number, height: number }>}
 */
export async function pictureFrom(file, { innerWidth, innerHeight }) {
  if (!TYPES.includes(file.type)) throw new Error('Choisissez une image JPG, PNG ou WebP.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("Cette image n'a pas pu être lue."); });
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    // Un dessin ou une signature garde son fond transparent, une photo devient plus légère.
    const src = canvas.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.85);
    const width = Math.min(image.naturalWidth, widestImage(canvas.width, canvas.height, { innerWidth, innerHeight: innerHeight * FIRST_HEIGHT }));
    return { src, width, height: Math.round((width * canvas.height) / canvas.width) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
