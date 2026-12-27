/**
 * Un médecin quitte son cabinet et veut emporter les patients dont il tient le DMG.
 *
 * Il ne le fait pas seul : il le demande, et un autre administrateur répond, celui de son cabinet ou celui de FluxMed (un
 * administrateur sans cabinet). L'accord ouvre l'export PMF dans l'app, avec les seuls dossiers que ce médecin lit déjà.
 * Le cabinet garde les siens. Aucun patient n'est nommé dans la demande.
 */
import { isDoctor } from './auth.ts';
import { isMember } from './practice.ts';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export const nameOf = (person: Row): string => person.full_name || person.email;

/** Peut répondre : un administrateur de ce cabinet, ou sans cabinet. Jamais pour soi. */
export const canAnswerDeparture = (user: Row, request: Row): boolean =>
  user.role === 'admin' && request.statut === 'demandee' && request.medecin_id !== user.id && (!isMember(user) || user.cabinet_id === request.cabinet_id);

/** Administrateurs qui peuvent répondre à ce médecin. */
export async function answerers(db: Row, doctor: Row): Promise<Row[]> {
  const admins: Row[] = await db.User.filter({ role: 'admin' }, 'email', 200);
  return admins.filter((admin) => canAnswerDeparture(admin, { statut: 'demandee', medecin_id: doctor.id, cabinet_id: doctor.cabinet_id }));
}

/** Dernière demande de ce médecin dans son cabinet actuel ; null s'il n'y en a pas, ou s'il l'a retirée. */
export async function currentDeparture(db: Row, doctor: Row): Promise<Row | null> {
  if (!isDoctor(doctor) || !isMember(doctor)) return null;
  const [last] = await db.DepartureRequest.filter({ medecin_id: doctor.id, cabinet_id: doctor.cabinet_id }, '-demande_le', 1);
  return last && last.statut !== 'annulee' ? last : null;
}
