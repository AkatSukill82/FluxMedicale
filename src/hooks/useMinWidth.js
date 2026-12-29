import { useMedia } from './useMedia';

/** L'écran fait-il au moins cette largeur ? */
export const useMinWidth = (width) => useMedia(`(min-width: ${width}px)`);
