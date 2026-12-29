import { filledHtml, letterPages, openBench, printDocument, signLetter, BLANK_PAGE } from './render';
import { pageBox } from './letterStyle';

/** Lettres mises en pages d'affilée avant de rendre la main à l'écran. */
const STEP = 10;
const breathe = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/** Chaque image n'est gardée qu'une fois, même répétée dans 500 lettres. */
function shareImages(html) {
  const urls = [];
  const known = new Map();
  const text = html.replace(/src="(data:image\/[^"]+)"/g, (_, data) => {
    if (!known.has(data)) {
      const [, type, body] = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(data) || [];
      if (!type) return 'src=""';
      known.set(data, urls.length);
      urls.push(URL.createObjectURL(new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type })));
    }
    return `src="#image-${known.get(data)}"`;
  });
  return { text, put: (filled) => filled.replace(/src="#image-(\d+)"/g, (_, i) => `src="${urls[i]}"`), release: () => urls.forEach((url) => URL.revokeObjectURL(url)) };
}

/**
 * Document à imprimer : une lettre par destinataire, chacune commençant sur sa propre feuille.
 *
 * `twoSided` : une page blanche complète les lettres impaires. Sans elle, le dos d'une
 * feuille porterait le début de la lettre d'un autre patient.
 *
 * @returns {Promise<{ html: string, pageCount: number, release: () => void }>}
 */
export async function buildPrint({ html, contexts, settings, title, twoSided, onProgress }) {
  const images = shareImages(signLetter(html, contexts[0]?.doctor));
  const bench = openBench(pageBox(settings));
  const pages = [];
  try {
    for (let i = 0; i < contexts.length; i += 1) {
      if (i && i % STEP === 0) { onProgress?.(i); await breathe(); }
      const own = letterPages({ html: images.text, context: contexts[i], settings, bench, finish: images.put });
      pages.push(...own);
      if (twoSided && own.length % 2 && i < contexts.length - 1) pages.push(BLANK_PAGE);
    }
  } finally {
    bench.close();
  }
  return { html: printDocument({ title, pages, settings }), pageCount: pages.length, release: images.release };
}

export { filledHtml };
