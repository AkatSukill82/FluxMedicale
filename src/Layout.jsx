import React from 'react';
import { ThemeProvider } from './components/theme/ThemeProvider';
import AppShell from './components/AppShell';
import { Toaster } from "@/components/ui/sonner";
import OfflineIndicator from './components/OfflineIndicator';
import PWAInstallPrompt from './components/pwa/PWAInstallPrompt';

/** Sous l'heure du téléphone, encoche comprise. */
const TOAST_TOP = 'calc(0.75rem + env(safe-area-inset-top, 0px))';

export default function RootLayout({ children }) {
  return (
    <ThemeProvider>
      <style>{`
        @media print {
          /* Hide Base44 branding */
          [data-base44-branding],
          .base44-branding,
          .base44-badge,
          .base44-watermark,
          #base44-badge,
          a[href*="base44"],
          div[class*="base44"],
          span[class*="base44"],
          img[src*="base44"],
          img[alt*="base44"],
          img[alt*="Base44"],
          [data-testid*="base44"] {
            display: none !important;
            visibility: hidden !important;
            height: 0 !important;
            width: 0 !important;
            overflow: hidden !important;
            position: absolute !important;
            clip: rect(0, 0, 0, 0) !important;
          }

          /* Hide navigation, sidebar, header, toasts */
          .no-print,
          [data-sidebar],
          [data-sonner-toaster],
          header,
          nav,
          aside,
          [role="navigation"] {
            display: none !important;
          }

          /* Remove fixed/sticky positioning for print */
          body * {
            position: static !important;
          }

          /* Allow print content to flow */
          body, html {
            height: auto !important;
            overflow: visible !important;
            background: white !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          main, .print-content {
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
            height: auto !important;
            width: 100% !important;
          }

          /* Clean print appearance */
          .shadow, .shadow-sm, .shadow-md, .shadow-lg, .shadow-xl {
            box-shadow: none !important;
          }

          /* Hide the bottom-right "Powered by" badge */
          body > div:last-child[style*="position: fixed"],
          body > div[style*="z-index"][style*="bottom"] {
            display: none !important;
          }
        }
      `}</style>
      <AppShell>
        {children}
      </AppShell>
      {/* En haut : en bas, elles cachaient les boutons « Enregistrer » et la barre du téléphone. */}
      <Toaster position="top-center" richColors closeButton duration={6000} offset={{ top: TOAST_TOP }} mobileOffset={{ top: TOAST_TOP }} />
      <OfflineIndicator />
      <PWAInstallPrompt />
    </ThemeProvider>
  );
}