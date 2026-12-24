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
