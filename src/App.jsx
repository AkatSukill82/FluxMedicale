import './App.css'
import { useEffect } from 'react'
import { appParams, takeReturnPath } from '@/lib/app-params'
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import VisualEditAgent from '@/lib/VisualEditAgent'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import RouteGuard from '@/components/auth/RouteGuard';
import IdleTimeout from '@/components/auth/IdleTimeout';
import MFAGate from '@/components/auth/MFAGate';
import ErrorBoundary from '@/components/ErrorBoundary';
import { Button } from '@/components/ui/button';


const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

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
      <ErrorBoundary resetKey={location.key}>{children}</ErrorBoundary>
    </RouteGuard>
  );
  return Layout
    ? <Layout currentPageName={currentPageName}>{guarded}</Layout>
    : guarded;
};

const AppLoader = () => (
  <div role="status" className="fixed inset-0 flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
    <span className="sr-only">Chargement…</span>
  </div>
);

const ConnectionError = ({ onRetry }) => (
  <div role="alert" className="min-h-screen flex flex-col items-center justify-center text-center gap-4 p-6">
    <h1 className="text-xl font-semibold">FluxMed est injoignable</h1>
    <p className="text-sm text-muted-foreground max-w-md">
      Le serveur n&apos;a pas répondu. Vérifiez la connexion internet du poste,
      puis réessayez.
    </p>
    <Button onClick={onRetry}>Réessayer</Button>
  </div>
);

const AuthenticatedApp = () => {
  const { isAuthenticated, isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin, checkAppState } = useAuth();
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
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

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