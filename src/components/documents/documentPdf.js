import { sanitizeRichText } from '@/lib/sanitizeHtml';
import { TONES } from '@/lib/paperTones';

const HEADING = '\u0001';

/** Texte d'un contenu HTML pour le PDF : sauts de ligne conservés, titres précédés d'une marque. */
const htmlToText = (html) => {
  const withBreaks = sanitizeRichText(html)
    .replace(/<h[1-6][^>]*>/gi, `$&${HEADING}`)
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|tr)>|<hr[^>]*>/gi, '$&\n')
    .replace(/<\/t[dh]>/gi, '$&  ');
  const text = new DOMParser().parseFromString(withBreaks, 'text/html').body.textContent || '';
  return text.replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
};

/**
 * Le PDF d'un document rédigé : le même à télécharger et à joindre à un message.
 *
 * @param {{ title: string, html: string, doctor: object, patientName: string, birthDate: string }} document  `doctor` : voir `withPictures`
 * @returns document jsPDF
 */
export async function documentPdf({ title, html, doctor, patientName, birthDate }) {
  const { createPaper, letterhead, plain, say } = await import('@/lib/paper');
  const paper = createPaper({
    tone: TONES.certificat, title: plain(title), from: letterhead(doctor),
    who: [[say('Patient'), plain(patientName)], [say('Né(e) le'), birthDate]], footer: plain(title),
  });
  htmlToText(html).split('\n').forEach((line) => {
    if (line.startsWith(HEADING)) paper.section(plain(line.slice(1)));
    else if (line.trim()) paper.write(plain(line), { gap: 1.5 });
    else paper.space(2);
  });
  paper.signature({ doctor });
  return paper.finish();
}
