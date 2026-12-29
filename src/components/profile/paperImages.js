import { checkFile, LOGOS } from '@/lib/fileCheck';
import { inkBox, keepInk } from './signatureInk';

/** Assez pour rester net une fois imprimé, assez léger pour chaque papier. */
const LOGO_SIDE = 800;
const SIGNATURE_SIDE = 1000;
/** Une photo prise au téléphone est réduite ici, avant l'envoi. */
const MAX_MB = 15;

async function drawn(file, side) {
  await checkFile(file, { types: LOGOS, maxMb: MAX_MB });
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("Cette image n'a pas pu être lue."); });
    const ratio = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toFile = async (canvas, name, type = 'image/png') => {
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, type, 0.92); });
  if (!blob) throw new Error("Cette image n'a pas pu être préparée.");
  return new File([blob], name, { type });
};

/** Une photo reste une photo : en PNG, elle serait trop lourde. */
export async function logoFile(file) {
  const canvas = await drawn(file, LOGO_SIDE);
  return file.type === 'image/jpeg' ? toFile(canvas, 'logo.jpg', 'image/jpeg') : toFile(canvas, 'logo.png');
}

/** L'encre seule, coupée au plus près : elle remplit la place prévue sur le papier. */
export async function signatureFile(canvas) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const picture = context.getImageData(0, 0, width, height);
  picture.data.set(keepInk(picture.data, width, height));
  const box = inkBox(picture.data, width, height);
  if (!box) throw new Error("Aucune signature n'a été trouvée sur cette image.");
  const cut = document.createElement('canvas');
  Object.assign(cut, { width: box.width, height: box.height });
  cut.getContext('2d').putImageData(picture, -box.left, -box.top);
  return toFile(cut, 'signature.png');
}

export const signatureFromPicture = async (file) => signatureFile(await drawn(file, SIGNATURE_SIDE));
