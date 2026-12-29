import { useEffect, useRef, useState } from 'react';
import { DOMSerializer } from '@tiptap/pm/model';
import { pageBox, SHEET_GAP } from './letterStyle';
import { findBreaks, positionOf } from './paginate';
import { fitImages, headHeight, keepEmptyLines, openBench } from './render';

const DELAY = 60;
const NONE = { count: 1, head: 0 };

/**
 * Coupe la lettre en feuilles pendant qu'on l'écrit. Le texte est mesuré à part, à la
 * largeur exacte de la feuille : ni le zoom ni les espaces déjà ajoutés ne faussent le calcul.
 *
 * @param {(key: string, label: string) => { text: string, image?: () => HTMLImageElement }} show  ce que chaque macro affiche
 */
export function usePages({ editor, settings, doctor, show, isPaper }) {
  const [pages, setPages] = useState(NONE);
  const latest = useRef(null);
  const measureNow = useRef(null);
  latest.current = { settings, doctor, show, isPaper };

  useEffect(() => {
    if (!editor) return undefined;
    let bench = null;
    let timer = 0;
    let shown = '';

    const measure = () => {
      if (editor.isDestroyed) return;
      // Un accent en cours de frappe ne supporte pas que l'éditeur se redessine.
      if (editor.view.composing) { timer = setTimeout(measure, DELAY); return; }
      const now = latest.current;
      if (!now.isPaper) {
        if (shown !== '') { shown = ''; editor.commands.showGaps([]); }
        setPages((known) => (known.count === 1 && known.head === 0 ? known : NONE));
        return;
      }
      const box = pageBox(now.settings);
      bench?.close();
      bench = openBench(box);
      const { doc, schema } = editor.state;
      const head = headHeight(bench, now.settings, now.doctor);
      bench.body.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
      bench.body.querySelectorAll('[data-macro]').forEach((chip) => {
        const { text, image } = now.show(chip.dataset.macro, chip.dataset.nom);
        chip.replaceChildren(image?.() || text);
      });
      fitImages(bench.body, box);
      keepEmptyLines(bench.body);
      const heightOf = (page) => box.innerHeight - (page === 0 ? head : 0);
      const breaks = findBreaks(bench.body, heightOf);
      bench.close();
      bench = null;

      let start = 0;
      const gaps = breaks.map((point, page) => {
        const height = heightOf(page) - (point.top - start) + box.bottom + SHEET_GAP + box.top;
        start = point.top;
        const position = positionOf(doc, point);
        const parent = doc.resolve(position).parent.type.name;
        const tag = point.inline !== null ? 'span' : parent === 'table' ? 'tr' : 'div';
        return { position, tag, height: Math.round(height * 100) / 100 };
      });
      const key = JSON.stringify(gaps);
      if (key !== shown) { shown = key; editor.commands.showGaps(gaps); }
      setPages((known) => (known.count === breaks.length + 1 && known.head === head ? known : { count: breaks.length + 1, head }));
    };
    const plan = () => { clearTimeout(timer); timer = setTimeout(measure, DELAY); };
    measure();
    editor.on('update', plan);
    measureNow.current = measure;
    document.fonts?.ready.then(plan);
    return () => {
      measureNow.current = null;
      clearTimeout(timer);
      bench?.close();
      editor.off('update', plan);
    };
  }, [editor]);

  // Autre patient, autre marge ou autre médecin : les lignes ne tombent plus au même endroit.
  useEffect(() => { measureNow.current?.(); }, [editor, settings, doctor, show, isPaper]);
  return pages;
}
