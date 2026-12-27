/**
 * Les métiers du cabinet.
 *
 * Base44 ne connaît que trois rôles. Ceux qui ne sont pas médecins partagent `user`, et `fonction` dit leur métier :
 *  - secretaire          : agenda, identité des patients, et la consultation préparée pour le médecin ;
 *  - secretaire_medicale : en plus, écrit tout le texte d'une consultation, facture et envoie aux mutuelles pour les
 *                          médecins qui l'autorisent. C'est aussi un compte d'avant ces métiers, sans `fonction` ;
 *  - infirmier           : lit le dossier, note ses soins, ses mesures et ses vaccins. Ni ordonnance, ni certificat, ni facture.
 *
 * `role` et `fonction` ne s'écrivent que par la fonction « cabinet ». La même liste existe dans src/lib/staff.js ;
 * tests/unit/staff.test.js vérifie qu'elles concordent.
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** `rights` : qui en reçoit plus a besoin de l'accord d'un médecin du cabinet. */
export const POSTS: Record<string, { role: string; fonction: string; rights: number; name: string }> = {
  admin: { role: 'admin', fonction: '', rights: 3, name: 'administrateur' },
  editor: { role: 'editor', fonction: '', rights: 2, name: 'médecin' },
  infirmier: { role: 'user', fonction: 'infirmier', rights: 1, name: 'soins infirmiers' },
  secretaire_medicale: { role: 'user', fonction: 'secretaire_medicale', rights: 0, name: 'secrétariat médical' },
  secretaire: { role: 'user', fonction: 'secretaire', rights: 0, name: 'secrétariat' },
};

/** Métier demandé, ou ''. « user » est le nom d'avant, encore présent dans d'anciennes demandes. */
export const readPost = (value: unknown): string =>
  value === 'user' ? 'secretaire_medicale' : typeof value === 'string' && Object.hasOwn(POSTS, value) ? value : '';

export const postOf = (user: Row | null): string =>
  user?.role === 'admin' || user?.role === 'editor' ? user.role : readPost(user?.fonction) || 'secretaire_medicale';

export const fieldsOf = (post: string) => ({ role: POSTS[post].role, fonction: POSTS[post].fonction });

export const givesMore = (before: string, after: string): boolean => (POSTS[readPost(after)]?.rights ?? 0) > (POSTS[readPost(before)]?.rights ?? 0);

/** Ces trois-là supposent que la personne travaille dans le cabinet : à vérifier avec `isMember`. */
export const isNurse = (user: Row | null): boolean => !!user && postOf(user) === 'infirmier';
export const isOffice = (user: Row | null): boolean => !!user && ['secretaire', 'secretaire_medicale'].includes(postOf(user));
/** Peut recevoir l'autorisation d'un médecin de facturer en son nom. */
export const mayBill = (user: Row | null): boolean => !!user && postOf(user) === 'secretaire_medicale';

/**
 * Donne aux comptes qui existent maintenant le métier choisi en les invitant. Ne change qu'un compte encore sans
 * cabinet et sans métier : le reste passe par `set_role`, avec les accords qu'il demande.
 */
export async function applyInvites(db: Row): Promise<void> {
  const invites: Row[] = await db.StaffInvite.list('created_date', 200);
  if (!invites.length) return;
  const people: Row[] = await db.User.list('email', 1000);
  for (const invite of invites) {
    const person = people.find(({ email }) => email?.toLowerCase() === invite.email);
    if (person && person.role === 'user' && !person.fonction && !person.cabinet_id && POSTS[invite.poste]?.role === 'user') {
      await db.User.update(person.id, { fonction: POSTS[invite.poste].fonction });
    }
    if (person || Date.parse(invite.created_date) < Date.now() - 90 * 86_400_000) await db.StaffInvite.delete(invite.id);
  }
}
