// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Prévient les administrateurs. Une notification manquée ne fait jamais échouer le reste. */
export async function notifyAdmins(db: Row, notification: { title: string; message: string; link: string }): Promise<void> {
  try {
    const admins = await db.User.filter({ role: 'admin' }, 'created_date', 20);
    await db.Notification.bulkCreate(admins.filter((u: Row) => u.email).map((u: Row) => ({
      recipient_email: u.email, type: 'general', read: false, archived: false, ...notification,
    })));
  } catch (error) {
    console.error('Administrateurs non prévenus:', (error as Error)?.message);
  }
}

/** Prévient une personne. Même règle : un échec ici n'arrête rien. */
export async function notifyPerson(db: Row, email: string, notification: { title: string; message: string; link: string }): Promise<void> {
  await db.Notification.create({ recipient_email: email, type: 'general', read: false, archived: false, ...notification })
    .catch((error: Error) => console.error('Personne non prévenue:', error?.message));
}
