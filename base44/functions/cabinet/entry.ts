import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { asId, readBody } from '../../shared/input.ts';
import { ATTACH_ORDER, familyHome, isMember, keeperOf, NAMED_FIELDS, PATIENT_RECORDS, practiceStamp, TEAM_ENTITIES } from '../../shared/practice.ts';

/**
 * Le cabinet : qui y travaille, et quels dossiers y sont partagés.
 *
 * Actions :
 *  - members        : collègues de l'appelant (nom, e-mail, rôle)
 *  - letterheads    : en-tête et numéro de compte des médecins du cabinet, pour écrire en leur nom
 *  - set_inami      : enregistre le numéro INAMI d'un médecin. Il encode le sien une première
 *                     fois ; ensuite seul l'administrateur le corrige, car il signe ses ordonnances
 *  - set_members    : administrateur, choisit les personnes du cabinet et confirme que les
 *                     patients sont informés du partage
 *  - attach         : administrateur, partage les fiches encodées avant ; à rappeler avec
 *                     le `next` reçu jusqu'à ce qu'il soit nul
 *  - share_patient  : note le choix du patient. Tout médecin qui suit le dossier peut le retirer
 *                     du partage ; seuls le médecin qui le garde et l'administrateur le partagent.
 */

const BATCH_MS = 15_000; // un appel reste bien sous la limite de durée d'une fonction
const PAGE = 5000;

/** Ce qui figure sur le papier à lettres d'un médecin, et rien d'autre de son compte. */
const LETTERHEAD = ['id', 'full_name', 'email', 'specialite', 'numero_inami', 'adresse_cabinet', 'telephone_cabinet', 'site_web', 'iban', 'bic', 'logo_url'];

const bad = (error: string, status = 400) => Response.json({ error }, { status });

/** Applique la même mise à jour à toutes les fiches visées, par lots de 500. */
// deno-lint-ignore no-explicit-any
async function updateAll(entity: any, query: Record<string, unknown>, values: Record<string, unknown>): Promise<number> {
  let total = 0;
  for (;;) {
    const { updated = 0, has_more: more } = await entity.updateMany(query, { $set: values });
    total += updated;
    // Aucune fiche modifiée alors qu'il en resterait : s'arrêter plutôt que boucler.
    if (!more || !updated) return total;
  }
}

/** Identifiants de toutes les fiches trouvées, page par page : une liste coupée ouvrirait des dossiers. */
// deno-lint-ignore no-explicit-any
async function allIds(entity: any, query: Record<string, unknown>): Promise<string[]> {
  const ids = new Set<string>();
  for (let skip = 0; ; skip += PAGE) {
    const page = await entity.filter(query, 'created_date', PAGE, skip, ['id']);
    page.forEach((record: { id: string }) => ids.add(record.id));
    if (page.length < PAGE) return [...ids];
  }
}

/** Tous les éléments par paquets de 500, la limite d'une mise à jour. */
const batches = <T,>(list: T[]): T[][] => Array.from({ length: Math.ceil(list.length / 500) }, (_, i) => list.slice(i * 500, (i + 1) * 500));

/**
 * Recalcule qui voit les liens de parenté trouvés, d'après leurs deux dossiers.
 * `upcoming` : un dossier dont le changement s'écrit juste après.
 */
// deno-lint-ignore no-explicit-any
async function moveFamilyLinks(db: any, query: Record<string, unknown>, upcoming?: { id: string }): Promise<void> {
  // deno-lint-ignore no-explicit-any
  const links = new Map<string, any>();
  for (let skip = 0; ; skip += PAGE) {
    const page = await db.FamilyLink.filter(query, 'created_date', PAGE, skip);
    page.forEach((link: { id: string }) => links.set(link.id, link));
    if (page.length < PAGE) break;
  }
  // Une personne sans dossier : le lien suit le seul patient concerné.
  const endsOf = (link: { patient_id: string; related_patient_id?: string }) => [link.patient_id, link.related_patient_id || link.patient_id];
  // deno-lint-ignore no-explicit-any
  const patients = new Map<string, any>();
  for (const ids of batches([...new Set([...links.values()].flatMap(endsOf))])) {
    (await db.Patient.filter({ id: { $in: ids } }, 'created_date', ids.length)).forEach((p: { id: string }) => patients.set(p.id, p));
  }
  if (upcoming) patients.set(upcoming.id, upcoming);

  const moves = new Map<string, string[]>();
  for (const link of links.values()) {
    // Un dossier supprimé ne s'ouvre plus à personne.
    const [one, other] = endsOf(link).map((id) => patients.get(id) || { cabinet_id: '' });
    const home = familyHome(one, other);
    if (home !== link.cabinet_id) moves.set(home, [...(moves.get(home) || []), link.id]);
  }
  for (const [home, ids] of moves) {
    for (const batch of batches(ids)) await updateAll(db.FamilyLink, { id: { $in: batch } }, { cabinet_id: home });
  }
}

const digitsOf = (value: unknown) => String(value ?? '').replace(/\D/g, '');

const familyOf = (ids: string[]) => ({ $or: [{ patient_id: { $in: ids } }, { related_patient_id: { $in: ids } }] });

type Person = { id: string; email: string; full_name?: string; role?: string; cabinet_id?: string; cabinet_membre?: string };

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);

    const db = base44.asServiceRole.entities;
    const body = await readBody(req);
    const journal = (action: string, id: string, details: unknown) => db.AuditLog.create({
      user_email: user.email, action, target_entity: 'Cabinet', target_id: id,
      details: JSON.stringify(details), timestamp: new Date().toISOString(),
    });

    switch (body.action) {
      case 'members': {
        if (!isMember(user)) return Response.json({ members: [] });
        const colleagues = await db.User.filter({ cabinet_id: user.cabinet_id, cabinet_membre: 'oui' }, 'full_name', 200);
        return Response.json({
          members: colleagues.map(({ id, email, full_name, role }: Record<string, string>) => ({ id, email, full_name, role })),
        });
      }

      case 'letterheads': {
        if (!isMember(user)) return Response.json({ doctors: [] });
        const people = await db.User.filter({ cabinet_id: user.cabinet_id, cabinet_membre: 'oui' }, 'full_name', 200);
        return Response.json({
          doctors: people.filter(isDoctor).map((person: Record<string, unknown>) => Object.fromEntries(LETTERHEAD.map((field) => [field, person[field] ?? '']))),
        });
      }

      case 'set_inami': {
        if (!isDoctor(user)) return forbidden();
        const targetId = body.user_id === undefined ? user.id : asId(body.user_id);
        if (targetId !== user.id && user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const digits = digitsOf(body.numero_inami);
        if (!/^1\d{10}$/.test(digits)) return bad("Le numéro INAMI d'un médecin compte 11 chiffres et commence par 1.");

        const users = await db.User.list('email', 1000);
        const target = users.find((u: { id: string }) => u.id === targetId);
        if (!target) return bad('Compte introuvable', 404);
        const number = digits.replace(/^(\d)(\d{5})(\d{2})(\d{3})$/, '$1-$2-$3-$4');
        const before = digitsOf(target.numero_inami);
        if (before === digits) return Response.json({ numero_inami: number });
        if (before && user.role !== 'admin') return forbidden("Votre numéro INAMI est déjà enregistré. Seul l'administrateur peut le corriger.");
        // Les huit premiers chiffres désignent la personne, les trois derniers sa qualification.
        const taken = users.some((u: { id: string; numero_inami?: string }) => u.id !== targetId && digitsOf(u.numero_inami).slice(0, 8) === digits.slice(0, 8));
        if (taken) return bad("Ce numéro INAMI est déjà utilisé par un autre compte. Vérifiez-le, ou parlez-en à l'administrateur.", 409);

        await db.User.update(targetId, { numero_inami: number });
        await db.AuditLog.create({
          user_email: user.email, action: 'INAMI_NUMBER_SET', target_entity: 'User', target_id: targetId,
          details: JSON.stringify({ avant: before || null, apres: digits }), timestamp: new Date().toISOString(),
        });
        return Response.json({ numero_inami: number });
      }

      case 'set_members': {
        if (user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const cabinet = await db.Cabinet.get(asId(body.cabinet_id)).catch(() => null);
        if (!cabinet) return bad('Cabinet introuvable', 404);
        const wanted = new Set(Array.isArray(body.user_ids) ? body.user_ids.map(asId) : []);
        const users = await db.User.list('email', 1000);
        const chosen = users.filter((u: { id: string }) => wanted.has(u.id));
        if (chosen.length !== wanted.size) return bad('Une des personnes choisies est introuvable');

        const elsewhere = chosen.find((u: { cabinet_id?: string }) => u.cabinet_id && u.cabinet_id !== cabinet.id);
        if (elsewhere) return bad(`${elsewhere.full_name || elsewhere.email} fait déjà partie d'un autre cabinet`);

        const added = chosen.filter((u: { cabinet_membre?: string }) => u.cabinet_membre !== 'oui');
        if (added.length > 0 && chosen.length > 1 && body.patients_informed !== true) {
          return bad('Confirmez que les patients sont informés du partage de leur dossier');
        }

        // Les départs d'abord : en cas d'échec ensuite, personne ne garde un accès de trop.
        const removed = users.filter((u: { id: string; cabinet_id?: string }) => u.cabinet_id === cabinet.id && !wanted.has(u.id));
        for (const u of removed) {
          // Partage resté inachevé : les patients encore à son nom repartent avec toutes leurs fiches.
          const legacy = { $and: [{ cabinet_id: null }, { created_by_id: u.id }] };
          const theirs = await allIds(db.Patient, { $or: [{ cabinet_id: u.id }, legacy] });
          if (theirs.length) {
            for (const entity of PATIENT_RECORDS) {
              await updateAll(db[entity], { patient_id: { $in: theirs }, cabinet_id: { $in: [null, cabinet.id] } }, { cabinet_id: u.id });
            }
            await updateAll(db.Patient, legacy, { cabinet_id: u.id });
            await moveFamilyLinks(db, familyOf(theirs));
          }
          await db.User.update(u.id, { cabinet_id: '', cabinet_membre: '' });
        }
        for (const u of added) await db.User.update(u.id, { cabinet_id: cabinet.id, cabinet_membre: 'oui' });
        await db.Cabinet.update(cabinet.id, { medecins: chosen.filter(isDoctor).map((u: { email: string }) => u.email) });

        await journal('CABINET_MEMBERS_SET', cabinet.id, {
          ajoutes: added.map((u: { email: string }) => u.email), retires: removed.map((u: { email: string }) => u.email),
          patients_informes: body.patients_informed === true,
        });
        return Response.json({ members: chosen.length, added: added.length, removed: removed.length });
      }

      case 'attach': {
        if (user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const cabinetId = asId(body.cabinet_id);
        const people = (await db.User.filter({ cabinet_id: cabinetId, cabinet_membre: 'oui' }, 'email', 200))
          .sort((a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1));
        if (!cabinetId || people.length === 0) return bad('Ce cabinet ne compte encore personne');

        const memberIds = people.map((p: Person) => p.id);
        const memberEmails = people.map((p: Person) => p.email);
        const outsiders = (await db.User.list('email', 1000)).filter((u: Person) => !memberIds.includes(u.id)).map((u: Person) => u.email);

        // Ni les patients qui refusent le partage, ni ceux d'un médecin d'ailleurs, même si quelqu'un
        // du cabinet a écrit dans leur dossier ou l'a restauré.
        const closed = await allIds(db.Patient, {
          $or: [
            { cabinet_id: '' },
            { cabinet_id: { $nin: [null, cabinetId, ...memberIds] } },
            { $and: [{ cabinet_id: null }, { created_by_id: { $nin: memberIds } }, { created_by: { $nin: memberEmails } }] },
          ],
        });
        // Fiches qui ne sont pas encore dans un cabinet : sans valeur, ou au nom d'une personne d'ici.
        const unattached = [null, ...memberIds];
        const steps = ATTACH_ORDER.flatMap((entity) => people.map((person: Person) => ({ entity, person })));
        const start = Date.now();
        let step = Math.max(0, Number(body.next) || 0);
        let attached = 0;
        while (step < steps.length && Date.now() - start < BATCH_MS) {
          const { entity, person } = steps[step];
          const named = NAMED_FIELDS[entity] || [];
          const isMedical = PATIENT_RECORDS.includes(entity);
          const notOutsiders = outsiders.length ? named.map((field) => ({ [field]: { $nin: outsiders } })) : [];
          attached += await updateAll(db[entity], {
            $and: [
              { $or: [{ created_by_id: person.id }, { created_by: person.email }, { cabinet_id: person.id }, ...named.map((field) => ({ [field]: person.email }))] },
              { cabinet_id: { $in: TEAM_ENTITIES.includes(entity) ? [...unattached, ''] : unattached } },
              ...(isMedical && closed.length ? [{ patient_id: { $nin: closed } }] : []),
              // Le rendez-vous d'un médecin d'ailleurs reste chez lui, même encodé ici.
              ...(isMedical ? [] : notOutsiders),
            ],
          }, { cabinet_id: cabinetId });
          // Les anciennes fiches d'un dossier non partagé restent à leur auteur, qui peut encore les corriger.
          // Celles qui désignent un médecin d'ailleurs gardent leur état : il est peut-être seul à les suivre.
          if (isMedical) {
            await updateAll(db[entity], { $and: [{ $or: [{ created_by_id: person.id }, { created_by: person.email }] }, { cabinet_id: null }, ...notOutsiders] }, { cabinet_id: person.id });
          }
          step += 1;
        }
        // Un refus noté pendant ce temps l'emporte : les fiches reviennent au médecin qui garde le dossier.
        const known = new Set(closed);
        for (const id of (await allIds(db.Patient, { cabinet_id: '' })).filter((patientId) => !known.has(patientId))) {
          const keeperId = keeperOf(await db.Patient.get(id));
          for (const entity of PATIENT_RECORDS) await updateAll(db[entity], { patient_id: id, cabinet_id: cabinetId }, { cabinet_id: keeperId });
        }
        const next = step < steps.length ? step : null;
        // Les liens de parenté en dernier : ils dépendent du choix de deux patients.
        if (next === null) await moveFamilyLinks(db, { cabinet_id: { $in: [...unattached, '', cabinetId] } });
        if (next === null) await journal('CABINET_RECORDS_SHARED', cabinetId, { termine: true });
        return Response.json({ attached, next, total: steps.length });
      }

      case 'share_patient': {
        if (!isDoctor(user)) return forbidden();
        const patient = await db.Patient.get(asId(body.patient_id)).catch(() => null);
        if (!patient) return bad('Dossier introuvable', 404);
        const isAdmin = user.role === 'admin';
        const isPrivate = patient.cabinet_id === '';
        const isCreator = patient.created_by_id === user.id || patient.created_by === user.email;
        const personById = (id: string): Promise<Person | null> => (id ? db.User.get(id).catch(() => null) : Promise.resolve(null));
        // Les applications récentes ne donnent plus l'e-mail du créateur, les anciennes fiches pas toujours son identifiant.
        const creator: Person | null = isCreator ? user : await personById(patient.created_by_id)
          || (patient.created_by && (await db.User.filter({ email: patient.created_by }, 'email', 1))[0]) || null;
        // Dossier au nom d'une personne (sauvegarde restaurée comprise), ou d'avant les cabinets.
        const owner = await personById(patient.cabinet_id);
        const isOwn = !patient.cabinet_id || !!owner;
        const isColleague = isMember(user) && patient.cabinet_id === user.cabinet_id;
        const wantsShared = body.shared === true;

        // Qui a quitté le cabinet ne décide plus d'un dossier qui y est resté.
        const isKeeper = isPrivate && (keeperOf(patient) === user.id || (!keeperOf(patient) && isCreator));
        if (!isAdmin && !(isPrivate ? isKeeper : isColleague || (isOwn && (owner ? owner.id === user.id : isCreator)))) {
          return forbidden(isCreator && !isPrivate
            ? 'Ce dossier est suivi par votre ancien cabinet : demandez-lui de noter ce choix'
            : "Vous n'avez pas accès à ce dossier");
        }

        // Le dossier reste au médecin qui l'a créé s'il suit encore le patient ici, sinon à celui qui note le refus.
        const creatorStays = !!creator && isDoctor(creator)
          && (isOwn || (isMember(creator) && creator.cabinet_id === patient.cabinet_id));
        const keeper: Person | null = isPrivate
          ? await personById(keeperOf(patient))
          : owner || (creatorStays ? creator : user);
        if (wantsShared && !isPrivate && !isOwn) return Response.json({ shared: true, kept: 0 });
        // Sans médecin du cabinet pour le garder, le dossier n'appartiendrait plus à aucun soignant.
        if (!isPrivate && !isOwn && !creatorStays && !isColleague) return bad('Demandez à un médecin du cabinet de noter ce refus');

        // Cabinet où le dossier était partagé avant le refus.
        const origin = isPrivate ? patient.partage_cabinet_id || '' : patient.cabinet_id || '';
        const practices = [...new Set([origin, keeper ? practiceStamp(keeper).cabinet_id : ''])].filter(Boolean);
        const mates: Person[] = practices.length
          ? await db.User.filter({ cabinet_id: { $in: practices }, cabinet_membre: 'oui' }, 'email', 1000) : [];
        // Le médecin qui gardait le dossier n'a plus de compte : il ne peut que revenir à son cabinet.
        if (!keeper && !(wantsShared && mates.some(isDoctor))) return bad("Le médecin qui garde ce dossier n'a plus de compte");

        const keeperId = keeper?.id || keeperOf(patient);
        const target = wantsShared ? (keeper ? practiceStamp(keeper).cabinet_id : origin) : '';
        const recordsTo = wantsShared ? target : keeperId;
        // Seules les fiches de ce dossier-ci changent de mains, pas celles qu'un médecin parti a écrites depuis.
        const belongs = [null, keeperId, ...practices, ...mates.map((u) => u.id)].filter((id) => id !== recordsTo);
        const note = { partage_note_le: new Date().toISOString(), partage_note_par: user.email };

        // La fiche du patient d'abord pour un retrait, en dernier pour un partage : un collègue
        // ne voit jamais un dossier incomplet. La marque reste si la suite échoue.
        await db.Patient.update(patient.id, { ...note, partage_en_cours: true, ...(!wantsShared && { cabinet_id: '', partage_medecin_id: keeperId, partage_cabinet_id: origin }) });

        // Le dossier rejoint un autre cabinet que celui d'avant : ce qu'un médecin d'ailleurs y a écrit
        // ne suit pas, le médecin qui garde le dossier reste seul à le lire.
        const elsewhere = wantsShared && target !== origin
          ? (await db.User.filter({ cabinet_membre: 'oui' }, 'email', 1000)).filter((u: Person) => u.cabinet_id !== target).map((u: Person) => u.id)
          : [];
        let kept = 0;
        for (const entity of PATIENT_RECORDS) {
          if (elsewhere.length) kept += (await allIds(db[entity], { patient_id: patient.id, cabinet_id: keeperId, created_by_id: { $in: elsewhere } })).length;
          await updateAll(db[entity], {
            patient_id: patient.id, cabinet_id: { $in: belongs }, ...(elsewhere.length && { created_by_id: { $nin: elsewhere } }),
          }, { cabinet_id: recordsTo });
        }
        // Une tâche confiée à un collègue ne serait plus visible de personne d'autre : elle revient au médecin du dossier.
        if (!wantsShared && keeper) {
          await updateAll(db.FollowUpTask, {
            patient_id: patient.id, cabinet_id: keeperId, assigned_to: { $nin: [null, '', keeper.email] },
          }, { assigned_to: keeper.email });
        }
        const choice = wantsShared ? { cabinet_id: target, partage_medecin_id: '', partage_cabinet_id: '' } : { cabinet_id: '', partage_medecin_id: keeperId };
        await moveFamilyLinks(db, familyOf([patient.id]), { ...patient, ...choice });
        await db.Patient.update(patient.id, { partage_en_cours: false, ...(wantsShared && choice) });

        await journal(wantsShared ? 'PATIENT_SHARED' : 'PATIENT_UNSHARED', target || patient.cabinet_id || '', { patient_id: patient.id });
        await db.DataAccessLog.create({
          user_email: user.email, patient_id: patient.id, action: 'UPDATE', resource_type: 'Partage du dossier', resource_id: patient.id,
          timestamp: note.partage_note_le, justification: wantsShared ? 'Le patient accepte le partage' : 'Le patient refuse le partage',
        });
        return Response.json({ shared: wantsShared, kept });
      }

      default:
        return bad('Action non reconnue');
    }
  } catch (error) {
    return serverError('cabinet', error);
  }
}
