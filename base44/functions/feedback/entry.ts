import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { forbidden, serverError, sessionUser } from '../../shared/auth.ts';
import { readBody } from '../../shared/input.ts';

/**
 * Retours des utilisateurs : un problème ou une idée.
 *
 *  - `send` : toute personne connectée ;
 *  - `update` : l'administrateur répond et décide ;
 *  - `agent_list` et `agent_update` : l'agent IA qui travaille sur le code. Il n'a pas de compte :
 *    il présente une clé, qui n'ouvre que les retours, jamais les dossiers des patients.
 *
 * Le texte d'un retour est écrit par n'importe quel utilisateur, et l'agent le lit. L'accord de
 * l'administrateur (`valide`) ne se donne donc que depuis sa session, pour la proposition affichée
 * à l'écran (`proposal_id`), et le texte ne change plus une fois envoyé : on ne peut ni se donner
 * l'accord, ni le détourner après coup.
 *
 * Secret : FEEDBACK_AGENT_KEY, 32 caractères au moins. Absent, l'accès de l'agent est fermé.
 */

const MAX_TEXT = 2000;
const MAX_PER_DAY = 30;
const MIN_KEY = 32;
const MAX_FILES = 40;
const OPEN = ['recu', 'a_valider', 'valide'];
const VERSION = /^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/;
const FILE = /^[\w@.-]+(\/[\w@.-]+)*$/;
const IMPACTS = ['bloque', 'gene', 'detail'];
/** Un problème de ce genre peut toucher un patient ou la confidentialité : il passe devant. */
const DANGER = /(mauvais|autre) patient|allerg|\bdoses?\b|dosage|posolog|interaction|perdu|disparu|effac[eé]|confidentiel|pirat[eé]/i;

/** L'app retire déjà l'identité du patient. Les numéros sont retirés ici aussi, au cas où. */
const NUMBERS: [RegExp, string][] = [
  [/\b\d{2}[.\s-]?\d{2}[.\s-]?\d{2}[\s.-]*\d{3}[\s.-]*\d{2}\b/g, '[numéro]'],
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]'],
  [/(?<![\d.])(?:\+|00)32[\s./-]?\d(?:[\s./-]?\d){7,8}\b|(?<![\d.])0\d(?:[\s./-]?\d){7,8}\b/g, '[téléphone]'],
];

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const text = (value: unknown, max: number): string => String(value ?? '').trim().slice(0, max);
const matching = (value: unknown, pattern: RegExp): string | undefined => (typeof value === 'string' && pattern.test(value) ? value : undefined);

const priorityOf = (kind: string, impact: string | undefined, content: string): number => {
  if (kind !== 'probleme') return 3;
  if (impact === 'bloque' || DANGER.test(content)) return 1;
  return impact === 'gene' ? 2 : 3;
};

async function sameKey(given: unknown, expected: string): Promise<boolean> {
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(String(given ?? '')), digest(expected)]);
  return a.reduce((difference, byte, i) => difference | (byte ^ b[i]), 0) === 0;
}

/** Une notification manquée ne doit pas faire échouer l'envoi du retour. */
async function notify(db: Row, emails: string[], notification: Row) {
  try {
    await db.Notification.bulkCreate(emails.map((recipient_email) => ({
      type: 'general', read: false, archived: false, ...notification, recipient_email,
    })));
  } catch (error) {
    console.error('Notification du retour non créée:', (error as Error)?.message);
  }
}

const adminEmails = async (db: Row, except?: string): Promise<string[]> =>
  (await db.User.filter({ role: 'admin' }, 'created_date', 20)).map((u: Row) => u.email).filter((email: string) => email && email !== except);

const TOLD: Record<string, string> = {
  valide: 'Votre retour est accepté',
  fait: 'Votre retour est traité',
  refuse: 'Réponse à votre retour',
};

async function tellAuthor(db: Row, record: Row, by?: string) {
  if (!TOLD[record.status] || !record.author_email || record.author_email === by) return;
  const done = record.status === 'fait' && record.fixed_in ? `Disponible dès la version ${record.fixed_in}.` : '';
  await notify(db, [record.author_email], {
    title: TOLD[record.status],
    message: [record.reply, done].filter(Boolean).join(' ') || 'La modification est prévue.',
    link: 'Nouveautes',
  });
}

const TOO_MANY = 'Vous avez déjà envoyé beaucoup de retours aujourd\'hui. Réessayez demain.';

async function send(db: Row, user: Row, body: Row) {
  const content = NUMBERS.reduce((result, [pattern, label]) => result.replace(pattern, label), text(body.text, MAX_TEXT));
  if (content.length < 3) return bad('Écrivez votre retour en quelques mots.');
  if (!['probleme', 'idee'].includes(body.kind)) return bad('Dites si c\'est un problème ou une idée.');

  const today = () => db.Feedback.filter({ author_id: user.id, created_date: { $gte: new Date(Date.now() - 86_400_000).toISOString() } }, 'created_date', 500);
  if ((await today()).length >= MAX_PER_DAY) return bad(TOO_MANY, 429);

  const impact = body.kind === 'probleme' ? (IMPACTS.includes(body.impact) ? body.impact : 'gene') : undefined;
  const priority = priorityOf(body.kind, impact, content);
  const record = await db.Feedback.create({
    author_id: user.id, author_email: user.email, author_name: text(user.full_name, 120),
    kind: body.kind, ...(impact && { impact }), text: content, status: 'recu', priority,
    ...Object.fromEntries(Object.entries({
      page: matching(body.page, /^[A-Za-z]{1,30}(\/[a-z0-9-]{1,30})?$/),
      app_version: matching(body.app_version, VERSION),
      screen: matching(body.screen, /^\d{2,5}x\d{2,5}$/),
      browser: matching(body.browser, /^[A-Za-z]{2,20}( \d{1,4})?$/),
    }).filter(([, value]) => value)),
  });
  // Recompté après l'écriture : des envois simultanés passent tous le premier contrôle.
  const sent = (await today()).sort((a: Row, b: Row) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id)));
  const rank = sent.findIndex((row: Row) => row.id === record.id);
  if (rank >= MAX_PER_DAY) {
    await db.Feedback.delete(record.id);
    return bad(TOO_MANY, 429);
  }
  // Une seule notification par personne et par heure, sauf si le nouveau retour est plus urgent.
  const hourAgo = Date.now() - 3_600_000;
  const isTold = sent.slice(0, Math.max(rank, 0)).some((row: Row) => row.priority <= priority && Date.parse(row.created_date) > hourAgo);
  if (!isTold) await notify(db, await adminEmails(db, user.email), {
    title: priority === 1 ? 'Retour urgent' : 'Nouveau retour',
    message: content.length > 140 ? `${content.slice(0, 140)}…` : content,
    priority: priority === 1 ? 'high' : 'normal',
    link: 'Nouveautes?vue=retours',
  });
  return Response.json({ id: record.id, priority });
}

/** Valeurs communes aux deux façons de modifier un retour, déjà contrôlées. */
const changesFrom = (body: Row): Row => ({
  ...([1, 2, 3].includes(body.priority) && { priority: body.priority }),
  ...(typeof body.reply === 'string' && { reply: text(body.reply, MAX_TEXT) }),
  ...(matching(body.fixed_in, VERSION) && { fixed_in: body.fixed_in }),
});

const find = async (db: Row, id: unknown): Promise<Row | undefined> =>
  (typeof id === 'string' && id ? (await db.Feedback.filter({ id }, '-created_date', 1))[0] : undefined);

async function update(db: Row, user: Row, body: Row) {
  const record = await find(db, body.id);
  if (!record) return bad('Ce retour n\'existe plus.', 404);
  const changes = changesFrom(body);
  if (body.status !== undefined) {
    if (![...OPEN, 'fait', 'refuse'].includes(body.status)) return bad('Statut inconnu');
    changes.status = body.status;
  }
  if (changes.status === 'valide' && (record.proposal_id || '') !== (body.proposal_id || '')) {
    return bad('La proposition a changé entre-temps. Relisez-la avant de donner votre accord.', 409);
  }
  if (changes.status === 'refuse' && record.kind !== 'panne' && !(changes.reply ?? record.reply)) return bad('Expliquez en une phrase pourquoi ce n\'est pas prévu.');
  const saved = await db.Feedback.update(record.id, changes);
  if (changes.status && changes.status !== record.status) await tellAuthor(db, { ...record, ...changes }, user.email);
  return Response.json({ id: saved.id });
}

/** Ce que l'agent reçoit : de quoi travailler, sans le nom ni l'adresse de la personne. */
const forAgent = ({ id, created_date, kind, impact, text: content, page, app_version, screen, browser, status, priority, proposal, files, reply, count, last_seen }: Row) =>
  ({ id, created_date, kind, impact, text: content, page, app_version, screen, browser, status, priority, proposal, files, reply, count, last_seen });

async function agent(db: Row, body: Row) {
  const expected = secrets.get('FEEDBACK_AGENT_KEY') || '';
  if (expected.length < MIN_KEY) return bad('L\'accès de l\'agent n\'est pas configuré.', 503);
  if (!await sameKey(body.key, expected)) return bad('Non autorisé', 401);

  if (body.action === 'agent_list') {
    // Triés avant la coupe : un retour urgent ne se perd pas derrière 200 autres.
    const rows = await db.Feedback.filter({ status: { $in: OPEN } }, 'priority', 200);
    return Response.json({ items: rows.map(forAgent) });
  }

  const record = await find(db, body.id);
  if (!record) return bad('Retour introuvable', 404);
  if (!OPEN.includes(record.status)) return bad('Ce retour est déjà clos.', 409);
  const changes = changesFrom(body);
  if (body.status !== undefined) {
    // « valide » et « refuse » sont des décisions : elles restent à l'administrateur.
    if (!['a_valider', 'fait'].includes(body.status)) return forbidden('L\'agent ne peut pas prendre cette décision.');
    if (body.status === 'fait' && !changes.fixed_in) return bad('Indiquez la version qui contient la modification.');
    changes.status = body.status;
  }
  if (changes.status === 'a_valider') {
    const files = [...new Set(Array.isArray(body.files) ? body.files : [])];
    if (!text(body.proposal, MAX_TEXT)) return bad('Expliquez ce que vous proposez.');
    if (files.length > MAX_FILES || !files.every((file) => matching(file, FILE))) return bad('Liste de fichiers invalide.');
    Object.assign(changes, { proposal: text(body.proposal, MAX_TEXT), files, proposal_id: crypto.randomUUID() });
  } else if (body.proposal !== undefined || body.files !== undefined) {
    return bad('Une nouvelle proposition demande un nouvel accord.', 409);
  }
  await db.Feedback.update(record.id, changes);
  if (changes.status === 'fait') await tellAuthor(db, { ...record, ...changes });
  if (changes.status === 'a_valider') {
    await notify(db, await adminEmails(db), {
      title: 'Un retour attend votre accord', message: changes.proposal.slice(0, 200), priority: 'high', link: 'Nouveautes?vue=retours',
    });
  }
  return Response.json({ id: record.id, status: changes.status || record.status });
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const db = base44.asServiceRole.entities;
    const body = await readBody(req, 50_000);
    if (body?.action === 'agent_list' || body?.action === 'agent_update') return await agent(db, body);

    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (body?.action === 'send') return await send(db, user, body);
    if (body?.action === 'update') return user.role === 'admin' ? await update(db, user, body) : forbidden('Action réservée à l\'administrateur');
    return bad('Action inconnue');
  } catch (error) {
    return serverError('feedback', error);
  }
}
