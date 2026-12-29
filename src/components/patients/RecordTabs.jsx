import React, { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Ellipsis } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useI18n } from '../i18n/i18nContext';

/** Sur téléphone, un onglet est un dessin et un mot dessous. */
const TAB = 'shrink-0 px-4 max-sm:relative max-sm:h-auto max-sm:min-w-[2.75rem] max-sm:min-h-[3.25rem] max-sm:flex-auto max-sm:flex-col max-sm:gap-1 max-sm:rounded-xl max-sm:px-1 max-sm:py-1.5 max-sm:text-[0.75rem] max-sm:leading-none max-sm:[&_svg]:size-5';
const ROW = 'flex gap-1.5 max-sm:gap-0.5';
const sum = (list) => list.reduce((total, value) => total + value, 0);

/**
 * Combien d'onglets tiennent sur une ligne. Une copie invisible donne leur vraie largeur : elle change avec
 * l'écran, la langue et la taille des lettres.
 */
function useRoom(count, hasMore) {
  const row = useRef(null);
  const ruler = useRef(null);
  const [fitting, setFitting] = useState(count);
  useLayoutEffect(() => {
    const measure = () => {
      const room = row.current.clientWidth;
      if (!room) return;
      const gap = parseFloat(getComputedStyle(row.current).columnGap) || 0;
      const widths = [...ruler.current.children].map((tab) => tab.getBoundingClientRect().width + gap);
      const more = widths.pop();
      if (!hasMore && sum(widths) - gap <= room) { setFitting(count); return; }
      let next = 0;
      for (let used = more - gap; next < count && used + widths[next] <= room; next += 1) used += widths[next];
      setFitting(Math.max(1, next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row.current);
    observer.observe(ruler.current);
    return () => observer.disconnect();
  }, [count, hasMore]);
  return { row, ruler, fitting };
}

/**
 * Les onglets d'un dossier, toujours sur une seule ligne. Ceux qui n'ont pas la place passent en tête de « Plus ».
 *
 * @param {{ key: string, label: string, icon: React.ComponentType }[]} tabs  les plus utiles d'abord
 * @param {{ key: string, label: string }[]} more  toujours dans « Plus »
 * @param {string} [busy]  onglet où une saisie est en cours
 */
export default function RecordTabs({ tabs, more, current, busy, onOpen }) {
  const { t } = useI18n();
  const { row, ruler, fitting } = useRoom(tabs.length, more.length > 0);
  const shown = tabs.slice(0, fitting);
  const inMenu = [...tabs.slice(fitting), ...more];
  const opened = inMenu.find((tab) => tab.key === current);
  const look = (isCurrent) => cn(TAB, !isCurrent && 'bg-card/80 hover:bg-card');
  const face = ({ label, icon: Icon }) => <>{Icon && <Icon className="sm:max-lg:hidden" />} {label}</>;
  const moreFace = <><Ellipsis className="sm:hidden" /> <span className="max-w-[9rem] truncate">{opened?.label || t('nav.more')}</span> <ChevronDown className="max-sm:hidden" /></>;

  return (
    <nav aria-label="Dossier du patient" className="relative">
      <div aria-hidden="true" className="invisible absolute inset-x-0 top-0 h-0 overflow-hidden">
        <div ref={ruler} className={cn(ROW, 'w-max')}>
          {tabs.map((tab) => <span key={tab.key} className={cn(buttonVariants({ variant: 'secondary' }), TAB)}>{face(tab)}</span>)}
          <span className={cn(buttonVariants({ variant: 'secondary' }), TAB)}>{moreFace}</span>
        </div>
      </div>
      <div ref={row} className={ROW}>
        {shown.map((tab) => (
          <Button
            key={tab.key} variant={current === tab.key ? 'default' : 'secondary'} className={look(current === tab.key)}
            aria-current={current === tab.key ? 'page' : undefined} onClick={() => onOpen(tab.key)}
          >
            {face(tab)}
            {tab.key === busy && current !== busy && <span className="h-2.5 w-2.5 rounded-full bg-primary max-sm:absolute max-sm:right-1.5 max-sm:top-1.5"><span className="sr-only">en cours</span></span>}
          </Button>
        ))}
        {inMenu.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant={opened ? 'default' : 'secondary'} className={look(!!opened)}>{moreFace}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {inMenu.map(({ key, label }) => <DropdownMenuItem key={key} onSelect={() => onOpen(key)}>{label}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </nav>
  );
}
