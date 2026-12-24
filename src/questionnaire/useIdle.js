import { useEffect, useRef, useState } from 'react';

const IDLE_MS = 5 * 60_000;
const WARNING_MS = 60_000;
const CHECK_MS = 1000;
const TOUCHES = ['pointerdown', 'keydown', 'input', 'scroll'];

/**
 * Appelle `onIdle` après cinq minutes sans toucher l'écran. Rend `true` pendant la dernière minute.
 *
 * L'heure est comparée, pas décomptée : une tablette en veille arrête ses minuteurs, et le premier
 * geste du patient suivant ne doit pas garder les réponses du précédent.
 */
export function useIdle(onIdle) {
  const touchedAt = useRef(Date.now());
  const [isAlmostIdle, setIsAlmostIdle] = useState(false);

  useEffect(() => {
    const check = () => {
      const idle = Date.now() - touchedAt.current;
      setIsAlmostIdle(idle >= IDLE_MS - WARNING_MS && idle < IDLE_MS);
      if (idle < IDLE_MS) return;
      touchedAt.current = Date.now();
      onIdle();
    };
    const touch = () => {
      check();
      touchedAt.current = Date.now();
      setIsAlmostIdle(false);
    };
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', check);
    TOUCHES.forEach((name) => window.addEventListener(name, touch, { capture: true, passive: true }));
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      TOUCHES.forEach((name) => window.removeEventListener(name, touch, { capture: true }));
    };
  }, [onIdle]);

  return isAlmostIdle;
}
