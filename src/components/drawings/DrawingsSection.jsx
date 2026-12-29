import React, { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { newDrawing } from './drawing';
import DrawingPad from './DrawingPad';
import DrawingView from './DrawingView';
import { modelsFor } from './models';

const SHOWN = 4;

/** Dessins de la consultation : ceux de sa spécialité à portée de doigt, les autres dans la liste. */
export default function DrawingsSection({ drawings, onChange, specialty }) {
  const [openId, setOpenId] = useState(null);
  const { first, others } = modelsFor(specialty);
  const near = first.slice(0, SHOWN);
  const choose = (model) => {
    const drawing = newDrawing(model.id);
    // Un schéma ouvert puis laissé vide ne reste pas.
    onChange((prev) => [...prev.filter(({ elements }) => elements.length > 0), drawing]);
    setOpenId(drawing.id);
  };
  const close = () => { setOpenId(null); onChange((prev) => prev.filter(({ elements }) => elements.length > 0)); };

  return (
    <div className="space-y-3">
      {drawings.map((drawing) => (drawing.id === openId ? (
        <DrawingPad
          key={drawing.id} drawing={drawing} onDone={close}
          onChange={(change) => onChange((prev) => prev.map((one) => (one.id === drawing.id ? change(one) : one)))}
          onRemove={() => { setOpenId(null); onChange((prev) => prev.filter(({ id }) => id !== drawing.id)); }}
        />
      ) : (
        <div key={drawing.id} className="relative rounded-xl border bg-card p-3">
          <DrawingView drawing={drawing} />
          <Button type="button" variant="outline" size="icon" aria-label="Modifier le dessin" className="absolute right-4 top-4 bg-card" onClick={() => setOpenId(drawing.id)}><Pencil /></Button>
        </div>
      )))}
      {!drawings.some(({ id }) => id === openId) && (
        <div className="flex flex-wrap gap-2">
          {near.map((model) => <Button key={model.id} type="button" variant="outline" onClick={() => choose(model)}><Plus /> {model.label}</Button>)}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" variant="ghost">Autre dessin</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
              {[...first.slice(SHOWN), ...others].map((model) => <DropdownMenuItem key={model.id} onSelect={() => choose(model)}>{model.label}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}
