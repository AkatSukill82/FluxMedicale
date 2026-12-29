// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Ce qui part vers l'IA : un texte sans identité, un fichier (photo, voix, scan), ou l'écoute de toute la visite. */
export type AiUse = 'texte' | 'fichier' | 'ecoute';
export const isAiUse = (value: unknown): value is AiUse => ['texte', 'fichier', 'ecoute'].includes(value as string);

/** Réglage du cabinet dont dépend chaque usage. */
export const SETTING: Record<AiUse, string> = { texte: 'ai_text_enabled', fichier: 'ai_media_enabled', ecoute: 'ai_media_enabled' };

/**
 * Pourquoi rien de ce patient ne part vers l'IA, ou null. Une réponse qui manque vaut refus.
 * Mêmes règles que src/lib/patientChoices.js ; tests/unit/aiConsent.test.js compare les deux.
 */
export function aiRefusal(patient: Row, use: AiUse): string | null {
  if (patient.processing_restricted) return "Le patient a demandé de limiter l'usage de son dossier. Il sert aux soins uniquement.";
  if ((patient.objections || []).some((o: Row) => o.subject === 'Intelligence artificielle')) return "Le patient s'est opposé à cet usage de ses données (intelligence artificielle).";
  const consent = patient.gdpr_consent;
  if (!consent || consent.revoked) return NO_CONSENT[use];
  const field = { texte: 'ai_text_consent', fichier: 'ai_media_consent', ecoute: 'ai_listening_consent' }[use];
  return consent[field] === true ? null : NO_CONSENT[use];
}

const NO_CONSENT: Record<AiUse, string> = {
  texte: "Le patient n'a pas donné son accord pour l'IA sur du texte (fiche administrative, accords du patient).",
  fichier: "Le patient n'a pas donné son accord pour l'IA sur photo ou voix (fiche administrative, accords du patient).",
  ecoute: "Le patient n'a pas donné son accord pour l'écoute de la consultation (fiche administrative, accords du patient).",
};
