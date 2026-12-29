import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { brusselsDate } from '../../shared/brussels.ts';
import { featureEnabled } from '../../shared/features.ts';
import { asId, readBody } from '../../shared/input.ts';
import { nameOf } from '../../shared/names.ts';
import { notifyPerson } from '../../shared/notify.ts';
import { chatRefusal, hashLink, isBlocked, isLink, linkEnd, MAX_ATTEMPTS, MAX_PER_DAY, MAX_TEXT, newLink, SHOWN, videoLink } from '../../shared/patientChat.ts';
import { birthDateOf, isSame, nameShown, RE_DATE, refuseSlowly, responsibleName } from '../../shared/patientDoor.ts';
import { canWritePatient, keeperOf, practiceStamp } from '../../shared/practice.ts';
import { LANGUAGES, plainText } from '../../shared/questionnaires.ts';

/**
 * Messages entre un patient et son médecin.
 *
 * Avec la réservation en ligne et le questionnaire, c'est un des trois points d'entrée ouverts sans connexion.
 * Il opère en `asServiceRole`, donc hors de toute règle d'accès : ce fichier est la seule garde. Les deux
 * tables ne s'écrivent que d'ici ; les médecins du cabinet les lisent directement. Seule exception : un
 * administrateur qui remet une sauvegarde crée des lignes. Une ligne qui ne porte pas le cabinet du dossier est donc ignorée.
 *
 * Sans connexion, avec le lien secret et la date de naissance :
 *  - open  : ses messages, et ses prochaines consultations vidéo
 *  - send  : écrit au médecin
 *
 * Avec une session de médecin, pour un dossier qu'il suit encore :
 *  - start : ouvre la conversation, ou donne un nouveau lien. Le lien ne sort qu'une fois, l'ancien ne marche plus
 *  - write : écrit au patient
 *  - read  : note que les messages du patient sont lus
 *  - close : ferme la conversation. Les messages restent dans le dossier
 *
 * Le patient ne lit rien d'autre du dossier. Tout refus est le même, et prend le même temps. Éteint tant que
 * l'administrateur n'a pas allumé `patient_messages_enabled`, et fermé dès que le patient s'y oppose.
 */
const MAX_BODY = 20_000;
const RE_REF = /^[\w-]{16,64}$/;
const ENDED = ['Annulé', 'Reporté', 'Terminé'];

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const now = () => new Date().toISOString();
/** Cabinet, ou médecin, qui garde ce dossier : une conversation porte le même. */
const homeOf = (patient: Row): string => patient.cabinet_id || keeperOf(patient) || '';
const follows = (doctor: Row | undefined, patient: Row): boolean => !!doctor && isDoctor(doctor) && canWritePatient(doctor, patient);

/**
 * Conversation que désignent ce lien et cette date de naissance, ou `null`. L'essai est compté avant la
 * comparaison, et seulement si personne ne l'a compté entre-temps : des demandes envoyées ensemble ne
 * donnent pas d'essais en plus.
 */
async function findByLink(db: Row, body: Row): Promise<{ chat: Row; patient: Row } | null> {
  if (!isLink(body.code) || typeof body.birth_date !== 'string' || !RE_DATE.test(body.birth_date)) return null;
  const link_hash = await hashLink(body.code);

  for (let turn = 0; turn <= MAX_ATTEMPTS; turn += 1) {
    const [chat] = await db.PatientChat.filter({ link_hash }, '-created_date', 1);
    if (!chat || chat.status !== 'ouvert' || isBlocked(chat)) return null;
    const [patient] = await db.Patient.filter({ id: chat.patient_id }, 'created_date', 1);
    if (!patient || chatRefusal(patient) || chat.cabinet_id !== homeOf(patient)) return null;
    const { attempts, errors } = chat;
    const counted = await db.PatientChat.updateMany({ id: chat.id, attempts, errors }, { $set: { attempts: attempts + 1, errors: errors + 1 } });
    if (!counted.updated) continue;
    if (!isSame(birthDateOf(patient), body.birth_date)) return null;
    // La bonne date efface les erreurs à la suite, jamais leur total : sinon, chaque visite du patient rendrait cinq essais à un autre.
    const cleared = await db.PatientChat.updateMany({ id: chat.id, errors: errors + 1 }, { $set: { attempts: 0, errors } });
    if (!cleared.updated) await db.PatientChat.update(chat.id, { attempts: 0 });
    return { chat, patient };
  }
  return null;
}

/** Ce que la page du patient affiche. */
async function pageOf(db: Row, chat: Row, patient: Row): Promise<Row> {
  const [writer] = await db.User.filter({ email: chat.medecin_email }, 'created_date', 1);
  // Parti du cabinet, il ne montre plus rien ici : ni son nom, ni une vidéo.
  const doctor = follows(writer, patient) ? writer : null;
  const homes = [chat.cabinet_id, practiceStamp(doctor).cabinet_id].filter(Boolean);
  const today = brusselsDate();
  const [messages, planned, practice] = await Promise.all([
    // Par patient : après la réunion de deux dossiers, il y a deux conversations et une seule suite de messages.
    db.PatientChatMessage.filter({ patient_id: patient.id, cabinet_id: chat.cabinet_id }, '-sent_at', SHOWN),
    db.RendezVous.filter({ patient_id: chat.patient_id, type_consultation: 'Téléconsultation', date: { $gte: today } }, 'date', 20),
    responsibleName(db, chat.cabinet_id),
  ]);
  return {
    practice, doctor: nameShown(nameOf(doctor)),
    messages: messages.reverse().map((m: Row) => ({ id: m.id, from: m.from, name: nameShown(m.author_name), text: m.text, sent_at: m.sent_at })),
    visits: planned.filter((rdv: Row) => homes.includes(rdv.cabinet_id) && !ENDED.includes(rdv.statut) && videoLink(rdv.lien_video))
      .map((rdv: Row) => {
        const date = rdv.date.slice(0, 10);
        // Le jour même seulement : la salle sert souvent à plusieurs patients.
        return { date, time: String(rdv.heure_debut || '').slice(0, 5), link: date === today ? videoLink(rdv.lien_video) : '' };
      }),
  };
}

/** Qui prévenir : le médecin de la conversation. S'il ne suit plus ce patient, celui qui garde le dossier, sinon ses collègues. */
async function toWarn(db: Row, chat: Row, patient: Row): Promise<Row[]> {
  const one = async (query: Row) => (await db.User.filter(query, 'created_date', 1)).filter((person: Row) => follows(person, patient));
  const [first] = [...await one({ email: chat.medecin_email }), ...(keeperOf(patient) ? await one({ id: keeperOf(patient) }) : [])];
  if (first) return [first];
  return patient.cabinet_id ? (await db.User.filter({ cabinet_id: patient.cabinet_id }, 'created_date', 100)).filter((person: Row) => follows(person, patient)) : [];
}

/** Réponse au patient, ou `null` pour un refus sans explication. */
async function answerPatient(db: Row, body: Row): Promise<Response | null> {
  const found = await findByLink(db, body);
  if (!found) return null;
  const { chat, patient } = found;
  const language = LANGUAGES.includes(body.language) ? { language: body.language } : {};

  if (body.action === 'open') {
    if (!chat.opened_at || language.language) await db.PatientChat.update(chat.id, { opened_at: chat.opened_at || now(), ...language });
    const page = await pageOf(db, chat, patient);
    const shown = page.messages.filter((m: Row) => m.from === 'medecin').map((m: Row) => m.id);
    if (shown.length) await db.PatientChatMessage.updateMany({ id: { $in: shown }, read_at: { $in: [null, ''] } }, { $set: { read_at: now() } });
    return Response.json(page);
  }

  const text = typeof body.text === 'string' ? plainText(body.text) : '';
  if (!text || text.length > MAX_TEXT.patient || typeof body.ref !== 'string' || !RE_REF.test(body.ref)) return bad('Message vide ou trop long');
  // Déjà enregistré, mais la réponse du serveur s'est perdue : le même envoi est confirmé, pas doublé.
  if (!(await db.PatientChatMessage.filter({ chat_id: chat.id, from: 'patient', ref: body.ref }, 'created_date', 1)).length) {
    const recent = await db.PatientChatMessage.filter({ patient_id: patient.id, from: 'patient', sent_at: { $gte: new Date(Date.now() - 86_400_000).toISOString() } }, 'created_date', MAX_PER_DAY);
    if (recent.length >= MAX_PER_DAY) return bad('Trop de messages en un jour. Appelez le cabinet.', 429);
    await db.PatientChatMessage.create({ chat_id: chat.id, patient_id: chat.patient_id, cabinet_id: chat.cabinet_id, from: 'patient', text, sent_at: now(), ref: body.ref });
    // Un seul avis tant que rien n'est lu : dix messages de suite ne font pas dix avis.
    const { updated } = await db.PatientChat.updateMany({ id: chat.id, unread: { $ne: true } }, { $set: { unread: true } });
    await db.PatientChat.update(chat.id, { last_at: now(), last_from: 'patient' });
    for (const doctor of updated ? await toWarn(db, chat, patient) : []) {
      await notifyPerson(db, doctor.email, { title: 'Un patient vous a écrit', message: 'Lisez son message dans son dossier.', link: `/Patients?patient=${chat.patient_id}&tab=messages` });
    }
  }
  return Response.json({ success: true });
}

export default async function (req: Request): Promise<Response> {
  const startedAt = Date.now();
  try {
    const body = await readBody(req, MAX_BODY);
    const base44 = createClientFromRequest(req);
    const db = base44.asServiceRole.entities;
    const isOn = await featureEnabled(base44, 'patient_messages_enabled');
    if (body.action === 'open' || body.action === 'send') {
      if (!isOn) return bad('Les messages ne sont pas ouverts. Appelez le cabinet.', 503);
      return await answerPatient(db, body) || await refuseSlowly(startedAt, 'Lien ou date de naissance refusés');
    }

    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (!isDoctor(user)) return forbidden();
    const [patient] = asId(body.patient_id) ? await db.Patient.filter({ id: body.patient_id }, 'created_date', 1) : [];
    if (!patient || !canWritePatient(user, patient)) return bad('Dossier introuvable', 404);
    const home = homeOf(patient);
    const chats = await db.PatientChat.filter({ patient_id: patient.id, cabinet_id: home }, '-last_at', 20);
    const chat = chats.find((c: Row) => c.status === 'ouvert') || chats[0];
    const journal = (action: string) => db.AuditLog.create({
      cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, action, target_entity: 'PatientChat', target_id: patient.id,
      details: JSON.stringify({ patient_id: patient.id }), timestamp: now(),
    });

    if (body.action === 'read') {
      await db.PatientChat.updateMany({ patient_id: patient.id, unread: true }, { $set: { unread: false } });
      return Response.json({ success: true });
    }
    if (body.action === 'close') {
      await db.PatientChat.updateMany({ patient_id: patient.id, status: 'ouvert' }, { $set: { status: 'ferme', link_hash: '' } });
      await journal('PATIENT_CHAT_CLOSED');
      return Response.json({ success: true });
    }

    if (!isOn) return bad("Les messages avec les patients ne sont pas allumés. Un administrateur les allume dans Utilisateurs, « Services externes ».", 409);
    const refusal = chatRefusal(patient);
    if (refusal) return bad(refusal, 409);

    if (body.action === 'start') {
      if (body.agreed !== true) return bad("Notez d'abord l'accord du patient.");
      if (!RE_DATE.test(birthDateOf(patient))) return bad("Notez d'abord la date de naissance dans la fiche du patient : il doit l'entrer pour lire ses messages.", 409);
      const code = newLink();
      // Un nouveau lien ne change ni la date de l'accord, ni qui l'a noté. Après une fermeture, c'est un nouvel accord.
      const agreed = chat?.status === 'ouvert' && chat.accord_le ? {} : { accord_le: now(), accord_par: user.email };
      const fields = { status: 'ouvert', medecin_email: user.email, ...agreed, link_hash: await hashLink(code), attempts: 0, errors: 0, expires_at: linkEnd() };
      // Après la réunion de deux dossiers, deux liens marcheraient : seul le nouveau reste.
      await db.PatientChat.updateMany({ patient_id: patient.id, status: 'ouvert' }, { $set: { status: 'ferme', link_hash: '' } });
      const { id } = chat ? await db.PatientChat.update(chat.id, fields)
        : await db.PatientChat.create({ patient_id: patient.id, cabinet_id: home, unread: false, last_at: now(), ...fields });
      await journal('PATIENT_CHAT_LINK');
      return Response.json({ id, code, expires_at: fields.expires_at });
    }

    if (body.action === 'write') {
      if (chat?.status !== 'ouvert') return bad("La conversation est fermée. Donnez d'abord un lien au patient.", 409);
      if (!chat.link_hash || isBlocked(chat)) return bad("Le lien du patient ne marche plus : il ne lirait pas ce message. Donnez-lui d'abord un nouveau lien.", 409);
      const text = typeof body.text === 'string' ? plainText(body.text) : '';
      if (!text || text.length > MAX_TEXT.medecin || typeof body.ref !== 'string' || !RE_REF.test(body.ref)) return bad('Message vide ou trop long');
      if (!(await db.PatientChatMessage.filter({ chat_id: chat.id, from: 'medecin', ref: body.ref }, 'created_date', 1)).length) {
        await db.PatientChatMessage.create({
          chat_id: chat.id, patient_id: patient.id, cabinet_id: chat.cabinet_id, from: 'medecin', author_email: user.email, author_name: user.full_name || '', text, sent_at: now(), ref: body.ref,
        });
        await db.PatientChat.updateMany({ patient_id: patient.id, unread: true }, { $set: { unread: false } });
        await db.PatientChat.update(chat.id, { last_at: now(), last_from: 'medecin', medecin_email: user.email });
        await journal('PATIENT_CHAT_WRITTEN');
      }
      return Response.json({ success: true });
    }
    return bad('Action non reconnue');
  } catch (error) {
    return serverError('patientChat', error);
  }
}
