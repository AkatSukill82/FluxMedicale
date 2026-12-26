import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { serverError, sessionUser } from '../../shared/auth.ts';
import { readBody } from '../../shared/input.ts';

/**
 * Liste officielle des médicaments du jour, si elle est plus récente que celle de l'app.
 *
 * GitHub la met à jour sur `main` chaque jour à 5h et à 10h (.github/workflows/liste-sam.yml). La lire là
 * évite d'attendre une publication de l'app. Rien du cabinet ni des patients n'est envoyé.
 */
const LATEST = 'https://raw.githubusercontent.com/AkatSukill82/FluxMedicale/main/src/data/sam/medicaments.json';
const KEEP_MS = 30 * 60_000;
/** Liste illisible : nouvel essai plus tôt. */
const RETRY_MS = 60_000;
const TIMEOUT_MS = 15_000;

type List = { date: string; version: number; products: unknown[] };
let kept: { until: number; list: List | null } | null = null;
let reading: Promise<List | null> | null = null;

async function read(): Promise<List | null> {
  let list: List | null = null;
  try {
    const response = await fetch(LATEST, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const found = await response.json();
    if (!Number.isInteger(found?.version) || !Array.isArray(found.products)) throw new Error('format');
    list = found;
  } catch (error) {
    console.error('Liste SAM du jour illisible:', (error as Error)?.message);
  }
  // Une panne ne fait pas oublier la dernière liste lue.
  kept = { until: Date.now() + (list ? KEEP_MS : RETRY_MS), list: list ?? kept?.list ?? null };
  return kept.list;
}

/** Plusieurs personnes à la fois : une seule lecture. */
const latest = async () => {
  if (kept && Date.now() < kept.until) return kept.list;
  reading ??= read().finally(() => { reading = null; });
  return await reading;
};

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    if (!await sessionUser(base44)) return Response.json({ error: 'Non autorisé' }, { status: 401 });
    const { version } = await readBody(req);
    const list = await latest();
    return Response.json({ list: list && list.version > Number(version) ? list : null, isReachable: !!list });
  } catch (error) {
    return serverError('samList', error);
  }
}
