/**
 * Médecin assistant et maître de stage.
 *
 * Le maître de stage autorise lui-même un médecin de son cabinet à attester en son nom ; personne ne le fait pour lui.
 * L'attestation porte alors son nom et son numéro INAMI, et cite l'assistant. Les dossiers, eux, sont partagés parce
 * qu'ils travaillent dans le même cabinet : ce lien n'en ouvre aucun.
 *
 * Le lien est recopié dans le compte de l'assistant (`maitre_stage_id`, `maitre_stage_lien`), que les règles des
 * factures lisent. Il prend fin avec un départ ou un changement de rôle.
 */
import { isDoctor } from './auth.ts';
import { isMember } from './practice.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const ended = (by: string) => ({ statut: 'retiree', fin: new Date().toISOString(), retire_par: by });
const areColleagues = (one: Row | null, other: Row | null): boolean =>
  !!one && !!other && isDoctor(one) && isDoctor(other) && isMember(one) && isMember(other) && one.cabinet_id === other.cabinet_id;

const activeLinks = (db: Db, query: Row): Promise<Row[]> => db.Internship.filter({ ...query, statut: 'active' }, 'debut', 200);

/** Maître de stage de ce médecin, s'ils travaillent toujours ensemble. */
export async function supervisorOf(db: Db, trainee: Row): Promise<Row | null> {
  const [link] = await activeLinks(db, { assistant_id: trainee.id, cabinet_id: trainee.cabinet_id });
  const supervisor = link ? await db.User.get(link.maitre_id).catch(() => null) : null;
  return areColleagues(supervisor, trainee) ? supervisor : null;
}

/** Assistants de ces médecins, avec le début de leur lien. */
export async function traineesOf(db: Db, supervisorIds: string[]): Promise<{ person: Row; supervisorId: string; since: string }[]> {
  if (!supervisorIds.length) return [];
  const links = await activeLinks(db, { maitre_id: { $in: supervisorIds } });
  if (!links.length) return [];
  const people: Row[] = await db.User.filter({ id: { $in: [...new Set(links.flatMap((link) => [link.assistant_id, link.maitre_id]))] } }, 'full_name', 400);
  const find = (id: string) => people.find((person) => person.id === id) || null;
  return links.filter((link) => areColleagues(find(link.assistant_id), find(link.maitre_id)))
    .map((link) => ({ person: find(link.assistant_id)!, supervisorId: link.maitre_id, since: link.debut }));
}

/**
 * L'assistant cité sur une attestation, s'il l'était bien ce jour-là : un stage terminé depuis ne l'efface pas.
 *
 * @returns {(supervisorId, traineeId, day) => Row | null}
 */
export async function traineeOnDay(db: Db, supervisorIds: string[]): Promise<(supervisorId: string, traineeId: string, day: string) => Row | null> {
  const links: Row[] = supervisorIds.length ? await db.Internship.filter({ maitre_id: { $in: supervisorIds } }, 'debut', 1000) : [];
  const people: Row[] = links.length ? await db.User.filter({ id: { $in: [...new Set(links.map((link) => link.assistant_id))] } }, 'full_name', 1000) : [];
  return (supervisorId, traineeId, day) => {
    const wasLinked = links.some((link) => link.maitre_id === supervisorId && link.assistant_id === traineeId
      && link.debut.slice(0, 10) <= day && (!link.fin || link.fin.slice(0, 10) >= day));
    return (wasLinked && people.find(({ id }) => id === traineeId)) || null;
  };
}

async function refreshAccount(db: Db, traineeId: string): Promise<void> {
  const trainee = await db.User.get(traineeId).catch(() => null);
  if (!trainee) return;
  const supervisor = await supervisorOf(db, trainee);
  await db.User.update(traineeId, { maitre_stage_id: supervisor?.id || '', maitre_stage_lien: supervisor ? 'oui' : '' });
}

export async function setTrainee(db: Db, supervisor: Row, trainee: Row, isOn: boolean): Promise<void> {
  const links = await activeLinks(db, { assistant_id: trainee.id, maitre_id: supervisor.id });
  if (!isOn) for (const link of links) await db.Internship.update(link.id, ended(supervisor.email));
  else if (!links.some((link) => link.cabinet_id === supervisor.cabinet_id)) {
    await db.Internship.create({
      cabinet_id: supervisor.cabinet_id, maitre_id: supervisor.id, maitre_email: supervisor.email,
      assistant_id: trainee.id, assistant_email: trainee.email, statut: 'active', debut: new Date().toISOString(),
    });
  }
  await refreshAccount(db, trainee.id);
}

/** Qui quitte le cabinet, ou change de rôle, n'a plus ni assistant ni maître de stage. */
export async function endInternships(db: Db, person: Row, by: string): Promise<void> {
  const links = await activeLinks(db, { $or: [{ maitre_id: person.id }, { assistant_id: person.id }] });
  for (const link of links) await db.Internship.update(link.id, ended(by));
  for (const id of new Set(links.map((link) => link.assistant_id))) await refreshAccount(db, id);
}

/** Ce que l'attestation d'un assistant dit de lui et de son maître de stage. Vide : le médecin l'a faite lui-même. */
export const internshipFields = (supervisor: Row | null, trainee: Row | null): Row => ({
  stagiaire_id: trainee?.id || '', stagiaire_email: trainee?.email || '', stagiaire_nom: trainee?.full_name || trainee?.email || '', stagiaire_nihii: trainee?.numero_inami || '',
  maitre_stage_email: trainee ? supervisor?.email || '' : '', maitre_stage_nom: trainee ? supervisor?.full_name || supervisor?.email || '' : '', maitre_stage_nihii: trainee ? supervisor?.numero_inami || '' : '',
});
