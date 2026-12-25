import { statusOf } from '@/lib/plainError';

/**
 * L'accès aux dossiers, vu de ce navigateur.
 *
 * Le serveur l'ouvre après le code de vérification et le ferme au départ (functions/mfa). Ici : la séance de
 * ce navigateur, et ce qui se passe quand l'accès se ferme pendant le travail. Une demande refusée attend alors
 * que `MFAGate` l'ait rouvert, puis repart : le médecin ne perd pas ce qu'il enregistrait.
 */
export const SEANCE_KEY = 'fluxmed_seance';
/** Reste sur l'ordinateur d'une connexion à l'autre : le médecin est prévenu seulement d'un nouvel appareil. */
export const DEVICE_KEY = 'fluxmed_appareil';
export const OPEN = 'ouvert';

/** Séance encore valable de ce navigateur, partagée entre ses onglets ; null sinon. */
export function readSeance() {
  try {
    const seance = JSON.parse(localStorage.getItem(SEANCE_KEY));
    return seance?.jeton && Date.parse(seance.fin) > Date.now() ? seance : null;
  } catch {
    return null;
  }
}

export function saveSeance({ jeton, fin }, enrolled) {
  try {
    localStorage.setItem(SEANCE_KEY, JSON.stringify({ jeton, fin, enrolled }));
  } catch {
    // Stockage indisponible : la séance vaudra jusqu'au prochain chargement.
  }
}

export function deviceId() {
  try {
    const known = localStorage.getItem(DEVICE_KEY);
    if (known) return known;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return '';
  }
}

/** Le serveur peut ne pas répondre : la déconnexion n'attend pas plus longtemps. */
const CLOSE_WAIT = 3_000;

/** À appeler avant d'effacer ce poste : la séance de ce navigateur se ferme, pas celle des autres. */
export async function closeSeance(invoke) {
  const seance = readSeance();
  if (!seance) return;
  const wait = new Promise((done) => { setTimeout(done, CLOSE_WAIT); });
  await Promise.race([invoke('mfa', { action: 'close', jeton: seance.jeton, appareil: deviceId() }), wait]).catch(() => {});
}

let reopen = null;
let running = null;

/** `MFAGate` dit comment rouvrir. Renvoie la fonction de désabonnement. */
export function onAccessClosed(handler) {
  reopen = handler;
  return () => { if (reopen === handler) reopen = null; };
}

/** Vrai si l'accès s'était fermé et vient d'être rouvert, au besoin après le code. */
export function ensureAccess() {
  if (!reopen) return Promise.resolve(false);
  running ??= reopen().finally(() => { running = null; });
  return running;
}

const again = (run) => async (...args) => {
  try {
    return await run(...args);
  } catch (error) {
    // Un vrai refus reste un refus : l'accès était ouvert, il n'y a rien à refaire.
    if (statusOf(error) !== 403 || !(await ensureAccess().catch(() => false))) throw error;
    return run(...args);
  }
};

/** Toute demande refusée parce que l'accès s'est fermé repart une fois celui-ci rouvert. */
export function retryWhenReopened(client) {
  const { entities, functions } = client;
  const invoke = functions.invoke.bind(functions);
  const retried = again(invoke);
  functions.invoke = (name, data) => (name === 'mfa' ? invoke : retried)(name, data);
  client.entities = new Proxy(entities, {
    get(target, name) {
      const entity = target[name];
      if (!entity || typeof entity !== 'object') return entity;
      return Object.fromEntries(Object.entries(entity).map(([method, run]) => [method, typeof run === 'function' && method !== 'subscribe' ? again(run) : run]));
    },
  });
  return client;
}
