import React, { useRef, useState } from 'react';
import { Check, MapPin, Trash2, Undo2 } from 'lucide-react';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { COLORS, extend, isMark, marksOf, MAX_ELEMENTS, writePoints } from './drawing';
import { Sheet } from './DrawingView';
import { modelOf } from './models';

const MARK = 'repere';

/**
 * Dessiner au doigt, au stylet ou à la souris sur un schéma, et y poser des repères numérotés.
 *
 * @param {(change: (drawing: object) => object) => void} onChange
 */
export default function DrawingPad({ drawing, onChange, onDone, onRemove }) {
  const sheet = useRef(null);
  const pointer = useRef(null); // le doigt ou le stylet qui trace
  const hasPen = useRef(false); // un stylet a servi : la paume posée ne dessine plus
  const [tool, setTool] = useState('rouge');
  const [current, setCurrent] = useState([]);
  const [focused, setFocused] = useState(null);
  const model = modelOf(drawing.modele);
  const marks = marksOf(drawing);
  const isFull = drawing.elements.length >= MAX_ELEMENTS;

  const placeOf = ({ clientX, clientY }) => {
    const { left, top, width, height } = sheet.current.getBoundingClientRect();
    const within = (value, max) => Math.min(max, Math.max(0, value));
    return [within(((clientX - left) / width) * model.width, model.width), within(((clientY - top) / height) * model.height, model.height)];
  };
  const add = (element) => onChange((prev) => ({ ...prev, elements: [...prev.elements, element] }));
  const setMark = (number, change) => onChange((prev) => {
    let seen = 0;
    return { ...prev, elements: prev.elements.flatMap((element) => { if (!isMark(element)) return [element]; seen += 1; return seen === number ? change(element) : [element]; }) };
  });

  const start = (event) => {
    if (event.pointerType === 'pen') hasPen.current = true;
    if (pointer.current !== null || isFull || event.button > 0 || (hasPen.current && event.pointerType === 'touch')) return;
    const [x, y] = placeOf(event);
    if (tool === MARK) {
      // Sans cela, le navigateur rend le curseur à la page après le toucher.
      event.preventDefault();
      setFocused(marks.length + 1);
      add({ x: Math.round(x), y: Math.round(y), texte: '' });
      return;
    }
    pointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setCurrent(extend([], [x, y]));
  };
  const move = (event) => {
    if (event.pointerId !== pointer.current) return;
    const steps = event.nativeEvent.getCoalescedEvents?.() || [];
    const places = (steps.length ? steps : [event.nativeEvent]).map(placeOf);
    setCurrent((prev) => places.reduce(extend, prev));
  };
  const end = (event) => {
    if (event.pointerId !== pointer.current) return;
    pointer.current = null;
    if (current.length) add({ couleur: tool, points: writePoints(current) });
    setCurrent([]);
  };

  const remove = async () => {
    if (drawing.elements.length === 0 || await ask({ title: 'Retirer ce dessin ?', confirm: 'Retirer', danger: true })) onRemove();
  };

  return (
    <div className="space-y-3 sm:rounded-xl sm:border sm:p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <h4 className="mr-auto min-w-0 truncate font-semibold">{model.label}</h4>
        <div role="group" aria-label="Outils de dessin" className="flex items-center gap-1">
          {Object.entries(COLORS).map(([key, [label, color]]) => (
            <button
              key={key} type="button" aria-label={label} aria-pressed={tool === key} onClick={() => setTool(key)}
              className={cn('flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', tool === key && 'bg-secondary ring-2 ring-foreground')}
            >
              <span aria-hidden="true" className="h-5 w-5 rounded-full border border-white" style={{ backgroundColor: color }} />
            </button>
          ))}
          <Button type="button" variant={tool === MARK ? 'default' : 'ghost'} aria-pressed={tool === MARK} onClick={() => setTool(MARK)}><MapPin /> Repère</Button>
          <Button
            type="button" variant="ghost" size="icon" aria-label="Défaire le dernier geste" disabled={drawing.elements.length === 0}
            onClick={() => onChange((prev) => ({ ...prev, elements: prev.elements.slice(0, -1) }))}
          >
            <Undo2 />
          </Button>
        </div>
      </div>
      <Sheet
        ref={sheet} drawing={drawing} current={current} currentColor={COLORS[tool]?.[1]} role="img" aria-label={`Dessin à annoter : ${model.label}`}
        size={36} className="cursor-crosshair touch-none select-none" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      />
      {tool === MARK && marks.length === 0 && <p className="text-center text-sm text-muted-foreground">Touchez l&apos;endroit à décrire.</p>}
      {isFull && <p role="status" className="text-sm text-orange-900">Ce dessin est plein. Ajoutez-en un autre pour continuer.</p>}
      {marks.length > 0 && (
        <ol className="space-y-1.5">
          {marks.map(({ number, texte }) => (
            <li key={number} className="flex items-center gap-2">
              <span aria-hidden="true" className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">{number}</span>
              <Input
                value={texte} autoFocus={focused === number} maxLength={300} autoComplete="off" aria-label={`Repère ${number}`} placeholder="Ce que vous voyez à cet endroit"
                onChange={(event) => setMark(number, (mark) => [{ ...mark, texte: event.target.value }])}
              />
              <Button type="button" variant="ghost" size="icon" aria-label={`Retirer le repère ${number}`} onClick={() => { setFocused(null); setMark(number, () => []); }}><Trash2 /></Button>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={remove}><Trash2 /> Retirer</Button>
        <Button type="button" variant="outline" onClick={onDone}><Check /> Dessin fini</Button>
      </div>
    </div>
  );
}
