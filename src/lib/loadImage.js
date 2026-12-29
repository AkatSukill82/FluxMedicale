/**
 * Charge une image ; null si elle est inaccessible (le papier reste imprimable).
 * Par une balise image et non par `fetch`, que la page réserve à Base44 : voir scripts/csp.mjs.
 */
export async function loadImage(url) {
  if (!url) return null;
  try {
    const image = new Image();
    // Demande au serveur de fichiers le droit de relire l'image, comme le faisait `fetch`.
    image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) return null;
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    canvas.getContext('2d').drawImage(image, 0, 0);
    return { dataUrl: canvas.toDataURL('image/png'), width, height };
  } catch {
    return null;
  }
}
