import React, { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

const ACCESSIBILITY_KEY = 'app-accessibility';

const DEFAULT_ACCESSIBILITY = { fontSize: 'normal', reducedMotion: false, highContrast: false };

export function ThemeProvider({ children }) {
  const [accessibility, setAccessibilityState] = useState(() => {
    // Une valeur illisible bloquait toute l'application au démarrage.
    try {
      return { ...DEFAULT_ACCESSIBILITY, ...JSON.parse(localStorage.getItem(ACCESSIBILITY_KEY) || '{}') };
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
    
    // Accessibility - Font size
    root.style.fontSize = {
      small: '14px',
      normal: '16px',
      large: '18px',
      xlarge: '20px'
    }[accessibility.fontSize] || '16px';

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
    
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#2B2140');
  }, [accessibility]);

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
          :where(button:not([role="switch"], [role="checkbox"], [role="radio"], .cible-fine), [role="button"]) {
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