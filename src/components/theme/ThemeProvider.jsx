import React, { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

const ACCESSIBILITY_KEY = 'app-accessibility';

const DEFAULT_ACCESSIBILITY = { textScale: 100, reducedMotion: false, highContrast: false };

/** Tailles proposées, en pour cent de la taille normale. Tout suit : lettres, icônes, boutons et marges. */
export const TEXT_SCALES = [80, 90, 100, 110, 120, 135, 150];

// Toutes les mesures de l'app sont en rem : une seule valeur règle l'ensemble.
// À la souris l'écran montre plus ; au doigt, il faut des touches plus grandes.
const BASE_PX = { mouse: 13, touch: 15 };
const TOUCH_QUERY = '(pointer: coarse)';

export function ThemeProvider({ children }) {
  const [accessibility, setAccessibilityState] = useState(() => {
    // Une valeur illisible bloquait toute l'application au démarrage.
    try {
      const { textScale, reducedMotion, highContrast } = JSON.parse(localStorage.getItem(ACCESSIBILITY_KEY) || '{}');
      return {
        textScale: TEXT_SCALES.includes(textScale) ? textScale : DEFAULT_ACCESSIBILITY.textScale,
        reducedMotion: !!reducedMotion,
        highContrast: !!highContrast,
      };
    } catch {
      return DEFAULT_ACCESSIBILITY;
    }
  });

  const setAccessibility = (newSettings) => {
    setAccessibilityState(newSettings);
    localStorage.setItem(ACCESSIBILITY_KEY, JSON.stringify(newSettings));
  };

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove('dark');

    // Reduced motion
    if (accessibility.reducedMotion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }

    // High contrast
    if (accessibility.highContrast) {
      root.classList.add('high-contrast');
    } else {
      root.classList.remove('high-contrast');
    }
    
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#211D30');
  }, [accessibility]);

  // Une tablette à laquelle on branche une souris change de taille de base.
  useEffect(() => {
    const root = window.document.documentElement;
    const touch = window.matchMedia(TOUCH_QUERY);
    const apply = () => {
      const base = touch.matches ? BASE_PX.touch : BASE_PX.mouse;
      root.style.fontSize = `${(base * accessibility.textScale) / 100}px`;
    };
    apply();
    touch.addEventListener('change', apply);
    return () => {
      touch.removeEventListener('change', apply);
      // Le site public garde sa propre taille.
      root.style.fontSize = '';
    };
  }, [accessibility.textScale]);

  const value = {
    theme: 'light',
    setTheme: () => {},
    accessibility,
    setAccessibility,
    isDark: false
  };

  return (
    <ThemeContext.Provider value={value}>
      <style>{`
        .high-contrast {
          --foreground: 0 0% 0%;
          --card-foreground: 0 0% 0%;
          --popover-foreground: 0 0% 0%;
          --border: 0 0% 0%;
        }

        .reduce-motion * {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
        }

        @media (pointer: coarse) {
          /* Interrupteurs et cases gardent leur forme : leur zone tactile est élargie dans index.css. */
          :where(button:not([role="switch"], [role="checkbox"], [role="radio"], .cible-fine), [role="button"], a[data-slot="button"]) {
            min-height: 44px;
          }

          :where(input:not([type="checkbox"], [type="radio"], [type="range"]), select, textarea) {
            min-height: 44px;
            font-size: 16px !important;
          }
        }
      `}</style>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};