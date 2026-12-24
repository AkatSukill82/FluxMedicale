import { notifyAdmins } from './notify.ts';

/**
 * Surveille les rappels automatiques : une tâche arrêtée ne prévient personne d'elle-même.
 * Chaque passage réussi est noté ; l'application compare cette heure à maintenant.
 */
const HOUR = 3_600_000;
const NAME = 'notificationScheduler';
/** Les rappels passent toutes les heures : au troisième passage manqué, ils sont dits arrêtés. */
const LATE_AFTER = 3 * HOUR;

// deno-lint-ignore no-explicit-any
type Db = Record<string, any>;

const find = async (db: Db) => (await db.AutomationRun.filter({ name: NAME }, 'created_date', 1))[0];

export async function markRemindersDone(db: Db): Promise<void> {
  const now = new Date().toISOString();
  const run = await find(db);
  if (run) await db.AutomationRun.update(run.id, { last_success_at: now });
  else await db.AutomationRun.create({ name: NAME, watched_since: now, last_success_at: now });
}

/**
 * Dernier passage des rappels. En retard, l'administrateur est prévenu une fois par arrêt.
 * Une tâche qui n'a jamais tourné compte aussi : la surveillance commence à la première question.
 */
export async function checkReminders(db: Db): Promise<{ lastSuccessAt: string | null; isLate: boolean }> {
  const run = await find(db) || await db.AutomationRun.create({ name: NAME, watched_since: new Date().toISOString() });
  const since = run.last_success_at || run.watched_since;
  const isLate = Date.now() - Date.parse(since) > LATE_AFTER;
  if (isLate && !(run.alerted_at > since)) {
    // Noté d'abord : deux appareils au même instant ne préviennent pas deux fois.
    await db.AutomationRun.update(run.id, { alerted_at: new Date().toISOString() });
    await notifyAdmins(db, {
      title: 'Les rappels automatiques sont arrêtés',
      message: 'Ordonnances à renouveler, labos non lus, vaccins et rendez-vous du lendemain ne sont plus signalés.',
      link: 'Services',
    });
  }
  return { lastSuccessAt: run.last_success_at || null, isLate };
}
