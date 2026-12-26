import { canOpenPatient } from './practice.ts';

/**
 * Complète les enregistrements écrits avant les règles d'accès actuelles.
 *
 * Un message sans `participants` n'est plus lisible que par son auteur. Une allergie
 * ou une ordonnance encodée par l'administrateur dans le dossier d'un médecin, sans
 * `dossier_medecin`, reste invisible pour ce médecin. Peut être relancé sans risque : il ne prend que ce
 * qui manque, par lots.
 */
const BATCH = 200;

const indexById = async (entity: any, ids: string[]) => {
  const unique = [...new Set(ids.filter(Boolean))];
  const found = unique.length ? await entity.filter({ id: { $in: unique } }, '-created_date', BATCH) : [];
  return new Map(found.map((r: any) => [r.id, r]));
};

export async function completeOldRecords(db: Record<string, any>) {
  let completed = 0;

  const messages = await db.InternalMessage.filter({ participants: { $exists: false } }, '-created_date', BATCH);
  const threads: Map<string, any> = await indexById(db.MessageThread, messages.map((m: any) => m.thread_id));
  for (const message of messages) {
    const participants = threads.get(message.thread_id)?.participants;
    if (!participants?.length) continue;
    await db.InternalMessage.update(message.id, { participants });
    completed += 1;
  }

  for (const name of ['Allergy', 'MedicalHistory', 'Prescription', 'EPrescription']) {
    const records = await db[name].filter({ dossier_medecin: { $exists: false } }, '-created_date', BATCH);
    const patients: Map<string, any> = await indexById(db.Patient, records.map((r: any) => r.patient_id));
    const authors: Map<string, any> = await indexById(db.User, records.filter((r: any) => typeof r.cabinet_id === 'string').map((r: any) => r.created_by_id));
    for (const record of records) {
      const patient = patients.get(record.patient_id);
      const holder = patient?.created_by;
      if (!holder) continue;
      // Une fiche qui porte déjà un cabinet date des règles actuelles : son auteur a pu y noter le patient d'un autre.
      if (typeof record.cabinet_id === 'string' && !canOpenPatient(authors.get(record.created_by_id) || null, patient)) continue;
      await db[name].update(record.id, { dossier_medecin: holder });
      completed += 1;
    }
  }
  return completed;
}
