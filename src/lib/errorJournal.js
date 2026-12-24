import { statusOf } from '@/lib/plainError';
import { APP_VERSION } from '@/lib/version';

/**
 * Note les pannes de l'app pour l'administrateur, même si le médecin n'écrit rien.
 *
 * Ce qui part : la page, l'action, le code, l'endroit du programme et la version. Jamais le texte
 * d'une erreur, qui peut contenir le nom d'un patient, ni qui était connecté. Le serveur
 * (functions/errorJournal) refuse tout ce qui sort de ces modèles.
 */

const REPEAT_AFTER = 10 * 60_000;
const MAX_PER_SESSION = 25;
/** Seules ces phrases du navigateur ne contiennent que des noms du programme. */
const SAFE_DETAILS = [
  /Cannot (?:read|set) properties of (?:undefined|null)(?: \((?:reading|setting) '[a-z_$][\w$]{0,40}'\))?/,
  /[\w$.]{1,60} is not (?:a function|defined|iterable)/,
  /Minified React error #\d{1,4}/,
];
/** Refus normaux, déjà expliqués à la personne : session finie, conflit, trop de demandes… */
const EXPECTED = [401, 404, 409, 429];

let sendNow = null;
const lastSent = new Map();
let sentCount = 0;

/** À appeler une fois, avec le client Base44 et avant qu'il soit surveillé : une panne du journal ne se note pas. */
export const connectJournal = (send) => { sendNow = send; };

/** Page ouverte, avec l'onglet mais sans le patient. */
export function currentPage({ pathname, search } = window.location) {
  const tab = new URLSearchParams(search).get('tab');
  return `${pathname.replace(/^\/+/, '') || 'Dashboard'}${tab ? `/${tab}` : ''}`;
}

export function browserName(agent = navigator.userAgent) {
  const [, name, version] = /(Edg|Firefox|Chrome|Version)\/(\d+)/.exec(agent.replace(/Chrome\/\S+ (?=.*Edg)/, '')) || [];
  return name && `${{ Edg: 'Edge', Version: 'Safari' }[name] || name} ${version}`;
}

function note(fault) {
  const key = JSON.stringify([fault.what, fault.code, fault.detail]);
  if (!sendNow || sentCount >= MAX_PER_SESSION || Date.now() - lastSent.get(key) < REPEAT_AFTER) return;
  lastSent.set(key, Date.now());
  sentCount += 1;
  sendNow({ ...fault, page: currentPage(), app_version: APP_VERSION, browser: browserName() }).catch(() => {});
}

/** « POST Invoice », « service UploadFile » ; `undefined` pour ce qui ne se note pas, comme la connexion. */
function actionOf({ method = 'get', url = '' } = {}) {
  const entity = /\/entities\/(\w+)/.exec(url)?.[1];
  if (entity) return `${method.toUpperCase()} ${entity}`;
  const service = /\/integration-endpoints\/Core\/(\w+)/.exec(url)?.[1];
  return service && `service ${service}`;
}

/** Une demande refusée ou restée sans réponse du serveur. Une coupure de connexion ne se note pas. */
export function noteFailedRequest(error, what = actionOf(error?.originalError?.config)) {
  const status = statusOf(error);
  if (!what || !status || EXPECTED.includes(status)) return;
  // Une lecture refusée est parfois normale (rôle) ; une écriture refusée ne l'est jamais.
  if (status < 500 && what.startsWith('GET ')) return;
  const { reference } = error.response?.data || error.data || {};
  note({ what, code: String(status), ...(reference && { reference }) });
}

/** Après une mise à jour, un onglet resté ouvert demande des fichiers qui n'existent plus. */
export const isOutdated = (error) => /dynamically imported module|importing a module script failed|unable to preload/i.test(error?.message || '');

/** Un écran ou un bouton qui s'arrête sur une erreur du programme. */
export function noteCrash(error) {
  if (!(error instanceof Error) || isOutdated(error) || error.name === 'Base44Error' || statusOf(error)) return;
  const detail = SAFE_DETAILS.map((pattern) => pattern.exec(error.message)?.[0]).find(Boolean);
  const place = /([\w-]{1,60}\.js:\d+:\d+)/.exec(error.stack || '')?.[1];
  note({ what: 'ecran', code: error.name, ...(detail && { detail }), ...(place && { place }) });
}

/** Erreurs que personne n'a rattrapées. Celles d'une extension du navigateur ne nous regardent pas. */
export function watchCrashes(target = window) {
  const onError = ({ error, filename }) => { if (filename?.startsWith(target.location.origin)) noteCrash(error); };
  // Un message écrit pour la personne (« new Error('…') ») n'est pas une panne ; un TypeError, si.
  const onRejection = ({ reason }) => { if (reason?.name !== 'Error') noteCrash(reason); };
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}
