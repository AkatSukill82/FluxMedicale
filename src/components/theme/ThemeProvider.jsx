import React, { createContext, useContext, useEffect, useState } from 'react';
import { deviceIsDark, DISPLAY_KEY, DISPLAY_MODES, isDarkMode, readDisplay, showDark } from '@/lib/displayMode';

const ThemeContext = createContext();

const NORMAL_SCALE = 100;

/** Tailles proposées, en pour cent de la taille normale. Tout suit : lettres, icônes, boutons et marges. */
export const TEXT_SCALES = [80, 90, 100, 110, 120, 135, 150];

// Toutes les mesures de l'app sont en rem : une seule valeur règle l'ensemble.
// À la souris l'écran montre plus ; au doigt, il faut des touches plus grandes.
const BASE_PX = { mouse: 13, touch: 15 };
const TOUCH_QUERY = '(pointer: coarse)';

export function ThemeProvider({ children }) {
  const [accessibility, setAccessibilityState] = useState(() => {
    const { textScale, reducedMotion, highContrast, mode } = readDisplay();
    return {
      textScale: TEXT_SCALES.includes(textScale) ? textScale : NORMAL_SCALE,
      reducedMotion: !!reducedMotion,
      highContrast: !!highContrast,
      mode: DISPLAY_MODES.includes(mode) ? mode : 'clair',
    };
  });
  const [isDark, setIsDark] = useState(() => isDarkMode(accessibility.mode));

  const setAccessibility = (newSettings) => {
    setAccessibilityState(newSettings);
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(newSettings));
  };

  useEffect(() => {
    const root = window.document.documentElement;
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
  }, [accessibility]);

  // « Auto » suit l'appareil, même quand il change pendant la garde.
  useEffect(() => {
    const device = deviceIsDark();
    const apply = () => {
      const next = isDarkMode(accessibility.mode);
      setIsDark(next);
      showDark(next);
    };
    apply();
    device.addEventListener('change', apply);
    return () => device.removeEventListener('change', apply);
  }, [accessibility.mode]);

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

  const value = { accessibility, setAccessibility, isDark };

  return (
    <ThemeContext.Provider value={value}>
      <style>{`
        .high-contrast {
          --foreground: 0 0% 0%;
          --card-foreground: 0 0% 0%;
          --popover-foreground: 0 0% 0%;
          --border: 0 0% 0%;
        }

        @media not print {
          .dark.high-contrast {
            --foreground: 0 0% 100%;
            --card-foreground: 0 0% 100%;
            --popover-foreground: 0 0% 100%;
            --muted-foreground: 0 0% 90%;
            --border: 0 0% 72%;
          }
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