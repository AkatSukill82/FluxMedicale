import React from 'react'
import ReactDOM from 'react-dom/client'
import { startLanguage } from '@/i18n/start'
import { isEntryPage } from '@/connexion/paths'
import { appParams, frameContext, storedToken } from '@/lib/app-params'
import { isDarkMode, readDisplay, showDark } from '@/lib/displayMode'
import { dropPlatformCookies } from '@/lib/platformCookies'
import { isMessagesPage } from '@/messages/path'
import { isQuestionnairePage } from '@/questionnaire/path'
import { isBookingPage } from '@/rendezvous/path'
import { sitePageOf } from '@/site/paths'
import '@/index.css'

dropPlatformCookies();

const root = ReactDOM.createRoot(document.getElementById('root'));

/**
 * L'adresse d'accueil montre le site public au visiteur et le tableau de bord à
 * la personne connectée. Les deux sont chargés séparément : un visiteur ne
 * reçoit aucun code du dossier médical.
 */
const onSite = window.location.pathname === '/'
  ? !appParams.token && frameContext !== 'editeur'
  : Boolean(sitePageOf(window.location.pathname));

const onQuestionnaire = isQuestionnairePage(window.location.pathname);
const onBooking = isBookingPage(window.location.pathname);
const onMessages = isMessagesPage(window.location.pathname);

// Seule l'app a un mode sombre. Le site et les pages du patient restent clairs.
showDark(!onSite && !onQuestionnaire && !onBooking && !onMessages && isDarkMode(readDisplay().mode));

const loadRoot = async () => {
  // Le patient y choisit sa langue : celle du cabinet ne traduit rien ici.
  if (onQuestionnaire) return import('@/questionnaire/Questionnaire');
  if (onBooking) return import('@/rendezvous/RendezVous');
  if (onMessages) return import('@/messages/Messages');
  await startLanguage();
  if (onSite) return import('@/site/Site');
  return isEntryPage(window.location.pathname) ? import('@/connexion/Connexion') : import('@/App');
};

/**
 * « Précédent » peut rendre une page telle qu'elle était à l'écran : un dossier alors que la
 * session est fermée, ou les réponses du patient d'avant. Elle est alors rechargée.
 */
window.addEventListener('pageshow', (event) => {
  if (!event.persisted || (!onQuestionnaire && !onBooking && !onMessages && storedToken() === appParams.token)) return;
  document.body.hidden = true;
  window.location.reload();
});

/** Affichée dans la page d'un tiers, l'application lui livrerait des clics et des données. */
const FrameRefusal = () => (
  <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
    <h1 className="text-xl">FluxMed ne s&apos;ouvre pas dans un autre site</h1>
    <p className="max-w-md text-muted-foreground">Pour protéger les dossiers, ouvrez FluxMed dans son propre onglet.</p>
    <a className="font-bold text-primary underline" href={window.location.origin} target="_blank" rel="noopener noreferrer">Ouvrir FluxMed</a>
  </main>
);

const LoadFailure = () => (
  <main role="alert" className="grid min-h-dvh place-content-center justify-items-center gap-4 p-6 text-center">
    <h1 className="text-xl">La page n&apos;a pas pu se charger</h1>
    <p className="max-w-md text-muted-foreground">Vérifiez la connexion internet, puis rechargez la page.</p>
    <button type="button" className="min-h-12 rounded-full bg-primary px-6 font-bold text-primary-foreground" onClick={() => window.location.reload()}>Recharger</button>
  </main>
);

if (frameContext === 'tiers' && !onSite) {
  root.render(<FrameRefusal />);
} else {
  loadRoot()
    .then(({ default: Root }) => root.render(<Root />))
    .catch((error) => {
      console.error('Chargement impossible:', error);
      root.render(<LoadFailure />);
    });
}

if (import.meta.hot) {
  import.meta.hot.on('vite:beforeUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:beforeUpdate' }, '*');
  });
  import.meta.hot.on('vite:afterUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:afterUpdate' }, '*');
  });
}
