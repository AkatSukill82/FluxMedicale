import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { serverError, sessionUser } from '../../shared/auth.ts';
import { readBody } from '../../shared/input.ts';

/**
 * Le seul passage vers l'IA.
 *
 * `InvokeLLM` se paie en crédits d'intégration : appelé depuis la page, il pouvait être rejoué
 * hors de l'app, avec n'importe quelle consigne, aux frais du cabinet. Ici il faut une session
 * ouverte sur les dossiers, une consigne bornée, et rien ne part que ce que l'écran a préparé
 * (l'identité du patient est déjà retirée par src/lib/ai.js, qui note aussi chaque envoi).
 */

const MAX_PROMPT = 60_000;
const MAX_SCHEMA = 8_000;
const MAX_FILES = 10;
const LINK = /^https:\/\/\S+$/i;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });

/** Schéma de réponse attendu, relu ici : c'est un objet, jamais autre chose. */
function schemaOf(value: unknown): Row | null | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  if (value.length > MAX_SCHEMA) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);

    const body = await readBody(req, 200_000);
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) return bad('La demande est vide.');
    if (prompt.length > MAX_PROMPT) return bad('Le texte envoyé est trop long.');

    const schema = schemaOf(body.schemaJson);
    if (schema === null) return bad('Format de réponse invalide.');

    const files = (Array.isArray(body.fileUrls) ? body.fileUrls : [])
      .filter((url: unknown): url is string => typeof url === 'string' && LINK.test(url));
    if (files.length > MAX_FILES) return bad('Trop de fichiers joints.');

    const answer = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      ...(schema && { response_json_schema: schema }),
      ...(files.length > 0 && { file_urls: files }),
    });
    return Response.json({ answer });
  } catch (error) {
    return serverError('aiAsk', error);
  }
}