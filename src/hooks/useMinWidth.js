import { useCallback, useSyncExternalStore } from 'react';

/** L'écran fait-il au moins cette largeur ? Suit la tablette que l'on tourne. */
export function useMinWidth(width) {
  const query = `(min-width: ${width}px)`;
  const subscribe = useCallback((onChange) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
