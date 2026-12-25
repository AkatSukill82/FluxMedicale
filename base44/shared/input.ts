/**
 * Ce qu'une fonction serveur accepte de recevoir.
 *
 * Tout compte, et parfois tout visiteur, peut appeler une fonction sans passer par nos écrans. Base44 range
 * les données dans une base sans SQL : l'équivalent d'une injection SQL y est un objet comme `{ "$ne": null }`
 * à la place d'un identifiant, qui transforme « cette fiche » en « n'importe laquelle ». Un tel champ est retiré
 * ici, avant que la fonction ne le voie ; chacune refuse déjà une demande incomplète.
 */
const MAX_BODY = 300_000;
const MAX_DEPTH = 30;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

// deno-lint-ignore no-explicit-any
export type Body = Record<string, any>;

const isSafeField = ([key, value]: [string, unknown], depth: number): boolean =>
  !key.startsWith('$') && !FORBIDDEN.has(key) && isSafe(value, depth);

function isSafe(value: unknown, depth: number): boolean {
  if (value === null || typeof value !== 'object') return true;
  if (depth > MAX_DEPTH) return false;
  if (Array.isArray(value)) return value.every((item) => isSafe(item, depth + 1));
  return Object.entries(value).every((field) => isSafeField(field, depth + 1));
}

/** Champs sûrs de la demande ; `{}` si elle est absente, illisible ou trop longue. */
export async function readBody(req: Request, maxLength = MAX_BODY): Promise<Body> {
  if (Number(req.headers.get('content-length')) > maxLength) return {};
  try {
    const raw = await req.text();
    if (raw.length > maxLength) return {};
    const body = JSON.parse(raw);
    return body && typeof body === 'object' && !Array.isArray(body)
      ? Object.fromEntries(Object.entries(body).filter((field) => isSafeField(field, 1))) : {};
  } catch {
    return {};
  }
}

/** Identifiant d'une fiche : un texte court, ou '' qui ne désigne rien. */
export const asId = (value: unknown): string => (typeof value === 'string' && /^[\w-]{1,64}$/.test(value) ? value : '');

/** Texte libre, borné. Un objet ou une liste donne ''. */
export const asText = (value: unknown, maxLength = 1000): string =>
  (typeof value === 'string' || typeof value === 'number' ? String(value).trim().slice(0, maxLength) : '');
