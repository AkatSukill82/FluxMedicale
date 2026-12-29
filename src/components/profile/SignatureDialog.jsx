import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { plainError } from '@/lib/plainError';
import { signatureFile } from './paperImages';

const INK = '#1b1f4b';
/** Épaisseur du trait, en part de la largeur de la feuille. */
const PEN = 1 / 150;
const EXPORT_WIDTH = 1000;

/** Trace les traits à cette largeur. Les points sont gardés en part de la largeur : tourner la tablette ne perd rien. */
function paint(canvas, strokes) {
  const context = canvas.getContext('2d');
  const wide = canvas.width;
  context.clearRect(0, 0, wide, canvas.height);
  Object.assign(context, { strokeStyle: INK, fillStyle: INK, lineWidth: Math.max(1.5, wide * PEN), lineCap: 'round', lineJoin: 'round' });
  strokes.forEach((points) => {
    const [first, ...rest] = points.map(([x, y]) => [x * wide, y * wide]);
    context.beginPath();
    if (!rest.length) { context.arc(...first, context.lineWidth / 2, 0, 2 * Math.PI); context.fill(); return; }
    context.moveTo(...first);
    // Une courbe par le milieu de deux points : le trait reste souple.
    rest.forEach(([x, y], i) => {
      const [nextX, nextY] = rest[i + 1] || [x, y];
      context.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
    });
    context.stroke();
  });
}

/**
 * Signer à l'écran, au doigt, au stylet ou à la souris.
 *
 * @param {(file: File) => Promise<void>} onSave
 */
export default function SignatureDialog({ onSave, onClose }) {
  const canvas = useRef(null);
  const strokes = useRef([]);
  const pointer = useRef(null);
  const [isEmpty, setIsEmpty] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const watched = useRef(null);
  // La feuille prend la largeur de la fenêtre, et la reprend quand l'écran tourne.
  const attach = useCallback((node) => {
    watched.current?.disconnect();
    canvas.current = node;
    if (!node) return;
    watched.current = new ResizeObserver(() => {
      const { width, height } = node.getBoundingClientRect();
      const density = window.devicePixelRatio || 1;
      Object.assign(node, { width: Math.round(width * density), height: Math.round(height * density) });
      paint(node, strokes.current);
    });
    watched.current.observe(node);
  }, []);
  useEffect(() => () => watched.current?.disconnect(), []);

  const placeOf = ({ clientX, clientY }) => {
    const { left, top, width } = canvas.current.getBoundingClientRect();
    return [(clientX - left) / width, (clientY - top) / width];
  };
  const start = (event) => {
    if (pointer.current !== null || event.button > 0) return;
    pointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    strokes.current.push([placeOf(event)]);
    paint(canvas.current, strokes.current);
    setIsEmpty(false);
  };
  const move = (event) => {
    if (event.pointerId !== pointer.current) return;
    const steps = event.nativeEvent.getCoalescedEvents?.() || [];
    strokes.current.at(-1).push(...(steps.length ? steps : [event.nativeEvent]).map(placeOf));
    paint(canvas.current, strokes.current);
  };
  const end = (event) => { if (event.pointerId === pointer.current) pointer.current = null; };
  const clear = () => {
    strokes.current = [];
    paint(canvas.current, []);
    setIsEmpty(true);
  };

  const save = async () => {
    setIsSaving(true);
    try {
      const { width, height } = canvas.current;
      const sheet = document.createElement('canvas');
      Object.assign(sheet, { width: EXPORT_WIDTH, height: Math.round((EXPORT_WIDTH * height) / width) });
      paint(sheet, strokes.current);
      await onSave(await signatureFile(sheet));
      onClose();
    } catch (error) {
      toast.error("La signature n'a pas été enregistrée", { description: plainError(error) });
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <DialogContent className="sm:max-w-2xl" onPointerDownOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Votre signature</DialogTitle>
          <DialogDescription>Signez dans le cadre, au doigt, au stylet ou à la souris.</DialogDescription>
        </DialogHeader>
        <div className="papier relative overflow-hidden rounded-xl border bg-papier">
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-[8%] bottom-[24%] border-b border-dashed" />
          <canvas
            ref={attach} role="img" aria-label="Cadre pour signer" className="relative block aspect-[5/2] w-full cursor-crosshair touch-none select-none"
            onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={isEmpty || isSaving} onClick={clear} className="sm:mr-auto"><Eraser /> Effacer</Button>
          <Button type="button" variant="outline" disabled={isSaving} onClick={onClose}>Annuler</Button>
          <Button type="button" disabled={isEmpty || isSaving} onClick={save}>{isSaving ? 'Enregistrement…' : 'Enregistrer'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
