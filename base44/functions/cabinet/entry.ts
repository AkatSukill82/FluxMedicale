import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { asId, readBody } from '../../shared/input.ts';
import { forgetAgendaLinks } from '../../shared/agendaLinks.ts';
import { endMandates } from '../../shared/officeBilling.ts';
import {
  ATTACH_ORDER, ATTACH_VERSION, canOpenPatient, familyHome, FOLLOWING_PATIENT, isMember, keeperOf, NAMED_FIELDS, PATIENT_RECORDS,
  practiceStamp, SEPARATED_SINCE, TEAM_ENTITIES,
} from '../../shared/practice.ts';

/**
 * Le cabinet : qui y travaille, et quels dossiers y sont partagés.
 *
 * Actions :
 *  - members        : collègues de l'appelant (nom, e-mail, rôle), et `pending` s'il reste d'anciennes
 *                     fiches à rattacher
 *  - letterheads    : en-tête et numéro de compte des médecins du cabinet, pour écrire en leur nom
 *  - set_inami      : enregistre le numéro INAMI d'un médecin. Il encode le sien une première
 *                     fois ; ensuite seul l'administrateur le corrige, car il signe ses ordonnances
 *  - set_role       : administrateur, change le rôle d'une personne ; ses autorisations de facturer prennent fin
 *  - use_google     : administrateur, réserve le compte Google de l'app à son cabinet, ou le libère
 *  - delete_cabinet : administrateur, efface un cabinet vide
 *  - set_members    : administrateur, choisit les personnes du cabinet et confirme que les
 *                     patients sont informés du partage. Toutes les personnes concernées sont
 *                     prévenues, et une au moins de celles qui y travaillent doit rester
 *  - attach         : partage les fiches encodées avant ; à rappeler tant que `next` n'est pas nul.
 *                     L'avancement est gardé sur le cabinet. L'administrateur, ou une personne du cabinet pour le sien : la
 *                     décision est déjà prise, elle ne fait que la terminer
 *  - share_patient  : note le choix du patient. Tout médecin qui suit le dossier peut le retirer
 *                     du partage ; seul le médecin qui le garde le partage à nouveau. S'il n'a plus de
 *                     compte, l'administrateur du cabinet d'avant le rend au cabinet.
 */

const BATCH_MS = 15_000; // un appel reste bien sous la limite de durée d'une fonction
const PAGE = 5000;
/** Leurs anciennes lignes suivent la personne qui a agi. */
const JOURNALS = ['DataAccessLog', 'AuditLog'];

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

/** Qui quitte un cabinet ne lit plus la suite de ses conversations, ni les alertes sur ses patients. */
// deno-lint-ignore no-explicit-any
async function leaveBehind(db: any, person: Person, colleagues: string[]): Promise<void> {
  for (const entity of ['MessageThread', 'InternalMessage']) {
    for (let skip = 0; ;) {
      const page = await db[entity].filter({ participants: person.email }, 'created_date', 500, skip);
      const shared = page.filter((record: { participants: string[] }) => record.participants.some((email) => colleagues.includes(email)));
      for (const record of shared) await db[entity].update(record.id, { participants: record.participants.filter((email: string) => email !== person.email) });
      if (page.length < 500) break;
      skip += page.length - shared.length;
    }
  }
  const alerts = await db.Notification.filter({
    recipient_email: person.email, $or: [{ patient_id: { $nin: [null, ''] } }, { patient_name: { $nin: [null, ''] } }],
  }, 'created_date', PAGE);
  const patients = new Map<string, Record<string, unknown>>();
  for (const ids of batches<string>([...new Set<string>(alerts.map((alert: { patient_id: string }) => alert.patient_id).filter(Boolean))])) {
    (await db.Patient.filter({ id: { $in: ids } }, 'created_date', ids.length)).forEach((patient: { id: string }) => patients.set(patient.id, patient));
  }
  for (const alert of alerts) {
    const patient = patients.get(alert.patient_id);
    if (!patient || !canOpenPatient(person, patient)) await db.Notification.delete(alert.id);
  }
}

const nameOf = (person: Person) => person.full_name || person.email;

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
      cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, action, target_entity: 'Cabinet', target_id: id,
      details: JSON.stringify(details), timestamp: new Date().toISOString(),
    });

    switch (body.action) {
      case 'members': {
        if (!isMember(user)) return Response.json({ members: [] });
        const [colleagues, cabinet] = await Promise.all([
          db.User.filter({ cabinet_id: user.cabinet_id, cabinet_membre: 'oui' }, 'full_name', 200),
          db.Cabinet.get(user.cabinet_id).catch(() => null),
        ]);
        return Response.json({
          pending: !!cabinet && cabinet.rattachement !== ATTACH_VERSION,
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
        if (targetId !== user.id && target.cabinet_id && target.cabinet_id !== user.cabinet_id) return forbidden("Cette personne travaille dans un autre cabinet : son administrateur s'en charge");
        const number = digits.replace(/^(\d)(\d{5})(\d{2})(\d{3})$/, '$1-$2-$3-$4');
        const before = digitsOf(target.numero_inami);
        if (before === digits) return Response.json({ numero_inami: number });
        if (before && user.role !== 'admin') return forbidden("Votre numéro INAMI est déjà enregistré. Seul l'administrateur peut le corriger.");
        // Les huit premiers chiffres désignent la personne, les trois derniers sa qualification.
        const taken = users.some((u: { id: string; numero_inami?: string }) => u.id !== targetId && digitsOf(u.numero_inami).slice(0, 8) === digits.slice(0, 8));
        if (taken) return bad("Ce numéro INAMI est déjà utilisé par un autre compte. Vérifiez-le, ou parlez-en à l'administrateur.", 409);

        await db.User.update(targetId, { numero_inami: number });
        await db.AuditLog.create({
          cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, action: 'INAMI_NUMBER_SET', target_entity: 'User', target_id: targetId,
          details: JSON.stringify({ avant: before || null, apres: digits }), timestamp: new Date().toISOString(),
        });
        return Response.json({ numero_inami: number });
      }

      case 'set_role': {
        if (user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const target = await db.User.get(asId(body.user_id)).catch(() => null);
        if (!target) return bad('Compte introuvable', 404);
        if (!['admin', 'editor', 'user'].includes(body.role)) return bad('Rôle inconnu');
        // Avec les droits de l'administrateur, pas ceux du serveur : Base44 garde ses propres contrôles.
        await base44.entities.User.update(target.id, { role: body.role });
        // Une autorisation donnée pour l'ancien rôle ne doit pas revenir avec lui.
        if (target.role !== body.role) await endMandates(db, target, user.email);
        await db.AuditLog.create({
          cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, action: 'SERVER_ROLE_CHANGED', target_entity: 'User', target_id: target.id,
          details: JSON.stringify({ avant: target.role, apres: body.role }), timestamp: new Date().toISOString(),
        });
        return Response.json({ role: body.role });
      }

      case 'use_google': {
        if (user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const home = practiceStamp(user).cabinet_id;
        const [config] = await db.CabinetConfig.list('created_date', 1);
        const owner = config?.google_calendar_cabinet_id;
        if (owner && owner !== home) return forbidden('Google Agenda sert déjà à un autre cabinet');
        const values = { google_calendar_enabled: body.on === true, google_calendar_cabinet_id: body.on === true ? home : '' };
        if (config) await db.CabinetConfig.update(config.id, values);
        else await db.CabinetConfig.create(values);
        return Response.json(values);
      }

      case 'delete_cabinet': {
        if (user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const id = asId(body.cabinet_id);
        if (!(await db.Cabinet.get(id).catch(() => null))) return bad('Cabinet introuvable', 404);
        const [[someone], [patient]] = await Promise.all([db.User.filter({ cabinet_id: id }, 'email', 1), db.Patient.filter({ cabinet_id: id }, 'created_date', 1, 0, ['id'])]);
        if (someone || patient) return bad(someone ? 'Des personnes travaillent encore dans ce cabinet' : 'Des dossiers de patients appartiennent encore à ce cabinet', 409);
        await db.Cabinet.delete(id);
        await journal('CABINET_DELETED', id, {});
        return Response.json({ deleted: true });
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

        // Personne n'ouvre les dossiers d'un cabinet sans quelqu'un qui les suit déjà et qui en est prévenu.
        const present = users.filter((u: { cabinet_id?: string }) => u.cabinet_id === cabinet.id);
        const staying = present.filter((u: { id: string }) => wanted.has(u.id));
        if (added.length && present.length && !staying.length) {
          return bad('Gardez au moins une personne qui y travaille déjà. Pour remplacer toute l\'équipe, ajoutez d\'abord les nouvelles personnes, puis retirez les anciennes.');
        }
        if (added.length && !present.length && (await db.Patient.filter({ cabinet_id: cabinet.id }, 'created_date', 1, 0, ['id'])).length) {
          const authors = { $or: [{ created_by_id: { $in: chosen.map((u: { id: string }) => u.id) } }, { created_by: { $in: chosen.map((u: { email: string }) => u.email) } }] };
          const known = await db.Patient.filter({ $and: [{ cabinet_id: cabinet.id }, authors] }, 'created_date', 1, 0, ['id']);
          if (!known.length) return bad('Ce cabinet a déjà des dossiers. Choisissez aussi un médecin qui les suivait.');
        }

        // Les départs d'abord : en cas d'échec ensuite, personne ne garde un accès de trop.
        const removed = present.filter((u: { id: string }) => !wanted.has(u.id));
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
          await endMandates(db, u, user.email);
          await forgetAgendaLinks(db, u);
          await leaveBehind(db, { ...u, cabinet_id: '', cabinet_membre: '' }, present.filter(({ id }: { id: string }) => id !== u.id).map((other: { email: string }) => other.email));
        }
        for (const u of added) await db.User.update(u.id, { cabinet_id: cabinet.id, cabinet_membre: 'oui' });
        await db.Cabinet.update(cabinet.id, { medecins: chosen.filter(isDoctor).map((u: { email: string }) => u.email), ...(added.length && { rattachement: 0 }) });
        // Personne n'entre dans un cabinet ni n'en sort sans que les autres le sachent.
        const names = (people: Person[]) => people.map(nameOf).join(', ');
        const team = [
          added.length && `Arrivée : ${names(added)}.`, removed.length && `Départ : ${names(removed)}.`,
          "Si ce n'est pas prévu, prévenez l'administrateur.",
        ].filter(Boolean).join(' ');
        const messages: [Person[], string][] = [
          [added.length || removed.length ? staying : [], team],
          [added, `Vous travaillez maintenant dans le cabinet « ${cabinet.nom} ». Vos dossiers y sont partagés, sauf ceux des patients qui refusent.`],
          [removed, `Vous ne faites plus partie du cabinet « ${cabinet.nom} ».`],
        ];
        const notices = messages.flatMap(([people, message]) => people.filter((u) => u.id !== user.id).map((u) => ({
          recipient_email: u.email, type: 'general', read: false, archived: false, title: 'Votre cabinet a changé', message,
        })));
        if (notices.length) await db.Notification.bulkCreate(notices).catch((error: Error) => console.error('Personnes non prévenues:', error?.message));

        await journal('CABINET_MEMBERS_SET', cabinet.id, {
          ajoutes: added.map((u: { email: string }) => u.email), retires: removed.map((u: { email: string }) => u.email),
          patients_informes: body.patients_informed === true,
        });
        return Response.json({ members: chosen.length, added: added.length, removed: removed.length });
      }

      case 'attach': {
        const cabinetId = asId(body.cabinet_id);
        if (user.role !== 'admin' && !(isMember(user) && user.cabinet_id === cabinetId)) return forbidden("Réservé à l'administrateur");
        const people = (await db.User.filter({ cabinet_id: cabinetId, cabinet_membre: 'oui' }, 'email', 200))
          .sort((a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1));
        const cabinet = cabinetId ? await db.Cabinet.get(cabinetId).catch(() => null) : null;
        if (!cabinet || people.length === 0) return bad('Ce cabinet ne compte encore personne');

        const memberIds = people.map((p: Person) => p.id);
        const memberEmails = people.map((p: Person) => p.email);
        const everyone: Person[] = await db.User.list('email', 1000);
        const others = everyone.filter((u) => !memberIds.includes(u.id));
        const outsiders = others.map((u) => u.email);
        // Un seul cabinet dans l'application : ce qu'a laissé une personne sans compte lui revient.
        const isOnlyOne = !others.some(isMember);

        // Ni les patients qui refusent le partage, ni ceux d'un médecin d'ailleurs, même si quelqu'un
        // du cabinet a écrit dans leur dossier ou l'a restauré.
        const closed = await allIds(db.Patient, {
          $or: [
            { cabinet_id: '' },
            { cabinet_id: { $nin: [null, cabinetId, ...memberIds] } },
            { $and: [{ cabinet_id: null }, isOnlyOne
              ? { $or: [{ created_by_id: { $in: others.map((u) => u.id) } }, { created_by: { $in: outsiders } }] }
              : { $and: [{ created_by_id: { $nin: memberIds } }, { created_by: { $nin: memberEmails } }] }] },
          ],
        });
        // Fiches qui ne sont pas encore dans un cabinet : sans valeur, ou au nom d'une personne d'ici.
        const unattached = [null, ...memberIds];
        const authors: (Person | null)[] = [...people, ...(isOnlyOne ? [null] : [])];
        const steps: { entity: string; person: Person | null }[] = [...ATTACH_ORDER, ...JOURNALS].flatMap((entity) => authors.map((person) => ({ entity, person })));
        const start = Date.now();
        // L'avancement vient du serveur : un navigateur ne peut ni sauter une étape ni se dire fini. Si
        // l'équipe change entre deux appels, tout recommence.
        const who = `${ATTACH_VERSION} ${authors.map((person) => person?.id || '-').join(' ')}`;
        const progress = cabinet.rattachement_suivi;
        let step = progress?.qui === who ? progress.etape || 0 : 0;
        let attached = 0;
        while (step < steps.length && Date.now() - start < BATCH_MS) {
          const { entity, person } = steps[step];
          if (JOURNALS.includes(entity)) {
            if (person) await updateAll(db[entity], { cabinet_id: null, user_email: person.email }, { cabinet_id: cabinetId });
            step += 1;
            continue;
          }
          const isMedical = FOLLOWING_PATIENT.includes(entity);
          if (!person) {
            const everybody = everyone.map((u) => u.id);
            attached += await updateAll(db[entity], {
              $and: [
                { cabinet_id: null }, { created_by_id: { $nin: everybody } }, { created_by: { $nin: everyone.map((u) => u.email) } },
                ...(isMedical && closed.length ? [{ patient_id: { $nin: closed } }] : []),
                ...(NAMED_FIELDS[entity] || []).map((field) => ({ [field]: { $nin: outsiders } })),
              ],
            }, { cabinet_id: cabinetId });
            step += 1;
            continue;
          }
          const named = NAMED_FIELDS[entity] || [];
          const notOutsiders = outsiders.length ? named.map((field) => ({ [field]: { $nin: outsiders } })) : [];
          attached += await updateAll(db[entity], {
            $and: [
              { $or: [{ created_by_id: person.id }, { created_by: person.email }, { cabinet_id: person.id }, ...named.map((field) => ({
                $and: [{ [field]: person.email }, { $or: [{ created_by_id: { $nin: others.map((u) => u.id) } }, { created_date: { $lt: SEPARATED_SINCE } }] }],
              }))] },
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
          for (const entity of FOLLOWING_PATIENT) await updateAll(db[entity], { patient_id: id, cabinet_id: cabinetId }, { cabinet_id: keeperId });
        }
        const next = step < steps.length ? step : null;
        // Les liens de parenté en dernier : ils dépendent du choix de deux patients.
        if (next === null) await moveFamilyLinks(db, { cabinet_id: { $in: [...unattached, '', cabinetId] } });
        if (next === null) {
          await db.Cabinet.update(cabinetId, { rattachement: ATTACH_VERSION, rattachement_suivi: { qui: who, etape: 0 } });
          await journal('CABINET_RECORDS_SHARED', cabinetId, { termine: true });
        } else await db.Cabinet.update(cabinetId, { rattachement_suivi: { qui: who, etape: next } });
        return Response.json({ attached, next, total: steps.length });
      }

      case 'share_patient': {
        if (!isDoctor(user)) return forbidden();
        const patient = await db.Patient.get(asId(body.patient_id)).catch(() => null);
        if (!patient) return bad('Dossier introuvable', 404);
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
        const holder = isPrivate ? await personById(keeperOf(patient)) : null;
        const isLeftBehind = isPrivate && !holder && user.role === 'admin' && isMember(user) && patient.partage_cabinet_id === user.cabinet_id;
        if (!isLeftBehind && !(isPrivate ? isKeeper : isColleague || (isOwn && (owner ? owner.id === user.id : isCreator)))) {
          return forbidden(isCreator && !isPrivate
            ? 'Ce dossier est suivi par votre ancien cabinet : demandez-lui de noter ce choix'
            : "Vous n'avez pas accès à ce dossier");
        }

        // Le dossier reste au médecin qui l'a créé s'il suit encore le patient ici, sinon à celui qui note le refus.
        const creatorStays = !!creator && isDoctor(creator)
          && (isOwn || (isMember(creator) && creator.cabinet_id === patient.cabinet_id));
        const keeper: Person | null = isPrivate
          ? holder
          : owner || (creatorStays ? creator : user);
        if (wantsShared && !isPrivate && !isOwn) return Response.json({ shared: true, kept: 0 });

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
        for (const entity of FOLLOWING_PATIENT) {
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
          cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, patient_id: patient.id, action: 'UPDATE', resource_type: 'Partage du dossier', resource_id: patient.id,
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
