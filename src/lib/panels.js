import { useEffect } from 'react';

/** Fenêtres tenues par le menu, ouvertes depuis n'importe quel écran. */
const requests = new EventTarget();

/** @param {'feedback' | 'domicile' | 'assistant'} name */
export const openPanel = (name) => requests.dispatchEvent(new Event(name));

/** @param {(isOpen: boolean) => void} setOpen  fonction stable, comme celle de `useState` */
export function usePanelRequest(name, setOpen) {
  useEffect(() => {
    const open = () => setOpen(true);
    requests.addEventListener(name, open);
    return () => requests.removeEventListener(name, open);
  }, [name, setOpen]);
}
