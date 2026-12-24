/**
 * Mouvements de l'interface. Courts, et toujours porteurs d'un sens : ce qui arrive
 * vient du côté où l'on va.
 */
const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** Réglage de l'appareil, ou « Réduire les animations » dans FluxMed. */
const prefersStill = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
  || document.documentElement.classList.contains('reduce-motion');

/** Fait glisser un élément jusqu'à sa place, depuis un décalage en pixels. */
export function glide(element, { x = 0, y = 0, fade = false, duration = 260 } = {}) {
  if (!element?.animate || prefersStill()) return;
  element.animate(
    [
      { transform: `translate(${x}px, ${y}px)`, ...(fade && { opacity: 0 }) },
      { transform: 'none', ...(fade && { opacity: 1 }) },
    ],
    { duration, easing: EASE }
  );
}
