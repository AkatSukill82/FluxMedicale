/**
 * Questionnaires remplis par le patient avant la visite : ce que le serveur accepte, et combien de temps.
 *
 * Les questions et leurs textes sont dans src/data/questionnaires.js ; un essai vérifie que
 * les deux listes concordent. Un nombre est une longueur maximale, une liste les choix permis.
 */
const TEXT = 200;
const LONG = 1000;

export const QUESTIONNAIRES: Record<string, Record<string, number | string[]>> = {
  avant_visite: { motif: LONG, depuis: TEXT, changement: LONG, medicaments: LONG, allergies: LONG, autre: LONG },
  premiere_visite: {
    maladies: LONG, operations: LONG, medicaments: LONG, allergies: LONG,
    tabac: ['jamais', 'avant', 'oui'], alcool: ['non', 'parfois', 'semaine', 'jour'],
    famille: LONG, contact: TEXT,
  },
  sport: {
    sport: TEXT, frequence: TEXT, effort: ['oui', 'non', 'inconnu'], effort_detail: LONG,
    blessures: LONG, coeur_famille: LONG, materiel: TEXT,
  },
};

export const REQUIRED: Record<string, string[]> = { avant_visite: ['motif'], premiere_visite: [], sport: ['sport'] };

export const LANGUAGES = ['fr', 'nl', 'en'];

/** Validité d'un code. */
export const VALID_MS = 2 * 3_600_000;
/** Le patient qui a commencé à temps peut encore envoyer ses réponses pendant ce délai. */
export const GRACE_MS = 3_600_000;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Dernier instant où ce questionnaire peut encore servir. */
export const endOf = (questionnaire: Row): number =>
  Date.parse(questionnaire.expires_at) + (questionnaire.opened_at ? GRACE_MS : 0);

/** Texte simple : ni caractère de commande, ni caractère invisible qui changerait le sens de lecture. */
export const plainText = (value: string): string =>
  value.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/[^\P{C}\n]/gu, '').trim();

/** Réponses à enregistrer, ou `null` si elles ne correspondent pas aux questions posées. */
export function readAnswers(kind: string, given: unknown): { id: string; value: string }[] | null {
  if (!given || typeof given !== 'object' || Array.isArray(given)) return null;
  const fields = QUESTIONNAIRES[kind];
  const raw = given as Record<string, unknown>;
  if (Object.keys(raw).some((id) => !Object.hasOwn(fields, id))) return null;

  const answers: { id: string; value: string }[] = [];
  for (const [id, rule] of Object.entries(fields)) {
    if (!Object.hasOwn(raw, id)) continue;
    if (typeof raw[id] !== 'string') return null;
    const value = plainText(raw[id] as string);
    if (!value) continue;
    if (Array.isArray(rule) ? !rule.includes(value) : value.length > rule) return null;
    answers.push({ id, value });
  }
  const isComplete = REQUIRED[kind].every((id) => answers.some((answer) => answer.id === id));
  return answers.length && isComplete ? answers : null;
}

/** Efface les questionnaires jamais remplis, et l'empreinte des codes qui ont servi. */
export async function purgeQuestionnaires(db: Row): Promise<number> {
  const now = Date.now();
  const past = { expires_at: { $lt: new Date(now).toISOString() } };
  const unused = (await db.VisitQuestionnaire.filter({ status: { $in: ['en_attente', 'annule'] }, ...past }, 'created_date', 500))
    .filter((questionnaire: Row) => endOf(questionnaire) < now);
  for (const { id } of unused) await db.VisitQuestionnaire.delete(id);

  const used = (await db.VisitQuestionnaire.filter({ status: 'rempli', code_hash: { $nin: [null, ''] }, ...past }, 'created_date', 500))
    .filter((questionnaire: Row) => endOf(questionnaire) < now);
  for (const { id } of used) await db.VisitQuestionnaire.update(id, { code_hash: '', submission_ref: '' });
  return unused.length;
}
