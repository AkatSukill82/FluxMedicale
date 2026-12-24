/**
 * Paramètres de connexion à la plateforme Base44.
 *
 * L'adresse de la page est écrite par n'importe qui : un lien vers FluxMed suivi
 * de `?server_url=https://ailleurs` suffisait à envoyer le jeton de session du
 * médecin à un serveur tiers. Les valeurs fixées à la compilation passent donc
 * toujours avant celles de l'adresse, et ces dernières ne sont acceptées que si
 * elles désignent la plateforme elle-même.
 */
const isBrowser = typeof window !== 'undefined';
const ENV = import.meta.env || {};

const PLATFORM_ORIGINS = ['https://base44.app', 'https://base44.com', 'https://app.base44.com'];

/** Une connexion demandée depuis FluxMed doit aboutir dans ce délai. */
const LOGIN_MAX_AGE_MS = 60 * 60 * 1000;
const LOGIN_PENDING_KEY = 'fluxmed_connexion';
const RETURN_PATH_KEY = 'fluxmed_retour';

const originOf = (value) => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

const isLocalhost = (origin) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '');

/** L'éditeur Base44 est servi par base44.com ; base44.app héberge les apps de tous. */
const isEditorOrigin = (origin) => {
  if (!origin) return false;
  const { protocol, hostname } = new URL(origin);
  return protocol === 'https:' && (hostname === 'base44.com' || hostname.endsWith('.base44.com'));
};

const parentOrigin = () => {
  const ancestors = window.location.ancestorOrigins;
  if (ancestors?.length) return ancestors[0];
  return originOf(document.referrer);
};

/** Où l'application s'affiche : seule, dans l'éditeur Base44, ou chez un tiers. */
export const frameContext = (() => {
  if (!isBrowser || window.self === window.top) return 'seule';
  const origin = parentOrigin();
  if (isEditorOrigin(origin)) return 'editeur';
  if (origin === window.location.origin || isLocalhost(origin)) return 'seule';
  return 'tiers';
})();

const isTrustedServer = (value) => {
  const origin = originOf(value);
  return Boolean(origin) && (
    origin === window.location.origin
    || origin === originOf(ENV.VITE_BASE44_BACKEND_URL)
    || PLATFORM_ORIGINS.includes(origin)
  );
};

const read = (storage, key) => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

const write = (storage, key, value) => {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

/** Retire des paramètres de l'adresse sans recharger la page. */
const takeFromUrl = (names) => {
  const params = new URLSearchParams(window.location.search);
  const values = Object.fromEntries(names.map((name) => [name, params.get(name)]));
  if (names.some((name) => params.has(name))) {
    names.forEach((name) => params.delete(name));
    const query = params.toString();
    window.history.replaceState({}, document.title,
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  }
  return values;
};

/** Jeton gardé dans ce navigateur en ce moment : un autre onglet a pu ouvrir ou fermer la session. */
export const storedToken = () => read(localStorage, 'base44_access_token') || read(localStorage, 'token');

/**
 * À appeler juste avant de partir vers la page de connexion. Le chemin demandé
 * reste dans cet onglet : il peut contenir l'identifiant d'un patient et n'a pas
 * à figurer dans l'adresse de la page de connexion.
 */
export function markLoginRequested(returnPath) {
  write(sessionStorage, LOGIN_PENDING_KEY, String(Date.now()));
  if (returnPath) write(sessionStorage, RETURN_PATH_KEY, returnPath);
}

/** Garde la session ouverte par notre page de connexion. Renvoie false si le navigateur refuse. */
export function openSession(token) {
  write(localStorage, 'token', null);
  write(sessionStorage, LOGIN_PENDING_KEY, null);
  return write(localStorage, 'base44_access_token', token);
}

/** Chemin interne demandé avant la connexion, rendu une seule fois. */
export function takeReturnPath() {
  const path = read(sessionStorage, RETURN_PATH_KEY);
  write(sessionStorage, RETURN_PATH_KEY, null);
  return path && /^\/(?![/\\])/.test(path) ? path : null;
}

/**
 * Un jeton reçu dans l'adresse n'est accepté qu'au retour d'une connexion
 * demandée ici. Sinon, un lien piégé connecterait le médecin au compte de
 * quelqu'un d'autre, qui recevrait ensuite les patients encodés.
 */
const acceptsUrlToken = () => {
  if (frameContext === 'editeur') return true;
  const requestedAt = Number(read(sessionStorage, LOGIN_PENDING_KEY));
  return requestedAt > 0 && Date.now() - requestedAt < LOGIN_MAX_AGE_MS;
};

const getAppParams = () => {
  if (!isBrowser) {
    return { appId: ENV.VITE_BASE44_APP_ID, serverUrl: ENV.VITE_BASE44_BACKEND_URL, token: null };
  }

  const fromUrl = takeFromUrl([
    'app_id', 'server_url', 'access_token', 'functions_version', 'from_url',
    'clear_access_token', 'is_new_user',
  ]);

  if (fromUrl.clear_access_token === 'true') {
    write(localStorage, 'base44_access_token', null);
    write(localStorage, 'token', null);
  }

  // Valeurs laissées par les versions précédentes, reprises de l'adresse sans contrôle.
  ['base44_server_url', 'base44_from_url', 'base44_functions_version', 'base44_analytics_session_id']
    .forEach((key) => write(localStorage, key, null));

  const appId = ENV.VITE_BASE44_APP_ID
    || (/^[A-Za-z0-9_-]{1,64}$/.test(fromUrl.app_id || '') ? fromUrl.app_id : null)
    || read(localStorage, 'base44_app_id');
  if (appId) write(localStorage, 'base44_app_id', appId);

  const serverUrl = ENV.VITE_BASE44_BACKEND_URL
    || (isTrustedServer(fromUrl.server_url) ? originOf(fromUrl.server_url) : null)
    || 'https://base44.app';

  let token = null;
  let tokenIsNew = false;
  if (fromUrl.access_token && acceptsUrlToken()) {
    token = fromUrl.access_token;
    tokenIsNew = true;
    write(localStorage, 'base44_access_token', token);
    write(sessionStorage, LOGIN_PENDING_KEY, null);
  } else {
    token = read(localStorage, 'base44_access_token') || read(localStorage, 'token');
  }

  return {
    appId,
    serverUrl,
    token,
    tokenIsNew,
    // Version des fonctions serveur : utile à l'éditeur seulement.
    functionsVersion: frameContext === 'editeur' && /^[\w.-]{1,64}$/.test(fromUrl.functions_version || '')
      ? fromUrl.functions_version
      : null,
  };
};

export const appParams = getAppParams();
