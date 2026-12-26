import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { isDoctor, serverError, signedInUser } from '../../shared/auth.ts';
import { readBody } from '../../shared/input.ts';
import { notifyAdmins } from '../../shared/notify.ts';
import { isMember } from '../../shared/practice.ts';

/**
 * Pannes notées par l'application elle-même, à côté des retours des utilisateurs : l'administrateur
 * et l'agent les voient même si personne n'écrit.
 *
 * Le navigateur n'envoie aucun texte libre. Chaque champ suit un modèle fermé (page, action, code,
 * endroit du programme) et la phrase est écrite ici : ni nom de patient, ni contenu de dossier, ni
 * consigne glissée à l'agent. La personne n'est pas notée non plus.
 */

const FIELDS: Record<string, RegExp> = {
  page: /^[A-Za-z]{1,30}(\/[a-z0-9-]{1,30})?$/,
  app_version: /^\d{1,3}\.\d{1,3}(\.\d{1,3})?$/,
  browser: /^[A-Za-z]{2,20}( \d{1,4})?$/,
  // « POST Invoice », « fonction recipE », « service UploadFile » ou « ecran »
  what: /^((GET|POST|PUT|PATCH|DELETE|fonction|service) [A-Za-z][A-Za-z0-9]{1,40}|ecran)$/,
  // Statut HTTP, ou nom d'une erreur du programme
  code: /^([45]\d{2}|[A-Z][A-Za-z]{2,30}Error|Error)$/,
  detail: /^(Cannot (read|set) properties of (undefined|null)( \((reading|setting) '[a-z_$][\w$]{0,40}'\))?|[\w$.]{1,60} is not (a function|defined|iterable)|Minified React error #\d{1,4})$/,
  place: /^[\w-]{1,60}\.js:\d{1,7}:\d{1,8}$/,
  reference: /^[0-9a-f]{8}$/,
};
const REQUIRED = ['page', 'what', 'code'];
const DAY = 86_400_000;
/** Au-delà, quelque chose de général est cassé : les premières pannes suffisent à le voir. */
const MAX_NEW_PER_DAY = 40;
/** Un compte sans cabinet ne peut pas remplir la journée des autres. */
const MAX_NEW_FROM_OUTSIDE = 10;
/** Une panne si fréquente gêne tout le monde. */
const URGENT_AT = 10;
const CLOSED = ['fait', 'refuse'];

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const parts = (version: string) => version.split('.').map(Number);
const isOlder = (a: string, b: string): boolean => {
  const [left, right] = [parts(a), parts(b)];
  const i = [0, 1, 2].find((n) => (left[n] || 0) !== (right[n] || 0));
  return i !== undefined && (left[i] || 0) < (right[i] || 0);
};

const describe = ({ what, code, detail, place, reference }: Row): string => [
  what === 'ecran' ? `Un écran s'est arrêté : ${[code, detail].filter(Boolean).join(', ')}.` : `Une demande au serveur a échoué : ${what}, code ${code}.`,
  place && `Endroit : ${place}.`,
  reference && `Référence dans le journal du serveur : ${reference}.`,
].filter(Boolean).join(' ');

const bySignature = async (db: Row, signature: string): Promise<Row[]> =>
  (await db.Feedback.filter({ kind: 'panne', signature }, '-created_date', 50));

const again = (db: Row, row: Row, times = 1) => {
  const count = (row.count || 1) + times;
  return db.Feedback.update(row.id, { count, last_seen: new Date().toISOString(), ...(count >= URGENT_AT && { priority: 1 }) });
};

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await signedInUser(base44);
    if (!user) return Response.json({ error: 'Non autorisé' }, { status: 401 });
    const body = await readBody(req, 20_000);
    const fault: Row = Object.fromEntries(Object.entries(FIELDS)
      .filter(([name, pattern]) => typeof body?.[name] === 'string' && pattern.test(body[name]))
      .map(([name]) => [name, body[name]]));
    if (REQUIRED.some((name) => !fault[name])) return Response.json({ error: 'Panne illisible' }, { status: 400 });

    const db = base44.asServiceRole.entities;
    const signature = [fault.page, fault.what, fault.code, fault.detail].filter(Boolean).join(' | ');
    const known = await bySignature(db, signature);
    const open = known.find(({ status }) => !CLOSED.includes(status));
    if (open) {
      await again(db, open);
      return Response.json({ id: open.id });
    }
    // Écartée par l'administrateur, ou corrigée dans une version que cet appareil n'a pas encore.
    const [closed] = known;
    if (closed?.status === 'refuse' || (closed?.fixed_in && fault.app_version && isOlder(fault.app_version, closed.fixed_in))) {
      return Response.json({ id: closed.id });
    }

    const recent = await db.Feedback.filter({ kind: 'panne', created_date: { $gte: new Date(Date.now() - DAY).toISOString() } }, 'created_date', MAX_NEW_PER_DAY);
    if (recent.length >= (isDoctor(user) || isMember(user) ? MAX_NEW_PER_DAY : MAX_NEW_FROM_OUTSIDE)) return Response.json({ error: 'Trop de pannes différentes aujourd\'hui' }, { status: 429 });
    const { page, app_version, browser } = fault;
    const text = describe(fault);
    const created = await db.Feedback.create({
      author_id: 'app', author_name: 'FluxMed', kind: 'panne', text, page, signature,
      ...(app_version && { app_version }), ...(browser && { browser }),
      status: 'recu', priority: 2, count: 1, last_seen: new Date().toISOString(),
    });
    // La même panne arrive souvent de plusieurs appareils au même instant : la première fiche reste.
    const twins = (await bySignature(db, signature)).filter(({ status }) => !CLOSED.includes(status))
      .sort((a, b) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id)));
    if (twins[0] && twins[0].id !== created.id) {
      await db.Feedback.delete(created.id);
      await again(db, twins[0]);
      return Response.json({ id: twins[0].id });
    }
    // Un seul message par jour : la liste, elle, est complète.
    if (recent.length === 0) await notifyAdmins(db, { title: 'L\'application a noté une panne', message: text, link: 'Nouveautes?vue=retours' });
    return Response.json({ id: created.id });
  } catch (error) {
    return serverError('errorJournal', error);
  }
}
