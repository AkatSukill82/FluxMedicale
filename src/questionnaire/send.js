import { appParams } from '@/lib/app-params';

const FUNCTIONS = `${appParams.serverUrl}/api/apps/${appParams.appId}/functions/`;
const TIMEOUT_MS = 20_000;

/**
 * Appel direct plutôt que par le SDK, qui recopie chaque demande vers la page qui contiendrait
 * FluxMed. Aucune session ni aucun cookie ne part avec les réponses.
 *
 * `name` : fonction ouverte sans connexion, celle du questionnaire ou celle des rendez-vous.
 * L'erreur porte `status` quand le serveur a répondu ; sans lui, la demande n'a peut-être pas abouti.
 */
export async function callServer(body, name = 'questionnaire') {
  // `AbortSignal.timeout` manque sur les tablettes de quelques années.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(FUNCTIONS + name, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-App-Id': String(appParams.appId) },
      body: JSON.stringify(body),
      signal: stop.signal,
    });
    if (!response.ok) throw Object.assign(new Error('Refus du serveur'), { status: response.status });
    // Le réseau d'un hôtel ou d'un hôpital répond parfois une page à la place du serveur.
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Référence d'un envoi : le même essai répété n'est enregistré qu'une fois. */
export const newReference = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('-');
