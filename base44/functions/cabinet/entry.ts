import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { asId, asText, readBody } from '../../shared/input.ts';
import { forgetAgendaLinks } from '../../shared/agendaLinks.ts';
import { answerers, canAnswerDeparture, currentDeparture } from '../../shared/departure.ts';
import { askAgreement, askDoctors, canAnswer, doctorsIn, missingAgreements, rememberDoctors, roleAgreement } from '../../shared/entries.ts';
import { endInternships, setTrainee, supervisorOf, traineesOf } from '../../shared/internship.ts';
import { notifyPerson } from '../../shared/notify.ts';
import { endMandates } from '../../shared/officeBilling.ts';
import {
  ATTACH_ORDER, ATTACH_VERSION, canOpenPatient, familyHome, FOLLOWING_PATIENT, isMember, keeperOf, NAMED_FIELDS, PATIENT_RECORDS,
  practiceStamp, SEPARATED_SINCE, TEAM_ENTITIES,
} from '../../shared/practice.ts';
import { applyInvites, fieldsOf, givesMore, POSTS, postOf, readPost } from '../../shared/staff.ts';
import { steady } from '../../shared/steady.ts';

/**
 * Le cabinet : qui y travaille, et quels dossiers y sont partagés.
 *
 * Actions :
 *  - members        : collègues de l'appelant (nom, e-mail, rôle, métier), et `pending` s'il reste d'anciennes
 *                     fiches à rattacher
 *  - letterheads    : en-tête et numéro de compte des médecins du cabinet, pour écrire en leur nom
 *  - trainees       : médecins du cabinet, et lesquels sont les assistants de l'appelant ; son maître de stage s'il en a un
 *  - set_trainee    : un maître de stage autorise son assistant à attester en son nom, ou l'arrête (shared/internship.ts)
 *  - supervisor     : ce qu'il faut du maître de stage de l'appelant pour calculer et imprimer une attestation
 *  - departure      : où en est la demande de départ de l'appelant, et celles auxquelles il peut répondre (shared/departure.ts)
 *  - ask_departure, cancel_departure, answer_departure : demander à partir avec ses patients DMG, y renoncer, répondre
 *  - set_inami      : enregistre le numéro INAMI d'un médecin. Il encode le sien une première
 *                     fois ; ensuite seul l'administrateur le corrige, car il signe ses ordonnances
 *  - set_account    : l'appelant enregistre son propre numéro de compte. Aucun autre chemin ne l'écrit : il part sur
 *                     ses factures
 *  - set_role       : administrateur, change le métier d'une personne (shared/staff.ts) ; ses autorisations de facturer
 *                     prennent fin. Plus de droits pour un membre : un médecin de son cabinet doit l'accepter
 *  - invite_post    : administrateur, retient le métier choisi en invitant quelqu'un ; sans adresse, donne les leurs aux
 *                     comptes arrivés depuis
 *  - use_google     : administrateur, réserve le compte Google de l'app à son cabinet, ou le libère
 *  - delete_cabinet : administrateur, efface un cabinet vide
 *  - set_members    : administrateur, choisit les personnes du cabinet et confirme que les
 *                     patients sont informés du partage. Toutes les personnes concernées sont
 *                     prévenues, et une au moins de celles qui y travaillent doit rester. Une arrivée attend
 *                     l'accord d'un médecin du cabinet, sauf si c'est lui qui l'ajoute (shared/entries.ts)
 *  - entries        : demandes auxquelles l'appelant peut répondre ; pour l'administrateur, celles en attente
 *  - answer_entry   : accepte ou refuse une de ces demandes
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

/** Un IBAN dont la clé de contrôle est juste (ISO 7064, modulo 97). */
function isIban(value: string): boolean {
  const compact = value.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact) || (compact.startsWith('BE') && compact.length !== 16)) return false;
  const digits = (compact.slice(4) + compact.slice(0, 4)).replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1;
}

/** Ce qui figure sur le papier à lettres d'un médecin, et rien d'autre de son compte. */
const LETTERHEAD = ['id', 'full_name', 'email', 'specialite', 'numero_inami', 'adresse_cabinet', 'telephone_cabinet', 'site_web', 'iban', 'bic', 'logo_url'];

/** Ce qu'il faut du maître de stage pour calculer et imprimer une attestation en son nom. */
const BILLED_AS = ['id', 'full_name', 'email', 'specialite', 'numero_inami', 'is_conventionne', 'iban', 'adresse_cabinet', 'telephone_cabinet', 'prestations_habituelles', 'mode_paiement_habituel'];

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

/** Écrit le nouveau métier. Les deux champs sont verrouillés : passer par une autre voie contournerait l'accord. */
// deno-lint-ignore no-explicit-any
async function changeRole(db: any, target: Person, post: string, by: Person): Promise<void> {
  const cabinet = isMember(target) ? await db.Cabinet.get(target.cabinet_id).catch(() => null) : null;
  // Avant : le dernier médecin d'un cabinet peut perdre ce rôle.
  if (cabinet) await rememberDoctors(db, cabinet);
  await db.User.update(target.id, fieldsOf(post));
  // Une autorisation donnée pour l'ancien rôle ne doit pas revenir avec lui.
  await endMandates(db, target, by.email);
  await endInternships(db, target, by.email);
  await db.AuditLog.create({
    cabinet_id: practiceStamp(by).cabinet_id, user_email: by.email, action: 'SERVER_ROLE_CHANGED', target_entity: 'User', target_id: target.id,
    details: JSON.stringify({ avant: postOf(target), apres: post }), timestamp: new Date().toISOString(),
  });
}

/** Ouvre le cabinet à ces personnes. Leurs dossiers se rattachent ensuite, par `attach`. */
// deno-lint-ignore no-explicit-any
async function enter(db: any, cabinet: any, people: Person[]): Promise<void> {
  if (!people.length) return;
  for (const { id } of people) await db.User.update(id, { cabinet_id: cabinet.id, cabinet_membre: 'oui' });
  const team = await db.User.filter({ cabinet_id: cabinet.id, cabinet_membre: 'oui' }, 'email', 200);
  await db.Cabinet.update(cabinet.id, { medecins: team.filter(isDoctor).map((u: Person) => u.email), rattachement: 0, rattachement_suivi: { qui: '', etape: 0 } });
  await rememberDoctors(db, cabinet);
}

/** Prévient chacun : l'équipe d'une arrivée ou d'un départ, la personne de ce qui change pour elle. */
// deno-lint-ignore no-explicit-any
async function announce(db: any, cabinet: any, { staying, added, removed, by }: { staying: Person[]; added: Person[]; removed: Person[]; by: Person }): Promise<void> {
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
  const notices = messages.flatMap(([people, message]) => people.filter((u) => u.id !== by.id).map((u) => ({
    recipient_email: u.email, type: 'general', read: false, archived: false, title: 'Votre cabinet a changé', message,
  })));
  if (notices.length) await db.Notification.bulkCreate(notices).catch((error: Error) => console.error('Personnes non prévenues:', error?.message));
}

const familyOf = (ids: string[]) => ({ $or: [{ patient_id: { $in: ids } }, { related_patient_id: { $in: ids } }] });

type Person = { id: string; email: string; full_name?: string; role?: string; fonction?: string; cabinet_id?: string; cabinet_membre?: string };

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);

    const db = steady(base44.asServiceRole.entities);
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
          members: colleagues.map(({ id, email, full_name, role, fonction }: Record<string, string>) => ({ id, email, full_name, role, ...(role === 'user' && { fonction: fonction || '' }) })),
        });
      }

      case 'letterheads': {
        if (!isMember(user)) return Response.json({ doctors: [] });
        const people = await db.User.filter({ cabinet_id: user.cabinet_id, cabinet_membre: 'oui' }, 'full_name', 200);
        return Response.json({
          doctors: people.filter(isDoctor).map((person: Record<string, unknown>) => Object.fromEntries(LETTERHEAD.map((field) => [field, person[field] ?? '']))),
        });
      }

      case 'supervisor': {
        const supervisor = isDoctor(user) && isMember(user) ? await supervisorOf(db, user) : null;
        return Response.json({ supervisor: supervisor && Object.fromEntries(BILLED_AS.map((field) => [field, supervisor[field]])) });
      }

      case 'trainees':
      case 'set_trainee': {
        if (!isDoctor(user)) return forbidden();
        if (!isMember(user)) return Response.json({ people: [], supervisor: null });
        const [colleagues, mine, supervisor] = await Promise.all([
          db.User.filter({ cabinet_id: user.cabinet_id, cabinet_membre: 'oui' }, 'full_name', 200), traineesOf(db, [user.id]), supervisorOf(db, user),
        ]);
        const others = colleagues.filter((person: Person) => isDoctor(person) && person.id !== user.id);
        const nameOf = (person: Person) => person.full_name || person.email;
        if (body.action === 'trainees') {
          return Response.json({
            people: others.map((person: Person) => ({ id: person.id, full_name: nameOf(person), since: mine.find((link) => link.person.id === person.id)?.since || null })),
            supervisor: supervisor && { id: supervisor.id, full_name: nameOf(supervisor as Person) },
          });
        }
        const trainee = others.find(({ id }: Person) => id === asId(body.user_id));
        if (!trainee) return bad('Choisissez un médecin de votre cabinet', 404);
        const isOn = body.on === true;
        if (isOn) {
          if (supervisor) return bad("Vous êtes vous-même assistant : vous ne pouvez pas être maître de stage.", 409);
          if (!user.numero_inami) return bad("Enregistrez d'abord votre numéro INAMI : il figure sur chaque attestation.", 409);
          if (!trainee.numero_inami) return bad("Ce médecin doit d'abord enregistrer son numéro INAMI : l'attestation le cite aussi.", 409);
          const current = await supervisorOf(db, trainee);
          if (current && current.id !== user.id) return bad('Ce médecin a déjà un maître de stage, qui doit d\'abord arrêter le lien.', 409);
          if ((await traineesOf(db, [trainee.id])).length) return bad('Ce médecin est lui-même maître de stage.', 409);
        }
        await setTrainee(db, user, trainee, isOn);
        await journal(isOn ? 'SERVER_INTERNSHIP_STARTED' : 'SERVER_INTERNSHIP_ENDED', user.cabinet_id, { assistant: trainee.email });
        await notifyPerson(db, trainee.email, {
          title: isOn ? 'Vous avez un maître de stage' : 'Stage terminé', link: 'ProfilMedecin?onglet=cabinet',
          message: isOn ? `Dr ${nameOf(user)} vous autorise à attester en son nom. Rechargez la page : vous choisissez « Au nom de » dans chaque attestation.`
            : `Dr ${nameOf(user)} ne vous autorise plus à attester en son nom.`,
        });
        return Response.json({ on: isOn });
      }

      case 'departure': {
        const [mine, waiting] = await Promise.all([
          currentDeparture(db, user), user.role === 'admin' ? db.DepartureRequest.filter({ statut: 'demandee' }, 'demande_le', 200) : [],
        ]);
        // deno-lint-ignore no-explicit-any
        const open = waiting.filter((request: any) => canAnswerDeparture(user, request));
        // deno-lint-ignore no-explicit-any
        const people = open.length ? await db.User.filter({ id: { $in: open.map((request: any) => request.medecin_id) } }, 'email', 200) : [];
        return Response.json({
          mine: mine && { id: mine.id, state: mine.statut, asked_at: mine.demande_le, answered_at: mine.repondu_le || null, answered_by: mine.repondu_par || '' },
          // deno-lint-ignore no-explicit-any
          to_answer: open.map((request: any) => {
            const doctor = people.find(({ id }: Person) => id === request.medecin_id);
            return { id: request.id, name: doctor ? nameOf(doctor) : request.medecin_email, count: request.nombre || 0, note: request.mot || '', asked_at: request.demande_le };
          }),
        });
      }

      case 'ask_departure': {
        if (!isDoctor(user)) return forbidden();
        if (!isMember(user)) return bad("Vous n'êtes dans aucun cabinet : vos dossiers sont déjà à vous seul.", 409);
        if (body.informed !== true) return bad("Vos patients doivent d'abord être informés.");
        const last = await currentDeparture(db, user);
        if (last && last.statut !== 'refusee') return Response.json({ id: last.id });
        const admins = await answerers(db, user);
        if (!admins.length) return bad("Aucun autre administrateur ne peut répondre. Écrivez à FluxMed avec le bouton « Feedback ».", 409);
        const count = Math.min(100_000, Math.max(0, Math.trunc(Number(body.count) || 0)));
        const request = await db.DepartureRequest.create({
          cabinet_id: user.cabinet_id, medecin_id: user.id, medecin_email: user.email, nombre: count,
          mot: String(body.note ?? '').trim().slice(0, 500), statut: 'demandee', demande_le: new Date().toISOString(),
        });
        await journal('SERVER_DEPARTURE_ASKED', user.cabinet_id, { medecin: user.email, nombre: count });
        for (const admin of admins) {
          await notifyPerson(db, admin.email, {
            title: 'Un médecin veut quitter le cabinet', link: 'Utilisateurs?onglet=cabinets',
            message: `Dr ${nameOf(user)} demande à partir avec ses patients DMG (${count}). Parlez-en ensemble, puis répondez dans Utilisateurs, onglet Cabinets.`,
          });
        }
        return Response.json({ id: request.id });
      }

      case 'cancel_departure': {
        const last = await currentDeparture(db, user);
        if (!last) return bad('Demande introuvable', 404);
        await db.DepartureRequest.update(last.id, { statut: 'annulee' });
        await journal('SERVER_DEPARTURE_CANCELLED', user.cabinet_id as string, { medecin: user.email });
        return Response.json({ success: true });
      }

      case 'answer_departure': {
        const request = await db.DepartureRequest.get(asId(body.request_id)).catch(() => null);
        if (!request || !canAnswerDeparture(user, request)) return bad("Cette demande n'attend plus votre réponse", 404);
        const isAccepted = body.accept === true;
        await db.DepartureRequest.update(request.id, { statut: isAccepted ? 'acceptee' : 'refusee', repondu_le: new Date().toISOString(), repondu_par: nameOf(user) });
        await journal(isAccepted ? 'SERVER_DEPARTURE_ACCEPTED' : 'SERVER_DEPARTURE_REFUSED', request.cabinet_id, { medecin: request.medecin_email });
        await notifyPerson(db, request.medecin_email, {
          title: isAccepted ? 'Votre départ est accepté' : 'Votre départ est refusé', link: 'Statistiques?onglet=dmg',
          message: isAccepted ? `${nameOf(user)} a accepté. Vous pouvez télécharger les dossiers de vos patients DMG dans Statistiques.` : `${nameOf(user)} a refusé pour l'instant. Parlez-en ensemble, puis demandez à nouveau.`,
        });
        return Response.json({ accepted: isAccepted });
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

      case 'set_account': {
        const iban = asText(body.iban, 50);
        const bic = asText(body.bic, 20);
        if (iban && !isIban(iban)) return bad("Ce numéro de compte n'est pas correct.");
        if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/i.test(bic.replace(/\s/g, ''))) return bad("Ce code BIC n'est pas correct.");
        await db.User.update(user.id, { iban, bic });
        await journal('SERVER_ACCOUNT_NUMBER_SET', practiceStamp(user).cabinet_id, {});
        return Response.json({ iban, bic });
      }

      case 'set_role': {
        if (user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const target = await db.User.get(asId(body.user_id)).catch(() => null);
        if (!target) return bad('Compte introuvable', 404);
        const post = readPost(body.role);
        if (!post) return bad('Rôle inconnu');
        // Une nouvelle décision remplace celle qui attendait.
        for (const { id } of await db.CabinetEntry.filter({ user_id: target.id, sorte: 'role' }, 'created_date', 50)) await db.CabinetEntry.delete(id);
        if (postOf(target) === post) return Response.json({ role: target.role, poste: post });
        const agreement = await roleAgreement(db, target, post, user);
        if (agreement === 'refused') return bad("Son cabinet a des dossiers mais plus de médecin. Faites d'abord revenir un médecin qui y travaillait.", 409);
        if (agreement === 'cabinet') {
          await askAgreement(db, await db.Cabinet.get(target.cabinet_id), target, { sorte: 'role', role: post, attend: ['cabinet'] }, user);
          await journal('CABINET_ENTRY_ASKED', target.cabinet_id, { personne: target.email, role: post });
          return Response.json({ role: target.role, waiting: true });
        }
        await changeRole(db, target, post, user);
        const now = await db.User.get(target.id);
        if (!isMember(target) && isMember(now) && await roleAgreement(db, { ...now, role: target.role, fonction: target.fonction }, post, user) !== 'none') {
          // Elle vient d'entrer dans un cabinet, avec l'accord d'un médecin pour son ancien rôle.
          await db.User.update(target.id, { role: target.role, fonction: target.fonction || '' });
          return bad("Cette personne vient d'entrer dans un cabinet. Rechargez la page, puis recommencez.", 409);
        }
        return Response.json({ role: POSTS[post].role, poste: post });
      }

      case 'invite_post': {
        if (user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const email = asText(body.email, 200).toLowerCase();
        if (email) {
          const post = readPost(body.role);
          if (!email.includes('@') || POSTS[post]?.role !== 'user') return bad('Rôle inconnu');
          for (const { id } of await db.StaffInvite.filter({ email }, 'created_date', 50)) await db.StaffInvite.delete(id);
          await db.StaffInvite.create({ email, poste: post, demande_par: user.id });
        }
        await applyInvites(db);
        return Response.json({ done: true });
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
        for (const entry of await db.CabinetEntry.filter({ cabinet_id: id }, 'created_date', 200)) await db.CabinetEntry.delete(entry.id);
        await journal('CABINET_DELETED', id, {});
        return Response.json({ deleted: true });
      }

      case 'set_members': {
        if (user.role !== 'admin') return forbidden("Réservé à l'administrateur");
        const cabinet = await db.Cabinet.get(asId(body.cabinet_id)).catch(() => null);
        if (!cabinet) return bad('Cabinet introuvable', 404);
        const wanted = new Set(Array.isArray(body.user_ids) ? body.user_ids.map(asId) : []);
        await applyInvites(db);
        const users = await db.User.list('email', 1000);
        const chosen = users.filter((u: { id: string }) => wanted.has(u.id));
        if (chosen.length !== wanted.size) return bad('Une des personnes choisies est introuvable');

        const elsewhere = chosen.find((u: { cabinet_id?: string }) => u.cabinet_id && u.cabinet_id !== cabinet.id);
        if (elsewhere) return bad(`${elsewhere.full_name || elsewhere.email} fait déjà partie d'un autre cabinet`);

        // Une demande en attente reste telle quelle, sauf si la personne n'est plus choisie.
        const asked = await db.CabinetEntry.filter({ cabinet_id: cabinet.id }, 'created_date', 200);
        const isWaiting = (id: string) => asked.some((entry: { user_id: string; sorte: string }) => entry.user_id === id && entry.sorte === 'entree');
        const arriving = chosen.filter((u: { cabinet_membre?: string }) => u.cabinet_membre !== 'oui');
        const added = arriving.filter((u: { id: string }) => !isWaiting(u.id));
        if (added.length > 0 && chosen.length > 1 && body.patients_informed !== true) {
          return bad('Confirmez que les patients sont informés du partage de leur dossier');
        }

        // Personne n'ouvre les dossiers d'un cabinet sans quelqu'un qui les suit déjà et qui en est prévenu.
        const present = users.filter((u: { cabinet_id?: string }) => u.cabinet_id === cabinet.id);
        const staying = present.filter((u: { id: string }) => wanted.has(u.id));
        if (added.length && present.length && !staying.length) {
          return bad('Gardez au moins une personne qui y travaille déjà. Pour remplacer toute l\'équipe, ajoutez d\'abord les nouvelles personnes, puis retirez les anciennes.');
        }
        const missing = await missingAgreements(db, cabinet, user, added);
        if (!missing) return bad('Ce cabinet a déjà des dossiers. Choisissez aussi un médecin qui y travaillait.');
        const entering = added.filter((u: { id: string }) => !missing.get(u.id)!.length);
        const waiting = added.filter((u: { id: string }) => missing.get(u.id)!.length);
        await rememberDoctors(db, cabinet);
        for (const entry of asked) if (!wanted.has(entry.user_id)) await db.CabinetEntry.delete(entry.id);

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
          await endInternships(db, u, user.email);
          await forgetAgendaLinks(db, u);
          await leaveBehind(db, { ...u, cabinet_id: '', cabinet_membre: '' }, present.filter(({ id }: { id: string }) => id !== u.id).map((other: { email: string }) => other.email));
        }
        await db.Cabinet.update(cabinet.id, { medecins: staying.filter(isDoctor).map((u: { email: string }) => u.email) });
        await enter(db, cabinet, entering);
        await rememberDoctors(db, cabinet);
        for (const u of waiting) await askAgreement(db, cabinet, u, { sorte: 'entree', role: postOf(u), attend: missing.get(u.id)! }, user);
        await announce(db, cabinet, { staying, added: entering, removed, by: user });

        const emails = (people: { email: string }[]) => people.map(({ email }) => email);
        await journal('CABINET_MEMBERS_SET', cabinet.id, {
          ajoutes: emails(entering), en_attente: emails(waiting), retires: emails(removed), patients_informes: body.patients_informed === true,
        });
        return Response.json({ members: staying.length + entering.length, added: entering.length, removed: removed.length, waiting: arriving.length - entering.length });
      }

      case 'entries': {
        const mine = [{ user_id: user.id }, ...(isMember(user) ? [{ cabinet_id: user.cabinet_id }] : [])];
        const entries = await db.CabinetEntry.filter(user.role === 'admin' ? {} : { $or: mine }, 'created_date', 200);
        const people = new Map((await db.User.filter({ id: { $in: entries.map((e: { user_id: string }) => e.user_id) } }, 'email', 200)).map((u: Person) => [u.id, u]));
        const places = new Map((await db.Cabinet.filter({ id: { $in: entries.map((e: { cabinet_id: string }) => e.cabinet_id) } }, 'nom', 200)).map((c: { id: string }) => [c.id, c]));
        // deno-lint-ignore no-explicit-any
        const shown = entries.filter((e: any) => people.has(e.user_id) && places.has(e.cabinet_id)).map((e: any) => {
          const person = people.get(e.user_id) as Person;
          return {
            id: e.id, user_id: e.user_id, name: nameOf(person), email: person.email, sorte: e.sorte, role: readPost(e.role), before: postOf(person),
            cabinet_id: e.cabinet_id, cabinet: (places.get(e.cabinet_id) as { nom: string }).nom, answer: canAnswer(user, e),
          };
        });
        return Response.json({ entries: shown.filter((e: { answer: string }) => e.answer), waiting: user.role === 'admin' ? shown : [] });
      }

      case 'answer_entry': {
        const entry = await db.CabinetEntry.get(asId(body.entry_id)).catch(() => null);
        const side = entry ? canAnswer(user, entry) : '';
        if (!side) return bad("Cette demande n'attend plus votre réponse", 404);
        const [person, cabinet] = await Promise.all([db.User, db.Cabinet].map((entity, i) => entity.get([entry.user_id, entry.cabinet_id][i]).catch(() => null)));
        if (!person || !cabinet) {
          await db.CabinetEntry.delete(entry.id);
          return bad("Cette demande n'attend plus votre réponse", 404);
        }
        const trace = { personne: person.email, role: entry.role, sorte: entry.sorte };
        if (body.accept !== true) {
          await db.CabinetEntry.delete(entry.id);
          await journal('CABINET_ENTRY_REFUSED', cabinet.id, trace);
          const asker = await db.User.get(entry.demande_par).catch(() => null);
          if (asker) {
            await notifyPerson(db, asker.email, {
              title: 'Demande refusée', link: 'Utilisateurs',
              message: `${nameOf(user)} a refusé : rien ne change pour ${nameOf(person)} dans le cabinet « ${cabinet.nom} ».`,
            });
          }
          return Response.json({ accepted: false });
        }
        const isEntry = entry.sorte === 'entree';
        const asked = readPost(entry.role);
        if (isEntry ? person.cabinet_id && person.cabinet_id !== cabinet.id : person.cabinet_id !== cabinet.id) {
          await db.CabinetEntry.delete(entry.id);
          return bad('Cette personne travaille maintenant dans un autre cabinet', 409);
        }
        if (isEntry && postOf(person) !== asked) {
          // Le rôle décide de ce que la personne lira : l'accord portait sur un autre.
          const again = givesMore(asked, postOf(person)) && !entry.attend.includes('cabinet') && (await doctorsIn(db, cabinet.id)).length > 0;
          await db.CabinetEntry.update(entry.id, { role: postOf(person), ...(again && { attend: [...entry.attend, 'cabinet'] }) });
          return bad('Son rôle vient de changer. Vérifiez la demande, puis répondez à nouveau.', 409);
        }
        const isAgreed = entry.accord_cabinet === true || side === 'cabinet';
        const attend = entry.attend.filter((other: string) => other !== side);
        // Demandée quand le cabinet était vide : des médecins s'y sont peut-être installés depuis, avec leurs patients.
        if (isEntry && !attend.length && !isAgreed && (await doctorsIn(db, cabinet.id)).length) attend.push('cabinet');
        await journal('CABINET_ENTRY_ACCEPTED', cabinet.id, { ...trace, accord: side });
        if (attend.length) {
          await db.CabinetEntry.update(entry.id, { attend, accord_cabinet: isAgreed });
          if (attend.includes('cabinet') && !entry.attend.includes('cabinet')) await askDoctors(db, cabinet, person, entry.role);
          return Response.json({ accepted: true, waiting: true });
        }
        if (isEntry) {
          const staying = await db.User.filter({ cabinet_id: cabinet.id, cabinet_membre: 'oui' }, 'email', 200);
          await enter(db, cabinet, [person]);
          const now = await db.User.get(person.id);
          if (givesMore(asked, postOf(now))) {
            // Son rôle a grandi pendant la réponse : l'accord ne valait pas pour lui.
            await db.User.update(person.id, { cabinet_id: '', cabinet_membre: '' });
            await db.CabinetEntry.update(entry.id, { role: postOf(now), attend: ['cabinet'], accord_cabinet: false });
            return bad('Son rôle vient de changer. Vérifiez la demande, puis répondez à nouveau.', 409);
          }
          await announce(db, cabinet, { staying, added: [person], removed: [], by: user });
        } else {
          await changeRole(db, person, asked, user);
          await rememberDoctors(db, cabinet);
        }
        await db.CabinetEntry.delete(entry.id);
        return Response.json({ accepted: true, waiting: false });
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
        const looseIn = (entity: string) => (JOURNALS.includes(entity) ? [null] : TEAM_ENTITIES.includes(entity) ? [...unattached, ''] : unattached);
        const authors: (Person | null)[] = [...people, ...(isOnlyOne ? [null] : [])];
        const steps: { entity: string; person: Person | null }[] = [...ATTACH_ORDER, ...JOURNALS].flatMap((entity) => authors.map((person) => ({ entity, person })));
        const start = Date.now();
        // L'avancement vient du serveur : un navigateur ne peut ni sauter une étape ni se dire fini. Si
        // l'équipe change entre deux appels, tout recommence.
        const who = `${ATTACH_VERSION} ${authors.map((person) => person?.id || '-').join(' ')}`;
        const progress = cabinet.rattachement_suivi;
        let step = progress?.qui === who ? progress.etape || 0 : 0;
        let attached = 0;
        let checked = '';
        let failure: unknown = null;
        const runStep = async () => {
          const { entity, person } = steps[step];
          // Rien à rattacher pour cette sorte de fiche : une seule demande passe toutes ses étapes.
          if (entity !== checked) {
            checked = entity;
            const [loose] = await db[entity].filter({ cabinet_id: { $in: looseIn(entity) } }, 'created_date', 1, 0, ['id']);
            if (!loose) {
              while (steps[step]?.entity === entity) step += 1;
              return;
            }
          }
          if (JOURNALS.includes(entity)) {
            if (person) await updateAll(db[entity], { cabinet_id: null, user_email: person.email }, { cabinet_id: cabinetId });
            step += 1;
            return;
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
            return;
          }
          const named = NAMED_FIELDS[entity] || [];
          const notOutsiders = outsiders.length ? named.map((field) => ({ [field]: { $nin: outsiders } })) : [];
          attached += await updateAll(db[entity], {
            $and: [
              { $or: [{ created_by_id: person.id }, { created_by: person.email }, { cabinet_id: person.id }, ...named.map((field) => ({
                $and: [{ [field]: person.email }, { $or: [{ created_by_id: { $nin: others.map((u) => u.id) } }, { created_date: { $lt: SEPARATED_SINCE } }] }],
              }))] },
              { cabinet_id: { $in: looseIn(entity) } },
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
        };
        try {
          while (step < steps.length && Date.now() - start < BATCH_MS) await runStep();
        } catch (error) {
          failure = error;
        }
        // Un refus noté pendant ce temps l'emporte : les fiches reviennent au médecin qui garde le dossier.
        const known = new Set(closed);
        for (const id of (await allIds(db.Patient, { cabinet_id: '' })).filter((patientId) => !known.has(patientId))) {
          const keeperId = keeperOf(await db.Patient.get(id));
          for (const entity of FOLLOWING_PATIENT) await updateAll(db[entity], { patient_id: id, cabinet_id: cabinetId }, { cabinet_id: keeperId });
        }
        if (failure) {
          // Ce qui est déjà partagé reste acquis : l'essai suivant reprend à cette étape.
          console.error(`Rattachement arrêté à l'étape ${step} sur ${steps.length} (${steps[step].entity})`);
          await db.Cabinet.update(cabinetId, { rattachement_suivi: { qui: who, etape: step } }).catch(() => null);
          throw failure;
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
        if (patient.fusion_avec || patient.fusionne_dans) return bad("Ce dossier est en train d'être réuni avec un autre. Terminez d'abord, puis notez ce choix.", 409);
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

        // Les doubles archivés de ce patient suivent son choix.
        const merged = { fusionne_dans: patient.id };
        const files = { $in: [patient.id, ...await allIds(db.Patient, merged)] };
        // La fiche du patient d'abord pour un retrait, en dernier pour un partage : un collègue
        // ne voit jamais un dossier incomplet. La marque reste si la suite échoue.
        const refusal = { cabinet_id: '', partage_medecin_id: keeperId, partage_cabinet_id: origin };
        await db.Patient.update(patient.id, { ...note, partage_en_cours: true, ...(!wantsShared && refusal) });
        if (!wantsShared) await updateAll(db.Patient, { ...merged, cabinet_id: { $ne: '' } }, refusal);

        // Le dossier rejoint un autre cabinet que celui d'avant : ce qu'un médecin d'ailleurs y a écrit
        // ne suit pas, le médecin qui garde le dossier reste seul à le lire.
        const elsewhere = wantsShared && target !== origin
          ? (await db.User.filter({ cabinet_membre: 'oui' }, 'email', 1000)).filter((u: Person) => u.cabinet_id !== target).map((u: Person) => u.id)
          : [];
        let kept = 0;
        for (const entity of FOLLOWING_PATIENT) {
          if (elsewhere.length) kept += (await allIds(db[entity], { patient_id: files, cabinet_id: keeperId, created_by_id: { $in: elsewhere } })).length;
          await updateAll(db[entity], {
            patient_id: files, cabinet_id: { $in: belongs }, ...(elsewhere.length && { created_by_id: { $nin: elsewhere } }),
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
        if (wantsShared) await updateAll(db.Patient, { ...merged, cabinet_id: { $ne: target } }, choice);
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
