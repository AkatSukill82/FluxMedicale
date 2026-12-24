/**
 * Dialogue avec le « lecteur eID » de FluxMed, le petit programme Windows qui voit
 * une carte entrer dans le lecteur (sources : tools/lecteur-eid).
 *
 * Tout reste sur ce poste : le programme n'écoute que 127.0.0.1 et ne répond qu'au site
 * autorisé par la personne devant l'écran. Tant que la lecture automatique n'est pas
 * activée ici, FluxMed ne l'interroge jamais.
 */
import { useSyncExternalStore } from 'react';

const BASE = 'http://127.0.0.1:21964';
export const HELPER_DOWNLOAD = '/telechargements/FluxMed-Lecteur-eID.exe';
const ENABLED_KEY = 'fluxmed_eid_auto';

export const isWindows = () => /Windows/i.test(navigator.userAgent);

const REASONS = {
  AUTRE_CARTE: "Cette carte n'est pas une carte d'identité belge.",
  SANS_CARTE: 'Aucune carte dans le lecteur : insérez-la, puce vers le lecteur.',
  ILLISIBLE: "La carte n'a pas pu être lue. Retirez-la, puis remettez-la.",
};

export class HelperError extends Error {
  /** @param {'ABSENT'|'REFUSE'|'AUTRE_CARTE'|'SANS_CARTE'|'ILLISIBLE'} code */
  constructor(code) {
    super(REASONS[code] || "Le programme de lecture ne répond pas sur ce poste.");
    this.name = 'HelperError';
    this.code = code;
  }
}

async function call(path, { method = 'GET', signal } = {}) {
  let response;
  try {
    response = await fetch(BASE + path, { method, signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new HelperError('ABSENT');
  }
  const answer = await response.json().catch(() => ({}));
  if (response.status === 403) throw new HelperError('REFUSE');
  if (answer.etat === 'erreur') throw new HelperError(answer.raison);
  return answer;
}

/** Attend qu'une carte soit insérée. Renvoie null si rien n'est venu (environ 25 secondes). */
export const waitForCard = async (signal) => (await call('/carte', { signal })).carte || null;

/** Lit la carte déjà dans le lecteur. */
export const readInsertedCard = async () => (await call('/lire', { method: 'POST' })).carte;

// --- État partagé par l'accueil, le bouton de lecture et le menu ---------------

/** off : pas activée ici ; waiting : prête ; reading ; absent : programme fermé ; refused : site non autorisé */
let status = null;
const listeners = new Set();

export const isAutoReadEnabled = () => {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
};

const currentStatus = () => {
  status ??= isAutoReadEnabled() ? 'waiting' : 'off';
  return status;
};

export function setAutoReadStatus(next) {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
}

export const useAutoReadStatus = () => useSyncExternalStore(
  (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  currentStatus,
);

/** Fait apparaître la question « Autoriser ce site ? » dans Windows, puis active la lecture ici. */
export async function enableAutoRead() {
  const { autorise } = await call('/autoriser', { method: 'POST' });
  if (!autorise) throw new HelperError('REFUSE');
  localStorage.setItem(ENABLED_KEY, 'true');
  setAutoReadStatus('waiting');
}

export function disableAutoRead() {
  localStorage.removeItem(ENABLED_KEY);
  setAutoReadStatus('off');
}
