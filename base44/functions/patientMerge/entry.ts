import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { clientIp, forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { brusselsDate } from '../../shared/brussels.ts';
import { asId, asText, readBody } from '../../shared/input.ts';
import {
  FACTS, isSurelySame, JOINED_FIELDS, joinPatients, KIND_LABELS, kindOf, mergeRefusal, nameText, nissOf, PART_KEYS, sortLinks, twinsIn,
} from '../../shared/patientMerge.ts';
import { canOpenPatient, familyHome, NOT_MERGED, practiceStamp } from '../../shared/practice.ts';
import { batches, findAll, findAmong, updateAll } from '../../shared/records.ts';
import { ERASED, linksOf } from '../../shared/retention.ts';
import { steady } from '../../shared/steady.ts';

/**
 * Réunir deux dossiers du même patient. Réservé au médecin qui suit les deux (shared/patientMerge.ts).
 *
 * Actions :
 *  - preview : ce qui diffère, ce qui est gardé des deux, et le nombre de fiches à déplacer. N'écrit rien
 *  - merge   : complète la fiche gardée, archive l'autre, puis déplace ses fiches. À rappeler tant que `done` est
 *              faux. Après une coupure, le même appel reprend : la fiche gardée porte `fusion_avec` jusqu'au bout,
 *              et déplacer une fiche déjà déplacée ne fait rien. Avec `auto`, l'app le fait sans rien demander :
 *              seulement si nom, prénom, numéro national et adresse sont pareils, ce que le serveur revérifie
 *
 * L'autre dossier n'est pas effacé : `fusionne_dans` le retire des listes et y mène vers le dossier gardé.
 */
const STEP_MS = 15_000;
const LIMIT = 5000;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });
/** Un brouillon touché depuis moins longtemps : quelqu'un écrit peut-être encore, l'app ne réunit rien d'elle-même. */
const WRITING_MS = 12 * 3600_000;
const CHANGED = "Un de ces dossiers vient de changer. Relisez, puis recommencez.";
const FREE = { fusion_avec: { $in: [null, ''] }, partage_en_cours: { $ne: true }, ...NOT_MERGED };
/** Allergies, antécédents, traitement… : encore tels qu'on vient de les lire, sinon ce qu'un collègue ajoute à l'instant serait perdu. */
const asRead = (patient: Row): Row => Object.fromEntries(JOINED_FIELDS.map((field) => [field, patient[field] || { $in: [null, ''] }]));

const familyQuery = (ids: string[]): Row => ({ $or: [{ patient_id: { $in: ids } }, { related_patient_id: { $in: ids } }] });

/** Fiches que la fiche gardée possède déjà à l'identique : elles restent dans le dossier archivé. */
async function twinsOf(db: Row, entity: string, keepId: string, otherId: string): Promise<string[]> {
  const others = await findAll(db[entity], { patient_id: otherId });
  return others.length ? twinsIn(await findAll(db[entity], { patient_id: keepId }), others).map(({ id }) => id) : [];
}

async function moveFamily(db: Row, keep: Row, otherId: string): Promise<void> {
  const { drop, move } = sortLinks(await findAll(db.FamilyLink, familyQuery([keep.id, otherId])), keep.id, otherId);
  if (drop.length) await db.FamilyLink.deleteMany({ id: { $in: drop.map(({ id }) => id) } });
  const endOf = (link: Row): string => (link.patient_id === otherId ? link.related_patient_id : link.patient_id);
  const relatives = new Map((await findAmong(db.Patient, 'id', move.map(endOf).filter(Boolean))).map((patient) => [patient.id, patient]));
  for (const link of move) {
    const relative = endOf(link) ? relatives.get(endOf(link)) || { cabinet_id: '' } : keep;
    await db.FamilyLink.update(link.id, { [link.patient_id === otherId ? 'patient_id' : 'related_patient_id']: keep.id, cabinet_id: familyHome(keep, relative) });
  }
}

async function moveRecords(db: Row, entity: string, keep: Row, otherId: string): Promise<void> {
  if (entity === 'FamilyLink') return moveFamily(db, keep, otherId);
  const twins = FACTS.includes(entity) ? await twinsOf(db, entity, keep.id, otherId) : [];
  for (const field of linksOf(entity)) {
    await updateAll(db[entity], { [field]: otherId, ...(twins.length && { id: { $nin: twins } }) }, { [field]: keep.id });
  }
}

/** Combien de fiches à déplacer, par genre, et combien y sont déjà à l'identique. */
async function countRecords(db: Row, user: Row, keepId: string, otherId: string): Promise<{ counts: { label: string; count: number }[]; same: number }> {
  const counts = new Map<string, number>();
  let same = 0;
  for (const names of batches(ERASED, 8)) {
    await Promise.all(names.map(async (entity) => {
      const [rows, twins] = await Promise.all([
        db[entity].filter({ $or: linksOf(entity).map((field) => ({ [field]: otherId })) }, 'created_date', LIMIT, 0, ['id', 'created_by_id', 'statut']),
        FACTS.includes(entity) ? twinsOf(db, entity, keepId, otherId) : [],
      ]);
      same += twins.length;
      for (const row of rows) {
        const kind = kindOf(entity, row, user);
        if (!twins.includes(row.id)) counts.set(kind, (counts.get(kind) || 0) + 1);
      }
    }));
  }
  return { counts: KIND_LABELS.filter((label) => counts.has(label)).map((label) => ({ label, count: counts.get(label)! })), same };
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (!isDoctor(user)) return forbidden();
    const db = steady(base44.asServiceRole.entities);
    const body = await readBody(req, 10_000);
    const deadline = Date.now() + STEP_MS;
    if (body.action !== 'preview' && body.action !== 'merge') return bad('Action non reconnue');
    const [keepId, otherId] = [asId(body.patient_id), asId(body.other_id)];
    if (!keepId || !otherId || keepId === otherId) return bad('Choisissez deux dossiers différents.');
    const [keep, other]: (Row | null)[] = await Promise.all([keepId, otherId].map((id) => db.Patient.get(id).catch(() => null)));
    if (!keep || !other || !canOpenPatient(user, keep) || !canOpenPatient(user, other)) return bad('Dossier introuvable', 404);

    const isStarted = keep.fusion_avec === other.id;
    // Seul un dossier déjà archivé oblige à terminer. Coupé avant, tout est revérifié et relu.
    const isArchived = other.fusionne_dans === keep.id;
    // La réponse s'était perdue : tout est déjà fait.
    if (isArchived && !isStarted) return Response.json({ done: true });
    const refusal = mergeRefusal(user, isStarted ? { ...keep, fusion_avec: '' } : keep, other, isArchived);
    if (refusal) {
      if (isStarted && !isArchived && body.action === 'merge') await db.Patient.updateMany({ id: keep.id, fusion_avec: other.id }, { $set: { fusion_avec: '', fusion_etape: 0 } });
      return bad(refusal, 409);
    }
    const [erasure] = await db.PatientErasure.filter({ patient_id: { $in: [keep.id, other.id] } }, 'created_date', 1);
    if (erasure && !isArchived) return bad("Un de ces dossiers est en cours d'effacement.", 409);

    const wanted = body.choices && typeof body.choices === 'object' ? body.choices : {};
    const choices = new Set(PART_KEYS.filter((key) => Object.hasOwn(wanted, key) && wanted[key] === 'other'));
    const { changes, differences, joined, filled } = joinPatients(keep, other, choices, brusselsDate());

    const familyLink = () => db.FamilyLink.filter({ patient_id: { $in: [keep.id, other.id] }, related_patient_id: { $in: [keep.id, other.id] } }, 'created_date', 1);
    const isAutomatic = body.auto === true;
    if (body.action === 'merge' && !isStarted) {
      if (isAutomatic) {
        const writing = { patient_id: { $in: [keep.id, other.id] }, statut: 'Brouillon', updated_date: { $gte: new Date(Date.now() - WRITING_MS).toISOString() } };
        const [[link], [draft]] = await Promise.all([familyLink(), db.Consultation.filter(writing, 'created_date', 1)]);
        if (!isSurelySame(keep, other) || link) return bad("Ces dossiers ne sont pas tout à fait pareils : comparez-les d'abord.", 409);
        if (draft) return bad('Une consultation est en cours dans un de ces dossiers.', 409);
      }
      if (differences.some(({ key }) => key === 'identifier') && !['keep', 'other'].includes(wanted.identifier)) return bad("Choisissez d'abord le bon numéro national.", 409);
    }

    if (body.action === 'preview') {
      const [{ counts, same }, [link]] = await Promise.all([
        countRecords(db, user, keep.id, other.id),
        familyLink(),
      ]);
      const show = (patient: Row) => ({ id: patient.id, name: nameText(patient), birthDate: patient.birthDate || '', niss: nissOf(patient), created_date: patient.created_date });
      return Response.json({
        keep: show(keep), other: show(other), differences, joined, filled, counts, same,
        warnings: [
          differences.some(({ key }) => key === 'identifier') && "Ces dossiers ont deux numéros nationaux valides. Regardez la carte d'identité, puis choisissez le bon.",
          differences.some(({ key }) => ['name', 'birthDate', 'gender'].includes(key)) && "L'identité n'est pas la même dans les deux dossiers. Vérifiez qu'il s'agit bien d'une seule personne.",
          link && 'Ces deux dossiers sont notés comme deux personnes de la même famille. Ce lien disparaîtra.',
        ].filter(Boolean),
      });
    }

    const journal = (action: string, details: Row) => db.AuditLog.create({
      cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, action, target_entity: 'Patient', target_id: keep.id,
      details: JSON.stringify({ autre_dossier: other.id, ...details }), timestamp: new Date().toISOString(),
    });
    if (!isArchived) {
      // En une seule écriture : la fiche gardée a les allergies de l'autre avant que celui-ci ne quitte les listes.
      const { updated } = await db.Patient.updateMany(
        { id: keep.id, ...FREE, ...(isStarted && { fusion_avec: other.id }), ...asRead(keep) }, { $set: { ...changes, fusion_avec: other.id, fusion_etape: 0 } });
      if (!updated) return bad(CHANGED, 409);
      if (!isStarted) await journal('SERVER_PATIENT_MERGE_STARTED', { champs: Object.keys(changes), pris_dans_autre: [...choices], ...(isAutomatic && { automatique: true }) });
    }
    if (!isArchived) {
      const { updated } = await db.Patient.updateMany({ id: other.id, ...FREE, ...asRead(other) }, { $set: { fusionne_dans: keep.id, fusionne_le: new Date().toISOString(), fusionne_par: user.email } });
      if (!updated) {
        // Changé ou réuni ailleurs au même instant : rien n'a été déplacé, la fiche gardée redevient ce qu'elle était.
        // Si elle a changé elle aussi, elle garde tout : une allergie en trop vaut mieux qu'une allergie perdue.
        const before = Object.fromEntries(Object.keys(changes).map((field) => [field, keep[field] ?? null]));
        const { updated: isUndone } = await db.Patient.updateMany({ id: keep.id, ...asRead({ ...keep, ...changes }) }, { $set: { ...before, fusion_avec: '' } });
        if (!isUndone) await db.Patient.update(keep.id, { fusion_avec: '' });
        return bad(CHANGED, 409);
      }
    }
    // Un dossier déjà rangé dans l'autre suit aussi.
    await updateAll(db.Patient, { fusionne_dans: other.id }, { fusionne_dans: keep.id });

    for (let step = isArchived ? keep.fusion_etape || 0 : 0; step < ERASED.length; step += 1) {
      if (Date.now() > deadline) {
        await db.Patient.update(keep.id, { fusion_etape: step });
        return Response.json({ done: false, step, total: ERASED.length });
      }
      await moveRecords(db, ERASED[step], keep, other.id);
    }

    await journal('SERVER_PATIENTS_MERGED', {});
    await db.DataAccessLog.bulkCreate([keep.id, other.id].map((id, i) => ({
      cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, patient_id: id, action: 'UPDATE', resource_type: 'Réunion de deux dossiers', resource_id: [other.id, keep.id][i],
      timestamp: new Date().toISOString(), justification: '', data_fields_accessed: [], ip_address: clientIp(req), user_agent: asText(req.headers.get('user-agent'), 300),
    })));
    // En dernier : tant que cette marque reste, l'écran propose de terminer.
    await db.Patient.update(keep.id, { fusion_avec: '', fusion_etape: 0 });
    return Response.json({ done: true });
  } catch (error) {
    return serverError('patientMerge', error);
  }
}
