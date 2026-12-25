import React, { createContext, useState, useContext, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { closeSeance } from '@/lib/access';
import { accountChanged } from '@/lib/account';
import { appParams, frameContext, markLoginRequested } from '@/lib/app-params';
import { createAxiosClient } from '@base44/sdk/dist/utils/axios-client';
import { purgeLocalData, rememberAccount } from '@/lib/sessionPurge';
import { markActivity, sessionLeftIdle } from '@/lib/inactivity';

const AuthContext = createContext();

/**
 * Ouvre la page de connexion. Le chemin demandé reste dans l'onglet : il peut
 * contenir l'identifiant d'un patient et ne figure dans aucune adresse.
 */
async function requestLogin(returnPath) {
  // Session refusée par le serveur : la copie des dossiers ne reste pas sur le poste.
  if (appParams.token) await purgeLocalData({ isRefused: true });
  markLoginRequested(returnPath);
  if (frameContext === 'editeur') base44.auth.redirectToLogin(`${window.location.origin}/Dashboard`);
  else window.location.replace(appParams.token ? '/connexion?motif=fin' : '/connexion');
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [appPublicSettings, setAppPublicSettings] = useState(null); // Contains only { id, public_settings }

  useEffect(() => {
    checkAppState();
  }, []);

  const checkAppState = async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);

      if (appParams.tokenIsNew) {
        markActivity();
      } else if (appParams.token && sessionLeftIdle()) {
        await logout('inactivite');
        return;
      }
      
      // First, check app public settings (with token if available)
      // This will tell us if auth is required, user not registered, etc.
      const appClient = createAxiosClient({
        baseURL: `${appParams.serverUrl}/api/apps/public`,
        headers: {
          'X-App-Id': appParams.appId
        },
        token: appParams.token, // Include token if available
        interceptResponses: true
      });
      
      try {
        const publicSettings = await appClient.get(`/prod/public-settings/by-id/${appParams.appId}`);
        setAppPublicSettings(publicSettings);
        
        // If we got the app public settings successfully, check if user is authenticated
        if (appParams.token) {
          await checkUserAuth();
        } else {
          setIsLoadingAuth(false);
          setIsAuthenticated(false);
        }
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        console.error('App state check failed:', appError);
        
        // Handle app-level errors
        if (appError.status === 403 && appError.data?.extra_data?.reason) {
          const reason = appError.data.extra_data.reason;
          if (reason === 'auth_required') {
            setAuthError({
              type: 'auth_required',
              message: 'Authentication required'
            });
          } else if (reason === 'user_not_registered') {
            setAuthError({
              type: 'user_not_registered',
              message: 'User not registered for this app'
            });
          } else {
            setAuthError({
              type: reason,
              message: appError.message
            });
          }
        } else {
          setAuthError({
            type: 'unknown',
            message: appError.message || 'Failed to load app'
          });
        }
        setIsLoadingPublicSettings(false);
        setIsLoadingAuth(false);
      }
    } catch (error) {
      console.error('Unexpected error:', error);
      setAuthError({
        type: 'unknown',
        message: error.message || 'An unexpected error occurred'
      });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  };

  const checkUserAuth = async () => {
    try {
      // Now check if the user is authenticated
      setIsLoadingAuth(true);
      const currentUser = await base44.auth.me();
      // Session précédente expirée sans déconnexion : rien d'elle ne passe à la suivante.
      if (accountChanged(currentUser?.email)) {
        await purgeLocalData();
        markActivity();
      }
      rememberAccount(currentUser?.email);
      setUser(currentUser);
      setIsAuthenticated(true);
      setIsLoadingAuth(false);
    } catch (error) {
      console.error('User auth check failed:', error);
      setIsLoadingAuth(false);
      setIsAuthenticated(false);
      
      // If user auth fails, it might be an expired token
      if (error.status === 401 || error.status === 403) {
        setAuthError({
          type: 'auth_required',
          message: 'Authentication required'
        });
      } else {
        // Serveur injoignable : écran d'erreur avec nouvel essai, plutôt que des
        // pages vides sans utilisateur.
        setAuthError({ type: 'unknown', message: error.message || 'Failed to load user' });
      }
    }
  };

  /** @param {'deconnexion'|'inactivite'} [reason]  expliqué sur la page de connexion */
  const logout = async (reason = 'deconnexion') => {
    // L'écran d'attente reste jusqu'au départ : ouvrir la page de connexion avant
    // la fin de l'effacement l'interromprait.
    setIsLoadingAuth(true);
    setUser(null);
    setIsAuthenticated(false);

    // Avant l'effacement, qui emporte la séance : l'accès aux dossiers se ferme aussi sur le serveur.
    const closing = closeSeance(base44.functions.invoke);

    // Les données de santé mises en cache localement (brouillons de
    // consultation, base hors-ligne, cohortes) sont effacées AVANT de rendre la
    // main : sur un poste partagé, elles resteraient sinon lisibles par
    // l'utilisateur suivant.
    await Promise.all([purgeLocalData(), closing]);

    // Jamais de retour à la page quittée : son adresse peut contenir
    // l'identifiant d'un patient.
    base44.auth.logout(`${window.location.origin}/connexion?motif=${reason}`);
  };

  const navigateToLogin = () => requestLogin(window.location.pathname + window.location.search);

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      logout,
      navigateToLogin,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
