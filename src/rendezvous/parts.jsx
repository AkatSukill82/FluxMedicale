import React, { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { callServer } from '@/questionnaire/send';

export const BIG = 'h-auto min-h-14 w-full whitespace-normal rounded-2xl py-3 text-lg';

export const ask = (action, data) => callServer({ action, data }, 'publicBooking');

/**
 * Titre d'une étape. Le clavier et le lecteur d'écran repartent de là, sauf à l'ouverture de la page.
 */
export function StepTitle({ isFirst = false, children }) {
  const title = useRef(null);
  useEffect(() => {
    if (isFirst) return;
    window.scrollTo(0, 0);
    title.current.focus();
  // Une seule fois, quand l'étape s'affiche : changer de langue ne déplace pas le patient.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <h1 ref={title} tabIndex={-1} className="text-balance text-3xl font-semibold focus:outline-none">{children}</h1>;
}

export const Waiting = ({ texts }) => (
  <p role="status" className="flex items-center gap-3 py-10 text-lg text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /> {texts.loading}</p>
);
