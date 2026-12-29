/**
 * Une signature devient de l'encre sur un fond transparent : elle se pose sur n'importe quel papier.
 * Tout se fait sur l'appareil du médecin.
 */

/** Côté d'un carré où la clarté du papier est mesurée : une photo n'est jamais éclairée partout pareil. */
const CELL = 24;
/** Sous cette part de la clarté du papier, c'est de l'encre ; entre les deux, le bord d'un trait. */
const [EDGE, FULL] = [0.84, 0.55];
const VISIBLE = 60;

const lightAt = (pixels, i) => 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
const hasHoles = (pixels) => {
  let clear = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 128) clear += 1;
  return clear > pixels.length / 4 / 10;
};

/** Clarté du papier autour de chaque carré : son point le plus clair, ou celui d'un voisin quand l'encre le remplit. */
function paperLight(pixels, width, height) {
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const own = new Float32Array(cols * rows);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cell = Math.floor(y / CELL) * cols + Math.floor(x / CELL);
      own[cell] = Math.max(own[cell], lightAt(pixels, (y * width + x) * 4));
    }
  }
  const around = own.map((_, cell) => {
    let [sum, count] = [0, 0];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const [x, y] = [(cell % cols) + dx, Math.floor(cell / cols) + dy];
        if (x >= 0 && x < cols && y >= 0 && y < rows) { sum += own[y * cols + x]; count += 1; }
      }
    }
    return sum / count;
  });
  return (x, y) => around[Math.floor(y / CELL) * cols + Math.floor(x / CELL)];
}

/** Enlève le papier d'une photo ou d'un scan ; l'encre garde sa couleur. Une image déjà détourée reste telle quelle. */
export function keepInk(pixels, width, height) {
  if (hasHoles(pixels)) return pixels;
  const paper = paperLight(pixels, width, height);
  const ink = new Uint8ClampedArray(pixels);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const share = lightAt(pixels, i) / (paper(x, y) || 1);
      ink[i + 3] = Math.round(255 * Math.min(1, Math.max(0, (EDGE - share) / (EDGE - FULL))));
    }
  }
  return ink;
}

/** Le plus petit cadre autour de l'encre ; null si la feuille est vide. */
export function inkBox(pixels, width, height) {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (pixels[(y * width + x) * 4 + 3] < VISIBLE) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}
