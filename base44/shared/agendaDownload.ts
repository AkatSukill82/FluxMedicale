/**
 * Va chercher un agenda externe à l'adresse donnée par une personne du cabinet.
 *
 * L'adresse est un secret : qui la connaît lit l'agenda. Elle n'apparaît ni dans une erreur ni dans le
 * journal du serveur, et les erreurs du réseau, qui la répètent, ne sortent pas d'ici.
 */
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 5_000_000;
const MAX_REDIRECTS = 3;
const MAX_ADDRESS = 2000;

/**
 * Domaine public, écrit en lettres. Une adresse IP, « localhost » ou un nom de réseau interne ferait lire au
 * serveur ce qui n'est pas ouvert à tous. Un domaine public qui mènerait à une machine interne échoue aussi :
 * elle n'a pas le certificat https de ce domaine.
 */
const PUBLIC_HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z](?:[a-z0-9-]*[a-z0-9])$/;
const INTERNAL_HOST = /(?:^|\.)(?:localhost|local|localdomain|internal|intranet|private|lan|home|corp|arpa|test|example|invalid|onion|svc|consul|cluster)$/;

export type Failure = 'panne' | 'refus' | 'illisible' | 'trop_grand' | 'vide';

export class AgendaError extends Error {
  reason: Failure;

  constructor(reason: Failure) {
    super(reason);
    this.reason = reason;
  }
}

/** Adresse que le serveur accepte d'ouvrir, ou `null`. */
export function publicAddress(value: unknown, base?: string): string | null {
  if (typeof value !== 'string' || value.length > MAX_ADDRESS) return null;
  try {
    const url = new URL(value.trim().replace(/^webcals?:\/\//i, 'https://'), base);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    if (!PUBLIC_HOST.test(url.hostname) || INTERNAL_HOST.test(url.hostname)) return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

/** Laisse le reste de la réponse, sans l'attendre : l'autre serveur pourrait ne jamais finir. */
const drop = (response: Response) => { response.body?.cancel().catch(() => {}); };

async function readText(response: Response): Promise<string> {
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  // Lu par morceaux : un fichier sans fin s'arrête à la limite au lieu de remplir la mémoire.
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    bytes += chunk.byteLength;
    if (bytes > MAX_BYTES) throw new AgendaError('trop_grand');
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/** Contenu de l'agenda. Lève une `AgendaError` sans aucun morceau de l'adresse ni de la réponse. */
export async function downloadCalendar(address: string): Promise<string> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let next: string | null = publicAddress(address);
    for (let hop = 0; next && hop <= MAX_REDIRECTS; hop += 1) {
      // Une redirection se suit à la main : elle pourrait mener vers une machine interne.
      const response: Response = await fetch(next, { redirect: 'manual', signal, headers: { Accept: 'text/calendar' } });
      if (response.status >= 300 && response.status < 400) {
        drop(response);
        next = publicAddress(response.headers.get('Location'), next);
        continue;
      }
      if (!response.ok || !response.body) {
        drop(response);
        throw new AgendaError(response.status >= 400 && response.status < 500 && ![408, 425, 429].includes(response.status) ? 'refus' : 'panne');
      }
      const text = await readText(response);
      if (!/^\s*BEGIN:VCALENDAR\s/i.test(text)) throw new AgendaError('illisible');
      return text;
    }
    throw new AgendaError('refus');
  } catch (error) {
    throw error instanceof AgendaError ? error : new AgendaError('panne');
  }
}
