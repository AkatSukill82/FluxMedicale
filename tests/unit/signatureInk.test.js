import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inkBox, keepInk } from '../../src/components/profile/signatureInk.js';

const [WIDTH, HEIGHT] = [200, 100];
/** Une photo : un papier plus sombre à droite, et un trait bleu de (60, 40) à (139, 45). */
const photo = (paper) => {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const isInk = x >= 60 && x < 140 && y >= 40 && y < 46;
      const light = paper(x);
      pixels.set(isInk ? [30, 40, light * 0.45, 255] : [light, light, light, 255], (y * WIDTH + x) * 4);
    }
  }
  return pixels;
};
const alphaAt = (pixels, x, y) => pixels[(y * WIDTH + x) * 4 + 3];

test('le papier disparaît et l’encre reste, même sur une photo mal éclairée', () => {
  const ink = keepInk(photo((x) => 235 - x * 0.5), WIDTH, HEIGHT);
  assert.equal(alphaAt(ink, 5, 5), 0);
  assert.equal(alphaAt(ink, 195, 95), 0);
  assert.equal(alphaAt(ink, 100, 42), 255);
  assert.deepEqual([...ink.slice((42 * WIDTH + 100) * 4, (42 * WIDTH + 100) * 4 + 2)], [30, 40]);
  assert.deepEqual(inkBox(ink, WIDTH, HEIGHT), { left: 60, top: 40, width: 80, height: 6 });
});

test('une image déjà sans fond ne change pas', () => {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  pixels.set([200, 200, 200, 255], (10 * WIDTH + 10) * 4);
  assert.equal(keepInk(pixels, WIDTH, HEIGHT), pixels);
  assert.deepEqual(inkBox(pixels, WIDTH, HEIGHT), { left: 10, top: 10, width: 1, height: 1 });
});

test('une feuille vide n’est pas une signature', () => {
  assert.equal(inkBox(keepInk(photo(() => 230).map((value, i) => (i % 4 === 3 ? 255 : 230)), WIDTH, HEIGHT), WIDTH, HEIGHT), null);
});
