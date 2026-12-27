import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { serverError, sessionUser } from '../../shared/auth.ts';
import { asText, readBody } from '../../shared/input.ts';

/**
 * Liste officielle des médicaments du jour, ou un paragraphe du Chapitre IV, si c'est plus récent que dans l'app.
 *
 * GitHub les met à jour sur `main` chaque jour à 5h et à 10h (.github/workflows/liste-sam.yml). Les lire là
 * évite d'attendre une publication de l'app. Rien du cabinet ni des patients n'est envoyé.
 */
const FOLDER = 'https://raw.githubusercontent.com/AkatSukill82/FluxMedicale/main/src/data/sam/';
const KEEP_MS = 30 * 60_000;
/** Fichier illisible : nouvel essai plus tôt. */
const RETRY_MS = 60_000;
const TIMEOUT_MS = 15_000;

type SamFile = { date: string; version: number; [part: string]: any };
/** Les seuls fichiers lus, et la partie qui prouve qu'ils sont entiers. */
const FILES = {
  list: { name: 'medicaments.json', isWhole: (file: SamFile) => Array.isArray(file.products) },
  fr: { name: 'chapitre4.fr.json', isWhole: (file: SamFile) => !!file.paragraphs && !!file.doctors && !!file.professions },
  nl: { name: 'chapitre4.nl.json', isWhole: (file: SamFile) => !!file.paragraphs && !!file.doctors && !!file.professions },
};
type Which = keyof typeof FILES;
const kept = new Map<Which, { until: number; file: SamFile | null }>();
const reading = new Map<Which, Promise<SamFile | null>>();

async function read(which: Which): Promise<SamFile | null> {
  const { name, isWhole } = FILES[which];
  let file: SamFile | null = null;
  try {
    const response = await fetch(FOLDER + name, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const found = await response.json();
    if (!Number.isInteger(found?.version) || !isWhole(found)) throw new Error('format');
    file = found;
  } catch (error) {
    console.error('Liste SAM du jour illisible:', (error as Error)?.message);
  }
  // Une panne ne fait pas oublier le dernier fichier lu.
  const result = file ?? kept.get(which)?.file ?? null;
  kept.set(which, { until: Date.now() + (file ? KEEP_MS : RETRY_MS), file: result });
  return result;
}

/** Plusieurs personnes à la fois : une seule lecture. */
const latest = async (which: Which) => {
  const known = kept.get(which);
  if (known && Date.now() < known.until) return known.file;
  if (!reading.has(which)) reading.set(which, read(which).finally(() => reading.delete(which)));
  return await reading.get(which)!;
};

/** Un seul paragraphe, avec les médecins qu'il cite : le fichier entier est trop lourd pour l'écran. */
function onlyParagraph(file: SamFile, code: string) {
  if (!Object.hasOwn(file.paragraphs, code)) return null;
  const paragraph = file.paragraphs[code];
  const lists = [...new Set(paragraph[4].map((verse: unknown[]) => verse[10]).filter(Boolean))] as string[];
  const doctors = Object.fromEntries(lists.map((list) => [list, file.doctors[list] || []]));
  const codes = [...new Set(Object.values(doctors).flat())] as string[];
  return {
    date: file.date, version: file.version, paragraphs: { [code]: paragraph }, doctors,
    professions: Object.fromEntries(codes.map((one) => [one, file.professions[one]])),
  };
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    if (!await sessionUser(base44)) return Response.json({ error: 'Non autorisé' }, { status: 401 });
    const body = await readBody(req);
    const known = Number(body.version);
    const paragraph = asText(body.paragraph, 20);
    if (paragraph) {
      const file = await latest(body.lang === 'nl' ? 'nl' : 'fr');
      return Response.json({ file: file && file.version > known ? onlyParagraph(file, paragraph) : null, isReachable: !!file });
    }
    const list = await latest('list');
    return Response.json({ list: list && list.version > known ? list : null, isReachable: !!list });
  } catch (error) {
    return serverError('samList', error);
  }
}
