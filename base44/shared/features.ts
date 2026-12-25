import { practiceStamp } from './practice.ts';

/**
 * Réglages du cabinet qui autorisent un envoi vers l'extérieur.
 * Absent ou illisible vaut refus.
 */
// deno-lint-ignore no-explicit-any
export async function featureEnabled(base44: any, key: string): Promise<boolean> {
  try {
    const [config] = await base44.asServiceRole.entities.CabinetConfig.list('created_date', 1);
    return config?.[key] === true;
  } catch (error) {
    console.error('Réglages du cabinet illisibles:', (error as Error)?.message);
    return false;
  }
}

/**
 * Cette personne peut-elle envoyer ses heures à Google Agenda ? Le compte Google est commun à toute l'app :
 * il ne sert qu'au cabinet dont l'administrateur a allumé le réglage, sinon un autre y lirait des créneaux.
 */
// deno-lint-ignore no-explicit-any
export async function googleCalendarOpenTo(base44: any, person: any): Promise<boolean> {
  if (!await featureEnabled(base44, 'google_calendar_enabled')) return false;
  const db = base44.asServiceRole.entities;
  const home = practiceStamp(person).cabinet_id;
  const [config] = await db.CabinetConfig.list('created_date', 1);
  if (config.google_calendar_cabinet_id) return config.google_calendar_cabinet_id === home;
  // Allumé avant que le cabinet ne soit noté : celui de l'administrateur, s'il n'y a pas de doute.
  const homes = new Set((await db.User.filter({ role: 'admin' }, 'created_date', 100)).map((admin: never) => practiceStamp(admin).cabinet_id));
  return homes.size === 1 && homes.has(home);
}
