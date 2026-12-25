import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { serverError, signedInUser } from '../../shared/auth.ts';
import { checkReminders } from '../../shared/automation.ts';
import { readStatus, SOURCE, type Status } from '../../shared/ehealthStatus.ts';

/**
 * Les services eHealth et MyCareNet fonctionnent-ils, et les rappels du cabinet passent-ils ?
 * Pour toute personne connectée.
 *
 * Rien du cabinet ni des patients n'est envoyé : seules des pages publiques du site officiel sont
 * demandées. Elles sont gardées quelques minutes, pour ne pas charger ce site.
 */

const KEEP_MS = 5 * 60_000;
/** Page illisible : nouvel essai plus tôt. */
const RETRY_MS = 60_000;
const TIMEOUT_MS = 8000;
const PAGES = { dashboard: '/fr/dashboard', home: '/fr', incidents: '/fr/incidents', works: '/fr/interventions' };
type Pages = Record<keyof typeof PAGES, string | null>;

let kept: { until: number; status: Status & { checkedAt: string } } | null = null;
let reading: Promise<Status & { checkedAt: string }> | null = null;

async function read(path: string): Promise<string | null> {
  try {
    const response = await fetch(SOURCE + path, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'text/html' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } catch (error) {
    console.error(`eHealth Status ${path} illisible:`, (error as Error)?.message);
    return null;
  }
}

async function look() {
  const pages = Object.fromEntries(await Promise.all(
    Object.entries(PAGES).map(async ([name, path]) => [name, await read(path)]),
  )) as Pages;
  const status = { ...readStatus(pages), checkedAt: new Date().toISOString() };
  const isComplete = Object.values(pages).every((page) => page !== null);
  kept = { until: Date.now() + (isComplete ? KEEP_MS : RETRY_MS), status };
  return status;
}

/** Plusieurs personnes à la fois : une seule lecture du site officiel. */
const official = async () => {
  if (kept && Date.now() < kept.until) return kept.status;
  reading ??= look().finally(() => { reading = null; });
  return await reading;
};

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    if (!await signedInUser(base44)) return Response.json({ error: 'Non autorisé' }, { status: 401 });
    const [status, reminders] = await Promise.all([
      official(),
      checkReminders(base44.asServiceRole.entities).catch((error) => {
        console.error('Passage des rappels illisible:', error?.message);
        return null;
      }),
    ]);
    return Response.json({ ...status, reminders });
  } catch (error) {
    return serverError('serviceStatus', error);
  }
}
