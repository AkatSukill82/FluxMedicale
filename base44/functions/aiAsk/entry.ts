import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { aiRefusal, isAiUse, SETTING } from '../../shared/aiConsent.ts';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { featureEnabled } from '../../shared/features.ts';
import { asId, readBody } from '../../shared/input.ts';
import { countToday } from '../../shared/quota.ts';

/**
 * Le seul passage vers l'IA.
 *
 * `InvokeLLM` se paie en crédits et fait sortir un texte du dossier. Le serveur vérifie donc lui-même ce que
 * l'écran a déjà vérifié : un médecin, le service allumé par le cabinet, un dossier qu'il peut lire et l'accord
 * du patient. L'identité est retirée par src/lib/ai.js, qui note aussi chaque envoi.
 */
const MAX_PROMPT = 60_000;
const MAX_SCHEMA = 8_000;
const MAX_FILES = 10;
/** Bien plus qu'une journée de consultations : au-delà, un compte volé dépenserait les crédits du cabinet. */
const MAX_PER_DAY = 300;
const LINK = /^https:\/\/\S+$/i;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });

/** Schéma de réponse attendu, relu ici : un objet, `undefined` s'il n'y en a pas, null s'il est illisible. */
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
    if (!isDoctor(user)) return forbidden();

    const { use, patient_id: patientId, prompt: asked, schemaJson, fileUrls } = await readBody(req, 200_000);
    const prompt = typeof asked === 'string' ? asked.trim() : '';
    if (!prompt) return bad('La demande est vide.');
    if (prompt.length > MAX_PROMPT) return bad('Le texte envoyé est trop long.');
    const schema = schemaOf(schemaJson);
    if (schema === null) return bad('Format de réponse invalide.');
    const files = Array.isArray(fileUrls) ? fileUrls : [];
    if (files.length > MAX_FILES) return bad('Trop de fichiers joints.');
    // Un fichier porte l'identité du patient : il ne passe pas sous l'accord donné pour du texte.
    if (!isAiUse(use) || (use === 'texte') !== (files.length === 0) || !files.every((url) => typeof url === 'string' && LINK.test(url))) return bad('Demande incomplète');

    if (!await featureEnabled(base44, SETTING[use])) return bad("Ce service d'IA n'est pas activé dans ce cabinet.", 403);
    const [patient] = asId(patientId) ? await base44.entities.Patient.filter({ id: asId(patientId) }) : [];
    if (!patient) return bad('Dossier introuvable', 404);
    const refusal = aiRefusal(patient, use);
    if (refusal) return bad(refusal, 403);
    if (!await countToday(base44.asServiceRole.entities, user, { action: 'SERVER_AI_CALLS', unit: 'demandes', added: 1, max: MAX_PER_DAY })) {
      return bad("Trop de demandes à l'IA aujourd'hui. Réessayez demain.", 429);
    }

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
