import { isDoctor } from './auth.ts';
import { notifyPerson } from './notify.ts';
import { isMember, OFFICE_ENTITIES, TEAM_ENTITIES } from './practice.ts';

/**
 * Personne n'entre dans un cabinet sans l'accord d'un de ses médecins, administrateur compris.
 *
 * Deux accords peuvent manquer :
 *  - `cabinet`  : un médecin du cabinet, puisque la personne va lire ses dossiers. Inutile si c'est lui qui l'ajoute ;
 *  - `personne` : celui qu'on ajoute, s'il a déjà des dossiers à lui, quel que soit son rôle du moment. Sans cela, un administrateur les lirait
 *                 en créant un cabinet pour deux.
 * Un membre qui reçoit plus de droits passe par la même règle. Rien ne change avant le dernier accord.
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const RIGHTS: Record<string, number> = { user: 0, editor: 1, admin: 2 };
export const givesMore = (before: string, after: string): boolean => (RIGHTS[after] ?? 0) > (RIGHTS[before] ?? 0);

/** Médecins d'un cabinet, qui peuvent accepter quelqu'un. */
export const doctorsIn = async (db: Row, cabinetId: string): Promise<Row[]> =>
  (await db.User.filter({ cabinet_id: cabinetId, cabinet_membre: 'oui' }, 'email', 200)).filter(isDoctor);

const hasSome = async (db: Row, names: string[], query: Row): Promise<boolean> =>
  (await Promise.all(names.map((name) => db[name].filter(query, 'created_date', 1, 0, ['id'])))).some((found) => found.length > 0);

/** Un cabinet sans rien à lire se compose librement. */
export const hasRecords = async (db: Row, cabinetId: string): Promise<boolean> => await hasSome(db, ['Patient'], { cabinet_id: cabinetId })
  || await hasSome(db, [...TEAM_ENTITIES, ...OFFICE_ENTITIES], { cabinet_id: cabinetId });

/** Ce médecin a-t-il déjà des dossiers, des rendez-vous ou des factures qui seraient partagés avec le cabinet ? */
const bringsRecords = async (db: Row, person: Row): Promise<boolean> => {
  const own = (unshared: (string | null)[]) => ({
    $or: [{ cabinet_id: person.id }, { $and: [{ cabinet_id: { $in: unshared } }, { $or: [{ created_by_id: person.id }, { created_by: person.email }] }] }],
  });
  // '' : un patient qui refuse le partage ne suivra pas, un rendez-vous pris hors cabinet si.
  // Les rendez-vous qu'une secrétaire a encodés sont ceux d'un médecin : ils ne sont pas à elle.
  return await hasSome(db, ['Patient', 'Invoice'], own([null])) || (isDoctor(person) && await hasSome(db, ['RendezVous'], own([null, ''])));
};

/**
 * Retient les médecins du cabinet. À appeler avant tout départ : quand il n'en reste aucun, eux seuls peuvent
 * rouvrir ses dossiers. La liste est verrouillée, contrairement à `medecins`, que l'administrateur corrige.
 */
export async function rememberDoctors(db: Row, cabinet: Row): Promise<string[]> {
  const ids = (await doctorsIn(db, cabinet.id)).map(({ id }) => id).sort();
  if (!ids.length) return cabinet.medecins_connus || [];
  if (JSON.stringify(ids) !== JSON.stringify(cabinet.medecins_connus)) await db.Cabinet.update(cabinet.id, { medecins_connus: ids });
  return ids;
}

/** Cabinet d'avant cette liste, déjà vide : ses médecins sont les auteurs des dossiers, jamais celui qui demande. */
async function authorsAmong(db: Row, cabinetId: string, people: Row[], caller: Row): Promise<string[]> {
  const authors: string[] = [];
  for (const person of people.filter(({ id }) => id !== caller.id)) {
    const theirs = { $and: [{ cabinet_id: cabinetId }, { $or: [{ created_by_id: person.id }, { created_by: person.email }] }] };
    if (await hasSome(db, ['Patient'], theirs)) authors.push(person.id);
  }
  return authors;
}

/** Accords qui manquent pour chaque personne ajoutée ; null si personne ne peut rouvrir ce cabinet. */
export async function missingAgreements(db: Row, cabinet: Row, caller: Row, added: Row[]): Promise<Map<string, string[]> | null> {
  const doctors = await doctorsIn(db, cabinet.id);
  const isTheirs = doctors.some(({ id }) => id === caller.id);
  let isGuarded = doctors.length > 0;
  let returning: string[] = [];
  if (!isGuarded && added.length && await hasRecords(db, cabinet.id)) {
    const known = cabinet.medecins_connus?.length ? cabinet.medecins_connus : await authorsAmong(db, cabinet.id, added.filter(isDoctor), caller);
    returning = added.filter((person) => isDoctor(person) && known.includes(person.id)).map(({ id }) => id);
    if (!returning.length) return null;
    isGuarded = true;
  }
  const missing = new Map<string, string[]>();
  for (const person of added) {
    missing.set(person.id, [
      ...(isGuarded && !isTheirs && !returning.includes(person.id) ? ['cabinet'] : []),
      ...(person.id !== caller.id && await bringsRecords(db, person) ? ['personne'] : []),
    ]);
  }
  return missing;
}

/** Un membre reçoit plus de droits : qui doit l'accepter ? `refused` : plus aucun médecin ne le peut. */
export async function roleAgreement(db: Row, target: Row, role: string, caller: Row): Promise<'none' | 'cabinet' | 'refused'> {
  if (!isMember(target) || !givesMore(target.role, role)) return 'none';
  const doctors = await doctorsIn(db, target.cabinet_id);
  if (doctors.some(({ id }) => id === caller.id)) return 'none';
  if (doctors.some(({ id }) => id !== target.id)) return 'cabinet';
  // Seul médecin de son cabinet : il a déjà tous les dossiers.
  if (doctors.length) return 'none';
  const cabinet = await db.Cabinet.get(target.cabinet_id).catch(() => null);
  if (!cabinet || cabinet.medecins_connus?.includes(target.id)) return 'none';
  return await hasRecords(db, target.cabinet_id) ? 'refused' : 'none';
}

const ROLES: Record<string, string> = { admin: 'administrateur', editor: 'médecin', user: 'secrétariat' };
const LINK = 'ProfilMedecin?onglet=cabinet';
const nameOf = (person: Row): string => person.full_name || person.email;

/** Prévient les médecins du cabinet qu'une entrée attend leur accord. */
export async function askDoctors(db: Row, cabinet: Row, person: Row, role: string): Promise<void> {
  for (const doctor of (await doctorsIn(db, cabinet.id)).filter(({ id }) => id !== person.id)) {
    await notifyPerson(db, doctor.email, {
      title: 'Une personne attend votre accord', link: LINK,
      message: `${nameOf(person)} (${ROLES[role]}) aura accès au cabinet « ${cabinet.nom} » si un médecin accepte. Répondez dans Paramètres, onglet Cabinet.`,
    });
  }
}

/** Note la demande et prévient ceux dont on attend la réponse. */
export async function askAgreement(db: Row, cabinet: Row, person: Row, entry: { sorte: string; role: string; attend: string[] }, caller: Row): Promise<void> {
  // Demandé par un médecin du cabinet : son accord est donné. Dans un cabinet encore vide, personne ne l'a donné.
  const isTheirs = (await doctorsIn(db, cabinet.id)).some(({ id }) => id === caller.id);
  await db.CabinetEntry.create({ cabinet_id: cabinet.id, user_id: person.id, demande_par: caller.id, ...entry, accord_cabinet: isTheirs && !entry.attend.includes('cabinet') });
  if (entry.attend.includes('cabinet')) await askDoctors(db, cabinet, person, entry.role);
  if (entry.attend.includes('personne')) {
    await notifyPerson(db, person.email, {
      title: 'Un cabinet vous invite', link: LINK,
      message: `Vos dossiers seront partagés avec le cabinet « ${cabinet.nom} » si vous acceptez. Répondez dans Paramètres, onglet Cabinet.`,
    });
  }
}

/** Accord que cette personne peut donner à cette demande ; '' si aucun. Personne n'accepte pour soi au nom du cabinet. */
export const canAnswer = (user: Row, entry: Row): string => {
  if (entry.user_id === user.id) return entry.attend.includes('personne') ? 'personne' : '';
  return isDoctor(user) && isMember(user) && user.cabinet_id === entry.cabinet_id && entry.attend.includes('cabinet') ? 'cabinet' : '';
};
