import { nameOf } from './names.ts';

/** Ce que partagent les pages ouvertes au patient sans connexion : son code, sa date de naissance, et le même refus. */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Un refus met toujours ce temps : sa durée ne dit pas si le code existe. */
const REFUSAL_MS = 800;

export const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const birthDateOf = (patient?: Row): string => String(patient?.birthDate || '').slice(0, 10);

/** Comparaison à temps constant : ne renseigne pas sur la position d'un écart. */
export function isSame(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** Nom d'un compte montré au patient. Sans nom, Base44 y met parfois l'adresse e-mail : elle ne sort jamais. */
export const nameShown = (name?: string | null): string => (String(name || '').includes('@') ? '' : String(name || ''));

/** Qui est responsable des réponses : le cabinet, ou le médecin qui garde seul ce dossier. */
export async function responsibleName(db: Row, home: string): Promise<string> {
  const cabinet = await db.Cabinet.get(home).catch(() => null);
  return cabinet?.nom || nameShown(nameOf(await db.User.get(home).catch(() => null)));
}

export async function refuseSlowly(startedAt: number, error: string): Promise<Response> {
  await new Promise((done) => { setTimeout(done, Math.max(0, startedAt + REFUSAL_MS - Date.now())); });
  return Response.json({ error }, { status: 403 });
}

/** Dossier réuni avec un autre, ou patient décédé : plus rien ne s'échange avec lui. */
export const fusedOrGone = (patient: Row): boolean => !!patient.fusionne_dans || patient.statut === 'Décédé';
