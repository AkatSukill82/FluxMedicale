import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { clientIp, forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { addDays, brusselsDate } from '../../shared/brussels.ts';
import { asId, asText, readBody } from '../../shared/input.ts';
import { notifyPerson } from '../../shared/notify.ts';
import { ACTS, afterCare, BY_PROCEDURE, isAct, PLACES } from '../../shared/nursing.ts';
import { isMember, practiceStamp } from '../../shared/practice.ts';
import { isNurse } from '../../shared/staff.ts';

/**
 * Les soins infirmiers du cabinet : ce que le médecin demande, et ce que l'infirmière a fait.
 *
 * L'écran lit ces deux fiches avec les droits de la personne ; elles ne s'écrivent qu'ici. Un soin porte l'heure du
 * contact et le nom de son auteur. Un acte qui demande une prescription a besoin d'une demande du médecin, ou du nom
 * de celui qui l'a dite : il la confirme ensuite (shared/nursing.ts).
 *
 * Médecin :
 *  - order         : demande un soin, une fois ou à répéter ; l'équipe infirmière est prévenue
 *  - stop_order    : arrête une demande
 *  - confirm_order : confirme ce qu'il a demandé de vive voix, ou dit que ce n'est pas lui
 *  - seen          : a lu un soin qu'on lui a signalé
 * Infirmière :
 *  - save_care     : note un soin, ou corrige le sien le jour même
 * Les deux :
 *  - remove_care   : retire un soin noté par erreur, avec la raison ; il est conservé
 */
const bad = (error: string, status = 400) => Response.json({ error }, { status });
/** Un soin se note le jour même, ou dans la semaine : un passage à domicile du vendredi, encodé le lundi. */
const LATE_DAYS = 7;
const AHEAD_MS = 10 * 60_000;
const YEAR = 365;
const NURSES_LINK = 'Soins';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const nameOf = (user: Row): string => user.full_name || user.email;
const patientNameOf = (patient: Row): string => {
  const name = patient.name?.find?.((n: Row) => n.use === 'official') || patient.name?.[0];
  return `${(name?.given || []).join(' ')} ${name?.family || ''}`.trim();
};
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const size = (value: unknown): number | undefined => (typeof value === 'number' && value > 0 && value <= 1000 ? Math.round(value) : undefined);

/** Deux demandes identiques parties en même temps : la première fiche reste. */
// deno-lint-ignore no-explicit-any
async function keepFirst(entity: any, record: Row, query: Row): Promise<Row> {
  const twins: Row[] = await entity.filter(query, 'created_date', 20);
  const [first = record] = twins.sort((a, b) => `${a.created_date} ${a.id}`.localeCompare(`${b.created_date} ${b.id}`));
  if (first.id !== record.id) await entity.delete(record.id);
  return first;
}

function readWound(value: Row | undefined): Row | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const wound = {
    endroit: asText(value.endroit, 200), longueur_mm: size(value.longueur_mm), largeur_mm: size(value.largeur_mm),
    aspect: asText(value.aspect, 500), pansement: asText(value.pansement, 300),
  };
  const filled = Object.entries(wound).filter(([, field]) => field);
  return filled.length ? Object.fromEntries(filled) : undefined;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    const isAsking = isDoctor(user);
    if (!isMember(user) || !(isAsking || isNurse(user))) return forbidden('Réservé aux médecins et aux soins infirmiers du cabinet');
    const db = base44.asServiceRole.entities;
    const body = await readBody(req);
    const practice = practiceStamp(user).cabinet_id;

    const journal = (action: string, entity: string, id: string, details: unknown) => db.AuditLog.create({
      cabinet_id: practice, user_email: user.email, action, target_entity: entity, target_id: id,
      details: JSON.stringify(details), timestamp: new Date().toISOString(),
    });
    /** Le patient voit dans l'historique de son dossier qui y a écrit. */
    const trace = (action: 'CREATE' | 'UPDATE', patientId: string, type: string, id: string) => db.DataAccessLog.create({
      cabinet_id: practice, user_email: user.email, patient_id: patientId, action, resource_type: type, resource_id: id, timestamp: new Date().toISOString(),
      justification: '', data_fields_accessed: [], ip_address: clientIp(req), user_agent: asText(req.headers.get('user-agent'), 300),
    });
    /** Un patient qui refuse le partage n'est suivi que par son médecin. */
    const readPatient = async (value: unknown): Promise<Row | null> => {
      const patient = await db.Patient.get(asId(value)).catch(() => null);
      return patient && patient.cabinet_id === practice && !patient.fusionne_dans ? patient : null;
    };
    const readOwn = async (entity: string, value: unknown): Promise<Row | null> => {
      const record = await db[entity].get(asId(value)).catch(() => null);
      return record && record.cabinet_id === practice ? record : null;
    };
    const readDoctor = async (value: unknown): Promise<Row | null> => {
      const doctor = await db.User.get(asId(value)).catch(() => null);
      return isDoctor(doctor) && isMember(doctor) && doctor.cabinet_id === practice ? doctor : null;
    };
    const tell = async (person: Row | null, patient: Row, title: string, message: string, link = `Patients?patient=${patient.id}&tab=soins`) => {
      if (person?.email) await notifyPerson(db, person.email, { title, message: `${patientNameOf(patient)} : ${message}`, link });
    };
    const NOT_SHARED = "Ce dossier n'est pas partagé dans le cabinet : l'équipe infirmière ne peut pas le lire";

    switch (body.action) {
      case 'order': {
        if (!isAsking) return forbidden();
        const patient = await readPatient(body.patient_id);
        if (!patient) return bad(NOT_SHARED, 404);
        const ref = asId(body.ref);
        const details = asText(body.precisions, 1000);
        const every = body.tous_les ?? 0;
        const [first, last] = [body.le, every ? body.jusqu_au : ''];
        if (!ref || !isAct(body.acte)) return bad('Choisissez le soin à demander');
        if (ACTS[body.acte].detailed && !details) return bad('Écrivez les précisions : quoi, combien, à quel endroit');
        if (!isDay(first) || first < brusselsDate() || first > addDays(brusselsDate(), YEAR)) return bad("Choisissez un jour à partir d'aujourd'hui");
        if (!Number.isInteger(every) || every < 0 || every > YEAR) return bad('Choisissez combien de fois');
        if (every && (!isDay(last) || last < first || last > addDays(first, YEAR))) return bad("Choisissez jusqu'à quand, un an au plus");
        const [known] = await db.NursingOrder.filter({ creation_ref: ref, medecin_id: user.id }, 'created_date', 1);
        if (known) return Response.json({ id: known.id });
        const nurses: Row[] = (await db.User.filter({ cabinet_id: practice, cabinet_membre: 'oui' }, 'full_name', 200)).filter(isNurse);
        if (!nurses.length) return bad("Aucune personne de votre cabinet n'a le rôle infirmier. L'administrateur le donne dans Utilisateurs.", 409);
        const created = await db.NursingOrder.create({
          patient_id: patient.id, cabinet_id: practice, acte: body.acte, precisions: details, tous_les: every, prochain_le: first, jusqu_au: last,
          urgent: body.urgent === true, statut: 'active', forme: 'ecrite', medecin_id: user.id, medecin_nom: nameOf(user), creation_ref: ref,
        });
        const order = await keepFirst(db.NursingOrder, created, { creation_ref: ref, medecin_id: user.id });
        if (order.id !== created.id) return Response.json({ id: order.id });
        await journal('SERVER_NURSING_ORDERED', 'NursingOrder', order.id, { soin: order.acte });
        await trace('CREATE', patient.id, 'Demande de soin', order.id);
        for (const nurse of nurses) await tell(nurse, patient, order.urgent ? 'Soin urgent demandé' : 'Soin demandé', `Dr ${nameOf(user)} demande un soin.`, NURSES_LINK);
        return Response.json({ id: order.id });
      }

      case 'stop_order': {
        if (!isAsking) return forbidden();
        const order = await readOwn('NursingOrder', body.order_id);
        if (!order) return bad('Demande introuvable', 404);
        if (order.statut === 'active') {
          await db.NursingOrder.update(order.id, { statut: 'arretee', arrete_par: nameOf(user) });
          await journal('SERVER_NURSING_STOPPED', 'NursingOrder', order.id, { soin: order.acte });
          await trace('UPDATE', order.patient_id, 'Demande de soin arrêtée', order.id);
        }
        return Response.json({ id: order.id });
      }

      case 'confirm_order': {
        const order = isAsking ? await readOwn('NursingOrder', body.order_id) : null;
        if (!order || order.forme !== 'orale' || order.medecin_id !== user.id) return bad('Demande introuvable', 404);
        if (order.confirme_le || order.statut === 'arretee') return Response.json({ id: order.id });
        const isMine = body.accept === true;
        await db.NursingOrder.update(order.id, isMine ? { confirme_le: new Date().toISOString() } : { statut: 'arretee', arrete_par: nameOf(user) });
        await journal(isMine ? 'SERVER_NURSING_CONFIRMED' : 'SERVER_NURSING_DENIED', 'NursingOrder', order.id, { soin: order.acte });
        if (!isMine) {
          const [care] = await db.NursingCare.filter({ patient_id: order.patient_id, demande_id: order.id }, '-fait_le', 1);
          const [patient, author] = await Promise.all([readPatient(order.patient_id), care ? db.User.get(care.infirmier_id).catch(() => null) : null]);
          if (patient && author && isMember(author) && author.cabinet_id === practice) await tell(author, patient, 'Demande non confirmée', `Dr ${nameOf(user)} dit ne pas avoir demandé ce soin. Parlez-en ensemble.`);
        }
        return Response.json({ id: order.id });
      }

      case 'seen': {
        const care = isAsking ? await readOwn('NursingCare', body.care_id) : null;
        if (!care) return bad('Soin introuvable', 404);
        if (!care.vu_le) await db.NursingCare.update(care.id, { vu_par: nameOf(user), vu_le: new Date().toISOString() });
        return Response.json({ id: care.id });
      }

      case 'remove_care': {
        const care = await readOwn('NursingCare', body.care_id);
        if (!care || (!isAsking && care.infirmier_id !== user.id)) return bad('Vous ne pouvez retirer que vos propres soins', 404);
        const reason = asText(body.reason, 300);
        if (!reason) return bad('Écrivez pourquoi ce soin est retiré');
        if (!care.retire_le) {
          await db.NursingCare.update(care.id, { retire_le: new Date().toISOString(), retire_motif: `${reason} (${nameOf(user)})` });
          // La demande qu'il terminait attend à nouveau, sauf si le médecin l'a arrêtée ou si un autre soin a suivi.
          await db.NursingOrder.updateMany({ patient_id: care.patient_id, dernier_soin_id: care.id, forme: 'ecrite', statut: { $in: ['active', 'faite'] } },
            { $set: { statut: 'active', prochain_le: brusselsDate(new Date(care.fait_le)), dernier_soin_id: '' } });
          await journal('SERVER_NURSING_CARE_REMOVED', 'NursingCare', care.id, {});
          await trace('UPDATE', care.patient_id, 'Soin infirmier retiré', care.id);
        }
        return Response.json({ id: care.id });
      }

      case 'save_care': {
        if (isAsking) return forbidden("Réservé aux soins infirmiers : un médecin note ce qu'il fait dans sa consultation");
        const patient = await readPatient(body.patient_id);
        if (!patient) return bad(NOT_SHARED, 404);
        const at = Date.parse(typeof body.at === 'string' ? body.at : '');
        const observations = asText(body.observations, 5000);
        const wound = readWound(body.plaie);
        const place = PLACES.includes(body.lieu) ? body.lieu : 'cabinet';
        const isFlagged = body.a_voir === true;
        if (Number.isNaN(at) || at > Date.now() + AHEAD_MS || at < Date.now() - LATE_DAYS * 86_400_000) return bad("Vérifiez l'heure : un soin se note le jour même, ou dans la semaine.");

        if (body.care_id !== undefined) {
          const care = await readOwn('NursingCare', body.care_id);
          if (!care || care.patient_id !== patient.id || care.infirmier_id !== user.id || care.retire_le) return bad('Soin introuvable', 404);
          if (brusselsDate(new Date(care.created_date)) !== brusselsDate()) return bad('Un soin ne se corrige que le jour même. Notez-en un nouveau, ou retirez celui-ci.', 409);
          if (care.actes.includes('autre') && !observations) return bad('Écrivez ce que vous avez fait');
          // Le médecin avait lu l'ancien texte : celui-ci est à relire.
          await db.NursingCare.update(care.id, { fait_le: new Date(at).toISOString(), lieu: place, observations, plaie: wound || {}, corrige_le: new Date().toISOString(), vu_par: '', vu_le: '' });
          await journal('SERVER_NURSING_CARE_CORRECTED', 'NursingCare', care.id, {});
          await trace('UPDATE', patient.id, 'Soin infirmier', care.id);
          return Response.json({ id: care.id });
        }

        const ref = asId(body.ref);
        const acts = [...new Set(Array.isArray(body.actes) ? body.actes : [])].filter(isAct) as string[];
        if (!ref || !acts.length) return bad('Choisissez ce que vous avez fait');
        if (acts.includes('autre') && !observations) return bad('Écrivez ce que vous avez fait');
        const orderIds = [...new Set((Array.isArray(body.order_ids) ? body.order_ids : []).map(asId))].filter(Boolean).slice(0, 10);
        const [known] = await db.NursingCare.filter({ creation_ref: ref, infirmier_id: user.id }, 'created_date', 1);
        if (known && known.patient_id !== patient.id) return bad('Soin introuvable', 404);
        const orders: Row[] = orderIds.length ? await db.NursingOrder.filter({ id: { $in: orderIds }, patient_id: patient.id, cabinet_id: practice }, 'created_date', 10) : [];
        const day = brusselsDate(new Date(at));
        const followed = orders.filter((order) => acts.includes(order.acte) && (order.statut === 'active' || (known && order.dernier_soin_id === known.id)));
        if (orders.length !== followed.length || orders.length !== orderIds.length) return bad("Une des demandes du médecin vient de changer. Rechargez la page.", 409);

        const uncovered = acts.filter((act) => ACTS[act].asked && !followed.some((order) => order.acte === act));
        const byProcedure = body.base === 'procedure' && uncovered.every((act) => BY_PROCEDURE.includes(act));
        const needsDoctor = (uncovered.length > 0 && !byProcedure) || isFlagged;
        const doctor = needsDoctor || body.doctor_id ? await readDoctor(body.doctor_id || followed[0]?.medecin_id) : null;
        if (uncovered.length && !byProcedure && (body.base !== 'orale' || !doctor)) return bad('Ce soin demande une prescription : indiquez le médecin qui vous l\'a demandé.');
        if (needsDoctor && !doctor) return bad('Choisissez le médecin à prévenir');

        let care: Row = known;
        if (!known) {
          const created = await db.NursingCare.create({
            patient_id: patient.id, cabinet_id: practice, fait_le: new Date(at).toISOString(), lieu: place, actes: acts, observations, ...(wound && { plaie: wound }),
            base: uncovered.length ? byProcedure ? 'procedure' : 'orale' : followed.length ? 'demande' : '', demande_id: followed[0]?.id || '',
            medecin_id: doctor?.id || followed[0]?.medecin_id || '', medecin_nom: doctor ? nameOf(doctor) : followed[0]?.medecin_nom || '',
            infirmier_id: user.id, infirmier_nom: nameOf(user), a_voir: isFlagged, creation_ref: ref,
          });
          care = await keepFirst(db.NursingCare, created, { creation_ref: ref, infirmier_id: user.id });
          if (care.id === created.id) {
            await journal('SERVER_NURSING_CARE', 'NursingCare', care.id, { soins: acts });
            await trace('CREATE', patient.id, 'Soin infirmier', care.id);
            if (isFlagged) await tell(doctor, patient, 'Un soin à lire', `${nameOf(user)} vous demande de le lire.`);
          }
        }
        // Repris après une coupure : la demande n'avance qu'une fois pour ce soin.
        for (const order of followed.filter((each) => each.dernier_soin_id !== care.id)) {
          await db.NursingOrder.updateMany({ id: order.id, statut: 'active', prochain_le: order.prochain_le }, { $set: { ...afterCare(order as Row, day), dernier_soin_id: care.id } });
        }
        if (uncovered.length && !byProcedure) {
          for (const act of uncovered) {
            const orderRef = `${ref}-${act}`;
            if ((await db.NursingOrder.filter({ creation_ref: orderRef, patient_id: patient.id }, 'created_date', 1)).length) continue;
            const order = await db.NursingOrder.create({
              patient_id: patient.id, cabinet_id: practice, acte: act, precisions: observations.slice(0, 1000), tous_les: 0, prochain_le: day, jusqu_au: '', urgent: false,
              statut: 'faite', forme: 'orale', medecin_id: doctor!.id, medecin_nom: nameOf(doctor!), dernier_soin_id: care.id, creation_ref: orderRef,
            });
            if (!care.demande_id) { care.demande_id = order.id; await db.NursingCare.update(care.id, { demande_id: order.id }); }
          }
          if (!known) await tell(doctor, patient, 'Soin à confirmer', `${nameOf(user)} a fait un soin que vous avez demandé de vive voix. Confirmez-le.`);
        }
        return Response.json({ id: care.id });
      }

      default:
        return bad('Action non reconnue');
    }
  } catch (error) {
    return serverError('nursing', error);
  }
}
