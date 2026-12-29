import { useCallback, useSyncExternalStore } from 'react';

/** L'écran répond-il à cette condition CSS ? Suit l'appareil que l'on tourne ou que l'on déplie. */
export function useMedia(query) {
  const subscribe = useCallback((onChange) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
