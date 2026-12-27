import './App.css'
import { Suspense, useEffect } from 'react'
import { appParams, takeReturnPath } from '@/lib/app-params'
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { watchCrashes } from '@/lib/errorJournal'
import VisualEditAgent from '@/lib/VisualEditAgent'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import RouteGuard from '@/components/auth/RouteGuard';
import IdleTimeout from '@/components/auth/IdleTimeout';
import MFAGate from '@/components/auth/MFAGate';
import WaitingForPractice from '@/components/auth/WaitingForPractice';
import { isWaitingForPractice } from '@/lib/practice';
import ErrorBoundary from '@/components/ErrorBoundary';
import AppLoader from '@/components/AppLoader';
import AskDialog from '@/components/ask';
import PageLoader from '@/components/PageLoader';
import { preloadPages } from '@/lib/lazyPage';
import EntryFrame from '@/components/auth/EntryFrame';
import { Button } from '@/components/ui/button';


const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

// La page demandée se charge pendant que le compte est vérifié, pas après.
const openingKey = window.location.pathname.split('/')[1];
const OpeningPage = Pages[openingKey] || MainPage;
OpeningPage.preload?.().catch(() => {});

/**
 * Chaque route passe par RouteGuard. Le garde est placé à l'intérieur du Layout
 * pour qu'un utilisateur sans droits voie la navigation et puisse repartir,
 * plutôt qu'un écran vide.
 *
 * Les permissions sont déclarées dans src/lib/routePermissions.js, et une page
 * non déclarée est refusée par défaut.
 */
const LayoutWrapper = ({ children, currentPageName }) => {
  const location = useLocation();
  const guarded = (
    <RouteGuard pageName={currentPageName}>
      <ErrorBoundary resetKey={location.key}>
        <Suspense fallback={<PageLoader />}>{children}</Suspense>
      </ErrorBoundary>
    </RouteGuard>
  );
  return Layout
    ? <Layout currentPageName={currentPageName}>{guarded}</Layout>
    : guarded;
};

const ConnectionError = ({ onRetry }) => (
  <EntryFrame title="FluxMed est injoignable" intro="Vérifiez la connexion internet de cet appareil, puis réessayez.">
    <Button size="lg" className="h-[3.375rem] w-full rounded-2xl text-lg" onClick={onRetry}>Réessayer</Button>
  </EntryFrame>
);

const AuthenticatedApp = () => {
  const { user, isAuthenticated, isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin, checkAppState } = useAuth();
  const navigate = useNavigate();
  const isLoading = isLoadingPublicSettings || isLoadingAuth;
  // Le client Base44 n'impose pas la connexion (le site public s'en passe) :
  // sans utilisateur vérifié, aucune page de l'application ne s'affiche.
  const mustLogin = !isLoading
    && (authError ? authError.type === 'auth_required' : !isAuthenticated);

  useEffect(() => {
    if (mustLogin) navigateToLogin();
    // navigateToLogin est recréée à chaque rendu : seule l'erreur déclenche.
  }, [mustLogin]);

  // Retour de la page de connexion : reprendre à la page demandée.
  useEffect(() => {
    if (!isAuthenticated || !appParams.tokenIsNew) return;
    const path = takeReturnPath();
    if (path) navigate(path, { replace: true });
  }, [isAuthenticated]);

  useEffect(() => (isAuthenticated ? preloadPages(Object.values(Pages)) : undefined), [isAuthenticated]);

  // Show loading spinner while checking app public settings or auth
  if (isLoading || mustLogin) {
    return <AppLoader />;
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
    return <ConnectionError onRetry={checkAppState} />;
  }

  if (isWaitingForPractice(user)) return <WaitingForPractice onRetry={checkAppState} />;

  // Render the main app
  return (
    <Routes>
      <Route path="/" element={
        <LayoutWrapper currentPageName={mainPageKey}>
          <MainPage />
        </LayoutWrapper>
      } />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            <LayoutWrapper currentPageName={path}>
              <Page />
            </LayoutWrapper>
          }
        />
      ))}
      {/* Ancienne page Ordonnances : favoris et notifications déjà reçues. */}
      <Route path="/Prescriptions" element={<Navigate to="/Services" replace />} />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {
  useEffect(() => watchCrashes(), []);

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <NavigationTracker />
          <IdleTimeout />
          <ErrorBoundary>
            <MFAGate>
              <AuthenticatedApp />
            </MFAGate>
          </ErrorBoundary>
        </Router>
        <AskDialog />
        <Toaster />
        {/* Outil d'édition visuelle de l'éditeur Base44 : réservé au
            développement. Il écoute window.message sans contrôle d'origine et
            renvoie le contenu du DOM au parent via postMessage(…, '*'), ce qui
            exposerait des données patient si l'application était affichée dans
            une iframe tierce. */}
        {import.meta.env.DEV && <VisualEditAgent />}
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App