import { practiceStamp } from './practice.ts';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/**
 * Compte ce qu'une personne a demandé en 24 heures, avant de lui répondre. Une seule ligne au registre par jour :
 * elle sert à la fois de trace et de plafond.
 *
 * @param action  ligne du registre, réservée au serveur (« SERVER_… »)
 * @param unit    nom du compteur dans cette ligne
 * @returns faux au-delà du plafond
 */
export async function countToday(db: Row, user: Row, { action, unit, added, max }: { action: string; unit: string; added: number; max: number }): Promise<boolean> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const lines = await db.AuditLog.filter({ user_email: user.email, action, timestamp: { $gte: since } }, 'timestamp', 50);
    const counts: number[] = lines.map((line: { details: string }) => JSON.parse(line.details)[unit]);
    if (counts.reduce((sum, count) => sum + count, added) > max) return false;
    if (!lines.length) {
      await db.AuditLog.create({
        cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, action, target_entity: 'Patient',
        details: JSON.stringify({ [unit]: added }), timestamp: new Date().toISOString(),
      });
      return true;
    }
    // Un autre appel du même instant a peut-être déjà changé le compte : on le relit alors.
    const { updated } = await db.AuditLog.updateMany({ id: lines[0].id, details: lines[0].details }, { $set: { details: JSON.stringify({ [unit]: counts[0] + added }) } });
    if (updated) return true;
  }
  return false;
}
