import { notifyPerson } from './notify.ts';

/**
 * L'accès aux dossiers, ouvert par le serveur seul.
 *
 * Base44 ouvre une session avec le mot de passe et ne connaît pas notre second code. Les règles de chaque
 * entité exigent donc `acces_dossiers: ouvert` sur le compte, un champ que personne ne peut écrire : seule la
 * fonction `mfa` l'ouvre, une fois le code vérifié s'il en faut un.
 *
 * Il reste ouvert tant qu'une séance valable existe : une par navigateur, 12 heures au plus. Une règle ne sait
 * pas quelle session l'appelle : pendant qu'une séance est ouverte quelque part, elle l'est pour tout le compte.
 */
export const OPEN = 'ouvert';
export const SESSION_MS = 12 * 3_600_000;
/** Une séance finie sert encore à reconnaître l'appareil. */
const KEEP_MS = 90 * 24 * 3_600_000;
const MAX_SESSIONS = 200;
/** Bien plus que les appareils d'un médecin : au-delà, la plus ancienne se ferme. */
const MAX_OPEN = 20;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
type Seance = { jeton: string; fin: string };

export const hasOpenAccess = (user: Row | null): boolean => user?.acces_dossiers === OPEN;

const iso = (ms: number): string => new Date(ms).toISOString();

const newToken = (): string => Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Le jeton vient d'un navigateur : seule sa forme exacte est acceptée. */
const isToken = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

async function printOf(kind: 'seance' | 'appareil', token: unknown): Promise<string> {
  if (!isToken(token)) return '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${kind}:${token}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const openSessions = (db: Row, userId: string): Promise<Row[]> =>
  db.AccessSession.filter({ user_id: userId, fin: { $gt: iso(Date.now()) } }, '-debut', MAX_SESSIONS);

const setAccess = (db: Row, userId: string, isOpen: boolean) => db.User.update(userId, { acces_dossiers: isOpen ? OPEN : '' });

/** Ferme l'accès s'il ne reste aucune séance. */
export async function closeIfAlone(db: Row, userId: string): Promise<boolean> {
  if ((await openSessions(db, userId)).length) return false;
  await setAccess(db, userId, false);
  // Un autre appareil a pu s'ouvrir entre les deux : il ne doit pas rester dehors.
  if (!(await openSessions(db, userId)).length) return true;
  await setAccess(db, userId, true);
  return false;
}

/** Séance encore valable de ce navigateur. Celle d'une autre personne n'est jamais trouvée. */
async function findSession(db: Row, user: Row, token: unknown): Promise<Row | null> {
  const print = await printOf('seance', token);
  if (!print) return null;
  const [session] = await db.AccessSession.filter({ user_id: user.id, empreinte: print, fin: { $gt: iso(Date.now()) } }, '-debut', 1);
  return session || null;
}

/** La séance reprise est valable : l'accès doit l'être aussi, même après une fermeture ailleurs au même instant. */
export async function resumeSession(db: Row, user: Row, token: unknown): Promise<Seance | null> {
  const session = await findSession(db, user, token);
  if (!session) return null;
  if (!hasOpenAccess(user)) await setAccess(db, user.id, true);
  return { jeton: token as string, fin: session.fin };
}

const nameOfDevice = (agent: string): string => {
  const browser = [['Edg', 'Edge'], ['Firefox', 'Firefox'], ['Chrome', 'Chrome'], ['Safari', 'Safari']].find(([mark]) => agent.includes(mark))?.[1];
  const system = [['Windows', 'Windows'], ['Android', 'Android'], ['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Mac OS', 'Mac'], ['Linux', 'Linux']].find(([mark]) => agent.includes(mark))?.[1];
  return [browser, system].filter(Boolean).join(', ');
};

/**
 * Ouvre une séance. À n'appeler qu'une fois la personne vérifiée.
 *
 * @param device  identifiant gardé par le navigateur d'une connexion à l'autre
 * @param agent   en-tête User-Agent, seulement pour nommer l'appareil dans l'avertissement
 */
export async function openSession(db: Row, user: Row, device: unknown, agent = ''): Promise<Seance> {
  const [token, appareil] = [newToken(), await printOf('appareil', device)];
  const past: Row[] = await db.AccessSession.filter({ user_id: user.id }, '-debut', MAX_SESSIONS);
  const now = Date.now();
  const fin = iso(now + SESSION_MS);
  await db.AccessSession.create({ user_id: user.id, empreinte: await printOf('seance', token), appareil, debut: iso(now), fin });
  await end(db, (await openSessions(db, user.id)).slice(MAX_OPEN));
  await setAccess(db, user.id, true);
  // Pas à la toute première : chacun serait prévenu de son propre appareil.
  if (past.length && !(appareil && past.some((session) => session.appareil === appareil))) {
    const name = nameOfDevice(agent);
    await notifyPerson(db, user.email, {
      title: 'Nouvel appareil connecté',
      message: `FluxMed vient d'être ouvert avec votre compte sur un nouvel appareil${name ? ` (${name})` : ''}. Si ce n'est pas vous, changez votre mot de passe et prévenez l'administrateur.`,
      link: 'Securite',
    });
  }
  return { jeton: token, fin };
}

const end = async (db: Row, sessions: Row[]) => {
  for (const { id } of sessions) await db.AccessSession.update(id, { fin: iso(Date.now()) });
};

/**
 * Déconnexion : ferme ce navigateur, et l'accès si c'était le dernier. Plusieurs onglets ouverts au même instant
 * ont pu y laisser plusieurs séances : elles portent toutes le même appareil.
 */
export async function closeSession(db: Row, user: Row, token: unknown, device: unknown): Promise<void> {
  const [print, appareil] = [await printOf('seance', token), await printOf('appareil', device)];
  await end(db, (await openSessions(db, user.id)).filter((session) => (print && session.empreinte === print) || (appareil && session.appareil === appareil)));
  await closeIfAlone(db, user.id);
}

/** Le code vient de changer : les autres navigateurs devront donner le nouveau. */
export async function closeOtherSessions(db: Row, user: Row, token: unknown): Promise<void> {
  const print = await printOf('seance', token);
  await end(db, (await openSessions(db, user.id)).filter((session) => session.empreinte !== print));
}

/** Passage horaire : ferme les accès dont toutes les séances sont finies, et oublie les vieux appareils. */
export async function closeExpired(db: Row): Promise<number> {
  let closed = 0;
  for (const user of await db.User.filter({ acces_dossiers: OPEN }, 'email', 1000)) {
    if (await closeIfAlone(db, user.id)) closed += 1;
  }
  const old = await db.AccessSession.filter({ fin: { $lt: iso(Date.now() - KEEP_MS) } }, 'debut', 500);
  for (const { id } of old) await db.AccessSession.delete(id);
  return closed;
}
