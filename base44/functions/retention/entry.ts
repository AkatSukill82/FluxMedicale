import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { brusselsDate } from '../../shared/brussels.ts';
import { asId, readBody } from '../../shared/input.ts';
import { notifyAdmins } from '../../shared/notify.ts';
import { practiceStamp } from '../../shared/practice.ts';
import { batches } from '../../shared/records.ts';
import {
  CHILDREN, ERASED, findOldRecords, hasNewContact, heldBy, holdsPatient, KEEP_TRACES_YEARS, lastContactOf, linksOf, MAX_YEARS, MIN_YEARS, usedElsewhere, yearsBefore,
} from '../../shared/retention.ts';

/**
 * Fin de conservation des dossiers (shared/retention.ts). Réservé au médecin qui tient le dossier.
 *
 * Actions :
 *  - list  : dossiers de plus de 30 ans depuis le dernier contact, page par page ; à rappeler avec `next`
 *  - erase : efface un dossier. Le serveur recalcule le dernier contact et refuse avant 30 ans. À rappeler tant
 *            que `done` est faux : une coupure ne laisse pas un dossier à moitié effacé sans que cela se voie
 *
 * Base44 met les fiches effacées dans sa corbeille et ne permet pas d'effacer un fichier d'après son adresse :
 * l'éditeur vide la corbeille et efface les fichiers notés dans FileToErase. L'écran le dit.
 */
const STEP_MS = 15_000;
const PAGE = 100;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });

/** Adresses de fichiers dans une fiche, pièces jointes comprises. */
function filesIn(value: unknown, key = ''): string[] {
  if (typeof value === 'string') return value && /(^|_)(uri|url)$|^file_ref_/.test(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => filesIn(item, key));
  return value && typeof value === 'object' ? Object.entries(value).flatMap(([name, part]) => filesIn(part, name)) : [];
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (!isDoctor(user)) return forbidden();
    const db = base44.asServiceRole.entities;
    const body = await readBody(req, 10_000);
    const deadline = Date.now() + STEP_MS;
    const today = brusselsDate();
    // Ni nom ni donnée médicale : seulement qu'un dossier a existé, son âge et qui a décidé.
    const journal = (action: string, id: string, details: Row) => db.AuditLog.create({
      cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, action, target_entity: 'Patient', target_id: id,
      details: JSON.stringify(details), timestamp: new Date().toISOString(),
    });
    const finish = async (erasure: Row) => {
      await journal('PATIENT_ERASED', erasure.patient_id, { dernier_contact: erasure.dernier_contact.slice(0, 4), fiches: erasure.fiches || 0, fichiers_restants: erasure.fichiers || 0 });
      await db.PatientErasure.delete(erasure.id);
      if (erasure.fichiers) {
        await notifyAdmins(db, {
          title: 'Des fichiers sont à effacer dans Base44', link: 'Securite',
          message: `Un dossier en fin de conservation est effacé, mais ses documents joints restent (${erasure.fichiers}). Effacez dans Base44 les fichiers notés dans « FileToErase », et videz la corbeille.`,
        });
      }
    };

    switch (body.action) {
      case 'list': {
        const skip = Number.isInteger(body.after) && body.after > 0 ? body.after : 0;
        const { found, next } = await findOldRecords(db, heldBy(user), { skip, deadline });
        const show = (patient: Row, contact: string, state: string) => ({
          id: patient.id, name: [...(patient.name?.[0]?.given || []), patient.name?.[0]?.family].filter(Boolean).join(' '), birth: patient.birthDate || '', contact, state,
        });
        // Un effacement coupé se finit d'abord : ses fiches parties, le délai ne se calcule plus.
        const started: Row[] = skip ? [] : await db.PatientErasure.list('created_date', 200);
        const unfinished = [];
        for (const erasure of started) {
          const patient = await db.Patient.get(erasure.patient_id).catch(() => null);
          if (patient ? holdsPatient(user, patient) : erasure.medecin_id === user.id) {
            if (patient) unfinished.push(show(patient, erasure.dernier_contact, 'commence'));
            else await finish(erasure);
          }
        }
        const isStarted = new Set(started.map((erasure) => erasure.patient_id));
        return Response.json({
          records: [...unfinished, ...found.filter(({ patient }) => !isStarted.has(patient.id))
            .map(({ patient, contact }) => show(patient, contact, contact <= yearsBefore(today, MAX_YEARS) ? 'doit' : 'peut'))],
          next,
        });
      }

      case 'erase': {
        const patient = await db.Patient.get(asId(body.patient_id)).catch(() => null);
        if (!patient || patient.fusionne_dans || !holdsPatient(user, patient)) return bad('Dossier introuvable', 404);
        if (patient.fusion_avec) return bad("Ce dossier est en train d'être réuni avec un autre. Terminez d'abord.", 409);
        if (body.confirm !== true) return bad("Confirmez l'effacement");

        // Les doubles archivés du même patient comptent et s'effacent avec lui.
        const merged: string[] = (await db.Patient.filter({ fusionne_dans: patient.id }, 'created_date', 200, 0, ['id'])).map(({ id }: Row) => id);
        const ids = [patient.id, ...merged];
        let [erasure] = await db.PatientErasure.filter({ patient_id: patient.id }, 'created_date', 1);
        if (!erasure) {
          const contact = await lastContactOf(db, patient, ids);
          if (contact > yearsBefore(today, MIN_YEARS)) {
            const [year, month, day] = yearsBefore(contact, -MIN_YEARS).split('-');
            return bad(`La loi demande de garder ce dossier jusqu'au ${day}/${month}/${year}, 30 ans après le dernier contact.`, 409);
          }
          erasure = await db.PatientErasure.create({ patient_id: patient.id, medecin_id: user.id, dernier_contact: contact, etape: 0, fiches: 0, fichiers: 0 });
          await journal('PATIENT_ERASURE_STARTED', patient.id, { dernier_contact: contact.slice(0, 4) });
        }

        else if (await hasNewContact(db, ids, erasure.created_date)) {
          // Coupé au milieu, puis le patient est revenu : ce qui reste, et ce qui vient d'être encodé, est gardé.
          await db.PatientErasure.delete(erasure.id);
          await journal('PATIENT_ERASURE_STOPPED', patient.id, { fiches: erasure.fiches || 0 });
          return bad("Une fiche vient d'être ajoutée à ce dossier : l'effacement est arrêté. Ce qui restait est gardé.", 409);
        }

        let { etape = 0, fiches = 0, fichiers = 0 } = erasure;
        const save = () => db.PatientErasure.update(erasure.id, { etape, fiches, fichiers });
        /** Efface ces fiches, et retient les fichiers qu'elles désignaient avant qu'on ne puisse plus les retrouver. */
        const remove = async (entity: string, rows: Row[]) => {
          const all = [...new Set(rows.flatMap((row) => filesIn(row)))];
          const used = all.length ? await usedElsewhere(db, all, ids) : new Set();
          const files = all.filter((address) => !used.has(address));
          if (files.length) await db.FileToErase.bulkCreate(files.map((adresse) => ({ adresse, depuis: new Date().toISOString() })));
          await db[entity].deleteMany({ id: { $in: rows.map(({ id }) => id) } });
          fiches += rows.length;
          fichiers += files.length;
          await save();
        };
        /** Vrai quand il n'en reste aucune ; faux si le temps manque. */
        const empty = async (entity: string, query: Row): Promise<boolean> => {
          for (;;) {
            const rows: Row[] = await db[entity].filter(query, 'created_date', PAGE);
            if (!rows.length) return true;
            const child = CHILDREN[entity];
            if (child) {
              for (const ids of batches(rows.map(({ id }) => id), PAGE)) {
                if (!await empty(child.entity, { [child.field]: { $in: ids } })) return false;
              }
            }
            await remove(entity, rows);
            if (Date.now() > deadline) return false;
          }
        };

        for (; etape < ERASED.length; etape += 1) {
          const entity = ERASED[etape];
          const isEmpty = await empty(entity, { $or: linksOf(entity).map((field) => ({ [field]: { $in: ids } })) });
          if (!isEmpty || Date.now() > deadline) {
            await save();
            return Response.json({ done: false, step: etape, total: ERASED.length });
          }
        }
        // Qui a ouvert le dossier : dix ans de plus, sans le texte.
        const limit = `${yearsBefore(today, KEEP_TRACES_YEARS)}T00:00:00.000Z`;
        for (const [entity, field, blank] of [['DataAccessLog', 'patient_id', 'justification'], ['AuditLog', 'target_id', 'details']]) {
          await db[entity].deleteMany({ [field]: { $in: ids }, timestamp: { $lt: limit } });
          for (;;) {
            const { updated, has_more: more } = await db[entity].updateMany({ [field]: { $in: ids }, [blank]: { $nin: [null, ''] } }, { $set: { [blank]: '' } });
            if (!more || !updated) break;
          }
        }
        // En dernier : tant que la fiche existe, un effacement coupé reste visible et se termine.
        for (const id of merged) {
          await journal('PATIENT_ERASED', id, { reuni_dans: patient.id });
          await db.Patient.delete(id);
        }
        await db.Patient.delete(patient.id);
        await finish({ ...erasure, fiches: fiches + 1, fichiers });
        return Response.json({ done: true, files: fichiers });
      }

      default:
        return bad('Action non reconnue');
    }
  } catch (error) {
    return serverError('retention', error);
  }
}
