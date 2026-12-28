/** Clair, sombre, ou le réglage de l'appareil. Gardé sur cet appareil, avec la taille des lettres. */
export const DISPLAY_KEY = 'app-accessibility';
export const DISPLAY_MODES = ['clair', 'sombre', 'auto'];

export const deviceIsDark = () => window.matchMedia('(prefers-color-scheme: dark)');

export function readDisplay() {
  try {
    return JSON.parse(localStorage.getItem(DISPLAY_KEY)) || {};
  } catch {
    return {};
  }
}

export const isDarkMode = (mode) => mode === 'sombre' || (mode === 'auto' && deviceIsDark().matches);

/** Le site public et les pages du patient restent clairs : ils ne l'appellent qu'avec `false`. */
export function showDark(isDark) {
  document.documentElement.classList.toggle('dark', isDark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#14121C' : '#211D30');
}
