/** Page où un patient lit les messages de son médecin. Chargée à part, comme le questionnaire : aucun code du dossier médical. */
const PATH = '/messages-patient';
const KEPT = 'fluxmed.messages';

export const isMessagesPage = (pathname) => pathname.toLowerCase().replace(/\/+$/, '') === PATH;

/** Lien donné au patient. Après « # », le code reste dans le navigateur : il n'arrive dans aucun journal de serveur. */
export const messagesAddress = (origin, code = '') => `${origin}${PATH}${code && `#${code}`}`;

const read = (storage) => { try { return window[storage].getItem(KEPT) || ''; } catch { return ''; } };
/** Lien gardé sur ce téléphone, si le patient l'a demandé. Le navigateur peut refuser de garder quoi que ce soit. */
export const keptLink = () => read('localStorage');
/** Lien touché ou scanné. Il quitte aussitôt l'adresse, donc l'historique : il ne reste que le temps de cet onglet. */
export function takeLink() {
  const code = window.location.hash.slice(1);
  if (!code) return read('sessionStorage') || keptLink();
  try { sessionStorage.setItem(KEPT, code); } catch { /* gardé en mémoire seulement */ }
  window.history.replaceState(null, '', PATH);
  return code;
}
export const keepLink = (code) => { try { localStorage.setItem(KEPT, code); return true; } catch { return false; } };
export const forgetLink = () => { try { localStorage.removeItem(KEPT); sessionStorage.removeItem(KEPT); } catch { /* rien n'était gardé */ } };
