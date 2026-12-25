import base44 from "@base44/vite-plugin"
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import writeContentPolicy from './scripts/csp.mjs'
import markPhrases from './scripts/i18n/plugin.mjs'

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  plugins: [
    base44({
      // Support for legacy code that imports the base44 SDK with @/integrations, @/entities, etc.
      // can be removed if the code has been updated to use the new SDK imports from @base44/sdk
      legacySDKImports: process.env.BASE44_LEGACY_SDK_IMPORTS === 'true'
    }),
    // L'interface se traduit au moment de s'afficher : voir src/i18n/translate.js.
    // Les grandes tables officielles n'ont rien à préparer.
    react({ jsxImportSource: '@/i18n', babel: (id) => ({ plugins: /\/src\/data\/(tarifs|interactions)\//.test(id) ? [] : [markPhrases] }) }),
    writeContentPolicy(),
  ],
  build: {
    rollupOptions: {
      output: {
        // Bibliothèques stables à part : après une mise à jour de l'application,
        // le navigateur ne retélécharge que le code qui a changé.
        // Le site public ne charge que `react` : ce que plusieurs morceaux
        // partagent (clsx, préchargement de Vite) y est donc rangé.
        manualChunks(id) {
          if (id.includes('vite/preload-helper')) return 'react';
          const [, name] = id.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/) || [];
          if (!name) return undefined;
          if (['react', 'react-dom', 'scheduler', 'react-router', 'react-router-dom', '@remix-run/router', 'clsx'].includes(name)) return 'react';
          if (name === 'recharts' || name === 'victory-vendor' || name.startsWith('d3-')) return 'charts';
          if (name === 'jspdf' || name === 'jspdf-autotable') return 'pdf';
          return undefined;
        },
      },
    },
  },
});