import React, { useEffect, useRef, useState } from 'react';
import { EditorContent } from '@tiptap/react';
import { useI18n } from '../i18n/i18nContext';
import { EDITOR_CSS, LETTER_CSS, pageBox, SHEET_GAP } from './letterStyle';
import { footer, letterhead } from './render';

/** Marge grise autour des feuilles. */
const AROUND = 24;
/** Sous cette taille, les lettres seraient illisibles : le texte prend toute la largeur, sans feuille. */
const SMALLEST_FIT = 0.62;
export const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** Largeur disponible, et zoom qui montre toute la largeur de la feuille. */
export function useFit(settings) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const fit = width ? Math.min(1, (width - 2 * AROUND) / pageBox(settings).width) : 1;
  return { ref, fit, isPaper: !width || fit >= SMALLEST_FIT };
}

/**
 * La lettre telle qu'elle sortira de l'imprimante : des feuilles A4, l'en-tête du cabinet et
 * le bas de page. Sur téléphone, le texte seul, à une taille lisible.
 */
export default function LetterSheet({ editor, settings, doctor, pages, zoom, isPaper }) {
  const { locale } = useI18n();
  const box = pageBox(settings);
  const head = settings.header === false ? '' : letterhead(doctor);
  const style = <style>{LETTER_CSS + EDITOR_CSS}</style>;

  useEffect(() => { editor?.view.dom.setAttribute('lang', locale === 'nl' ? 'nl' : 'fr'); }, [editor, locale]);

  if (!isPaper) {
    return (
      <div className="px-3 py-4">
        {style}
        <div className="feuille-texte souple rounded-2xl bg-white p-4 shadow-sm">
          <EditorContent editor={editor} className="lettre" />
        </div>
      </div>
    );
  }
  const total = pages.count * (box.height + SHEET_GAP) - SHEET_GAP;
  return (
    <div className="mx-auto" style={{ width: (box.width + 2 * AROUND) * zoom, padding: AROUND * zoom }}>
      {style}
      <div className="feuille-texte relative" style={{ zoom, width: box.width, height: total, '--haut-page': `${box.innerHeight - 1}px` }}>
        {Array.from({ length: pages.count }, (_, i) => (
          <div key={i} aria-hidden="true" className="absolute left-0 bg-white shadow-[0_1px_6px_rgba(40,30,70,0.16)]" style={{ top: i * (box.height + SHEET_GAP), width: box.width, height: box.height }}>
            <div className="pied" style={{ left: box.side, right: box.side, bottom: Math.round(box.bottom * 0.4) }} dangerouslySetInnerHTML={{ __html: footer(settings, i + 1, pages.count) }} />
          </div>
        ))}
        {head && <div className="absolute" style={{ top: box.top, left: box.side, width: box.innerWidth }} dangerouslySetInnerHTML={{ __html: head }} />}
        {/* Cliquer sous la dernière ligne place le curseur à la fin, comme sur une feuille. */}
        <div
          className="absolute cursor-text"
          style={{ top: box.top + pages.head, left: box.side, width: box.innerWidth, minHeight: total - box.top - pages.head - box.bottom }}
          onMouseDown={(event) => { if (event.target === event.currentTarget) { event.preventDefault(); editor?.commands.focus('end'); } }}
        >
          <EditorContent editor={editor} className="lettre" />
        </div>
      </div>
    </div>
  );
}
