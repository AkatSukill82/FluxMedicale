import * as React from 'react';

import { cn } from '@/lib/utils';

const HAUTS_DE_COLONNE = (table) =>
  [...(table.tHead?.rows[0]?.cells ?? [])].map((th) => th.textContent.trim());

/**
 * Tableau qui ne cache jamais de colonne : s'il est plus large que la place
 * disponible, chaque ligne devient une fiche « intitulé, valeur » (voir `.fiches`
 * dans index.css). Il redevient un tableau dès qu'il tient de nouveau.
 */
const AdaptiveTable = React.forwardRef(({ className, ...props }, ref) => {
  const table = React.useRef(null);
  const neededWidth = React.useRef(0);
  const [stacked, setStacked] = React.useState(false);

  React.useImperativeHandle(ref, () => table.current);

  React.useLayoutEffect(() => {
    const el = table.current;
    const box = el.parentElement;

    const measure = () => {
      const style = getComputedStyle(box);
      const available = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (available <= 0) return;
      if (stacked) {
        if (available >= neededWidth.current) setStacked(false);
      } else if (el.offsetWidth > available + 1) {
        neededWidth.current = el.offsetWidth;
        setStacked(true);
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(el);
    return () => observer.disconnect();
  }, [stacked]);

  // En fiches, chaque valeur porte l'intitulé de sa colonne.
  React.useLayoutEffect(() => {
    if (!stacked) return undefined;
    const el = table.current;

    const label = () => {
      const heads = HAUTS_DE_COLONNE(el);
      for (const section of [...el.tBodies, el.tFoot].filter(Boolean)) {
        for (const row of section.rows) {
          let column = 0;
          for (const cell of row.cells) {
            const text = cell.colSpan === 1 ? heads[column] ?? '' : '';
            if (cell.dataset.label !== text) cell.dataset.label = text;
            column += cell.colSpan;
          }
        }
      }
    };

    label();
    const observer = new MutationObserver(label);
    observer.observe(el, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [stacked]);

  return <table ref={table} className={cn(className, stacked && 'fiches')} {...props} />;
});
AdaptiveTable.displayName = 'AdaptiveTable';

export { AdaptiveTable };
