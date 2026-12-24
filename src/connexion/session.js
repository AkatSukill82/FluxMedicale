import { base44 } from '@/api/base44Client';
import { accountChanged } from '@/lib/account';
import { appParams, markLoginRequested, openSession, takeReturnPath } from '@/lib/app-params';
import { markActivity } from '@/lib/inactivity';
import { hasHostedLogin } from './paths';

const HOME = '/Dashboard';
const AUTH_URL = `${appParams.serverUrl}/api/apps/${appParams.appId}/auth`;

/** Erreur dont le texte est déjà écrit pour la personne. */
class EntryError extends Error {}

/**
 * Appel direct à Base44 plutôt que par le SDK. Celui-ci recopie chaque requête,
 * mot de passe compris, vers la page qui contiendrait FluxMed ; il perd aussi la
 * réponse « seconde vérification demandée ».
 */
async function post(action, body) {
  const response = await fetch(`${AUTH_URL}/${action}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-App-Id': String(appParams.appId),
      'X-Origin-URL': window.location.origin + window.location.pathname,
    },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error('Refus du serveur'), { status: response.status, data });
  return data;
}

export const signIn = (email, password) => post('login', { email, password });
export const register = (email, password) => post('register', { email, password });
export const verifyCode = (email, code) => post('verify-otp', { email, otp_code: code });
export const resendCode = (email) => post('resend-otp', { email });
export const requestPasswordReset = (email) => post('reset-password-request', { email });
export const resetPassword = (token, password) => post('reset-password', { reset_token: token, new_password: password });

/** Vrai si une session est déjà ouverte dans ce navigateur. */
export const hasOpenSession = () => (appParams.token ? base44.auth.me().then(() => true, () => false) : Promise.resolve(false));

/** Page de connexion de Base44 : pour les comptes que cette page ne sait pas ouvrir. */
export function openHostedLogin() {
  markLoginRequested();
  base44.auth.redirectToLogin(window.location.origin + HOME);
}

export function openGoogleLogin() {
  markLoginRequested();
  base44.auth.loginWithProvider('google', HOME);
}

/** Ouvre l'application. La page est rechargée : rien de la session précédente ne subsiste en mémoire. */
export function proceed(result) {
  if (!result?.access_token) {
    if (result?.mfa_required && hasHostedLogin()) {
      openHostedLogin();
      return;
    }
    throw new EntryError(result?.mfa_required
      ? "Ce compte demande une vérification que cette page ne propose pas. Prévenez l'administrateur du cabinet."
      : "FluxMed n'a pas pu ouvrir la session. Réessayez dans un instant.");
  }
  if (!openSession(result.access_token)) {
    throw new EntryError('Ce navigateur empêche FluxMed de garder la session ouverte. Autorisez le stockage pour ce site, ou quittez la navigation privée.');
  }
  markActivity();
  const path = takeReturnPath();
  // La page demandée par la personne précédente ne regarde pas la suivante.
  window.location.replace(path && !accountChanged(result.user?.email) ? path : HOME);
}

const refusal = (error) => error?.data?.extra_data?.reason;

/** Le compte existe, mais son adresse n'a pas encore été confirmée par un code. */
export const needsCode = (error) => error?.status === 403 && !refusal(error);

/**
 * Dit ce qui s'est passé et quoi faire.
 *
 * @param {string} refused  phrase à afficher quand le serveur refuse ce qui a été saisi
 */
export function explain(error, refused) {
  if (error instanceof EntryError) return error.message;
  if (!error?.status) return 'FluxMed est injoignable. Vérifiez la connexion internet de cet appareil, puis réessayez.';
  if (error.status === 429) return "Trop d'essais. Attendez quelques minutes avant de recommencer.";
  if (error.status >= 500) return 'FluxMed ne répond pas pour le moment. Réessayez dans un instant.';
  if (refusal(error)) return "Ce compte n'a pas accès à FluxMed. Demandez une invitation à l'administrateur du cabinet.";
  return refused;
}
