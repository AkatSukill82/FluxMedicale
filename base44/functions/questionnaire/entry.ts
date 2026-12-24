import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { serverError, sessionUser } from '../../shared/auth.ts';
import { brusselsDate, brusselsMidnight } from '../../shared/brussels.ts';
import { canOpenPatient, keeperOf } from '../../shared/practice.ts';
import { endOf, LANGUAGES, QUESTIONNAIRES, readAnswers, VALID_MS } from '../../shared/questionnaires.ts';

/**
 * Questionnaire que le patient remplit sur une tablette du cabinet avant la visite.
 *
 * Avec la réservation en ligne, c'est le second point d'entrée ouvert sans connexion. Il opère en
 * `asServiceRole`, donc hors de toute règle d'accès : ce fichier est la seule garde.
 *
 * Sans connexion, avec le code du cabinet et la date de naissance :
 *  - open    : dit quel questionnaire afficher, et au nom de qui
 *  - submit  : enregistre les réponses, une seule fois
 *
 * Avec une session, médecin ou secrétariat, pour un dossier que la personne peut ouvrir :
 *  - create  : prépare un questionnaire et donne son code, une seule fois
 *  - cancel  : annule un code pas encore utilisé
 *  - status  : en attente ou rempli, jamais les réponses. Les médecins les lisent dans l'entité.
 *
 * Un visiteur ne reçoit rien du dossier, et le même refus dans tous les cas : code inconnu, expiré,
 * utilisé, bloqué, ou date fausse. Deviner un code parmi cent millions ne permettrait encore que
 * d'essayer cinq dates, puis d'écrire des réponses que le médecin vérifie, jamais de lire quoi que ce soit.
 */

const MAX_BODY = 40_000;
const MAX_ATTEMPTS = 5;
const MAX_PATIENTS = 300;
/** Un refus met toujours ce temps : sa durée ne dit pas si le code existe. */
const REFUSAL_MS = 800;

const RE_CODE = /^\d{8}$/;
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RE_REF = /^[\w-]{16,64}$/;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const birthDateOf = (patient?: Row): string => String(patient?.birthDate || '').slice(0, 10);

async function readBody(req: Request): Promise<Row | null> {
  if (Number(req.headers.get('content-length')) > MAX_BODY) return null;
  const raw = await req.text();
  if (raw.length > MAX_BODY) return null;
  try {
    const body = JSON.parse(raw);
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}

/** Huit chiffres tirés au hasard, chacun avec la même chance. */
function newCode(): string {
  const [number] = crypto.getRandomValues(new Uint32Array(1));
  return number < 4_200_000_000 ? String(number % 100_000_000).padStart(8, '0') : newCode();
}

/**
 * Empreinte du code. Huit chiffres se retrouvent par essais : ce qui protège est que l'empreinte
 * ne se lit pas depuis l'application, et que le code ne vit que deux heures.
 */
async function hashCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`questionnaire:${code}`));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Comparaison à temps constant : ne renseigne pas sur la position d'un écart. */
function isSame(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/**
 * Questionnaire désigné par ce code et cette date de naissance, ou `null`.
 *
 * L'essai est compté avant la comparaison, et seulement si personne ne l'a compté entre-temps :
 * des demandes envoyées ensemble ne donnent pas d'essais en plus.
 */
async function findByCode(db: Row, body: Row, isUsable: (questionnaire: Row) => boolean): Promise<Row | null> {
  if (typeof body.code !== 'string' || !RE_CODE.test(body.code)) return null;
  if (typeof body.birth_date !== 'string' || !RE_DATE.test(body.birth_date)) return null;
  const code_hash = await hashCode(body.code);

  for (let turn = 0; turn <= MAX_ATTEMPTS; turn += 1) {
    const [found] = await db.VisitQuestionnaire.filter({ code_hash }, '-created_date', 1);
    if (!found || endOf(found) <= Date.now() || !(found.attempts < MAX_ATTEMPTS) || !isUsable(found)) return null;
    const counted = await db.VisitQuestionnaire.updateMany(
      { id: found.id, attempts: found.attempts }, { $set: { attempts: found.attempts + 1 } });
    if (!counted.updated) continue;
    const [patient] = await db.Patient.filter({ id: found.patient_id }, 'created_date', 1);
    return isSame(birthDateOf(patient), body.birth_date) ? found : null;
  }
  return null;
}

/** Qui est responsable des réponses : le cabinet, ou le médecin qui garde seul ce dossier. */
async function responsibleName(db: Row, home: string): Promise<string> {
  const cabinet = await db.Cabinet.get(home).catch(() => null);
  return cabinet?.nom || (await db.User.get(home).catch(() => null))?.full_name || '';
}

/** Réponse au patient, ou `null` pour un refus sans explication. */
async function answerPatient(db: Row, body: Row): Promise<Response | null> {
  if (body.action === 'open') {
    const found = await findByCode(db, body, ({ status }) => status === 'en_attente');
    if (!found) return null;
    await db.VisitQuestionnaire.update(found.id, { attempts: 0, opened_at: found.opened_at || new Date().toISOString() });
    return Response.json({ kind: found.kind, practice: await responsibleName(db, found.cabinet_id) });
  }

  const ref = typeof body.ref === 'string' && RE_REF.test(body.ref) ? body.ref : null;
  if (!ref) return null;
  // Déjà enregistré, mais la réponse du serveur s'est perdue : le même envoi est confirmé, pas doublé.
  const isRepeat = ({ status, submission_ref }: Row) => status === 'rempli' && submission_ref === ref;
  const found = await findByCode(db, body, (q) => q.status === 'en_attente' || isRepeat(q));
  if (!found) return null;
  if (isRepeat(found)) {
    await db.VisitQuestionnaire.update(found.id, { attempts: 0 });
    return Response.json({ success: true });
  }

  const answers = readAnswers(found.kind, body.answers);
  if (!answers || !LANGUAGES.includes(body.language)) {
    await db.VisitQuestionnaire.update(found.id, { attempts: 0 });
    return bad('Réponses incomplètes ou non valables');
  }
  const { updated } = await db.VisitQuestionnaire.updateMany({ id: found.id, status: 'en_attente' }, {
    $set: { status: 'rempli', answers, language: body.language, submitted_at: new Date().toISOString(), submission_ref: ref, attempts: 0 },
  });
  if (updated) return Response.json({ success: true });
  // Le même envoi est arrivé deux fois au même instant, ou le cabinet vient d'annuler.
  const [current] = await db.VisitQuestionnaire.filter({ id: found.id }, 'created_date', 1);
  return current && isRepeat(current) ? Response.json({ success: true }) : null;
}

async function refuseSlowly(startedAt: number): Promise<Response> {
  await new Promise((done) => { setTimeout(done, Math.max(0, startedAt + REFUSAL_MS - Date.now())); });
  return bad('Code ou date de naissance refusés', 403);
}

/** Dossier que cette personne peut ouvrir, ou `null`. */
async function openable(db: Row, user: Row, id: unknown): Promise<Row | null> {
  if (typeof id !== 'string' || !id) return null;
  const [patient] = await db.Patient.filter({ id }, 'created_date', 1);
  return patient && canOpenPatient(user, patient) ? patient : null;
}

export default async function (req: Request): Promise<Response> {
  const startedAt = Date.now();
  try {
    const body = await readBody(req);
    if (!body) return bad('Demande trop longue', 413);
    const base44 = createClientFromRequest(req);
    const db = base44.asServiceRole.entities;
    if (body.action === 'open' || body.action === 'submit') return await answerPatient(db, body) || await refuseSlowly(startedAt);

    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    const journal = (action: string, id: string, patientId: string) => db.AuditLog.create({
      user_email: user.email, action, target_entity: 'VisitQuestionnaire', target_id: id,
      details: JSON.stringify({ patient_id: patientId }), timestamp: new Date().toISOString(),
    });

    switch (body.action) {
      case 'create': {
        if (typeof body.kind !== 'string' || !Object.hasOwn(QUESTIONNAIRES, body.kind)) return bad('Choisissez un questionnaire');
        const patient = await openable(db, user, body.patient_id);
        if (!patient) return bad('Dossier introuvable', 404);
        if (!RE_DATE.test(birthDateOf(patient))) {
          return bad("Notez d'abord la date de naissance dans la fiche du patient : il doit l'entrer pour ouvrir le questionnaire.", 409);
        }
        // Un seul code à la fois par patient : le précédent ne marche plus.
        await db.VisitQuestionnaire.updateMany({ patient_id: patient.id, status: 'en_attente' }, { $set: { status: 'annule', code_hash: '' } });

        let code = newCode();
        while ((await db.VisitQuestionnaire.filter({ code_hash: await hashCode(code) }, 'created_date', 1)).length) code = newCode();
        const created = await db.VisitQuestionnaire.create({
          patient_id: patient.id, kind: body.kind, status: 'en_attente', attempts: 0,
          code_hash: await hashCode(code), expires_at: new Date(Date.now() + VALID_MS).toISOString(),
          // Suit le dossier, quel que soit celui qui prépare : le secrétariat ne devient pas lecteur.
          cabinet_id: patient.cabinet_id || keeperOf(patient) || user.id,
        });
        await journal('QUESTIONNAIRE_CREATED', created.id, patient.id);
        return Response.json({ id: created.id, code, expires_at: created.expires_at });
      }

      case 'cancel': {
        const [found] = typeof body.id === 'string' ? await db.VisitQuestionnaire.filter({ id: body.id }, 'created_date', 1) : [];
        if (!found || !await openable(db, user, found.patient_id)) return bad('Questionnaire introuvable', 404);
        const { updated } = await db.VisitQuestionnaire.updateMany({ id: found.id, status: 'en_attente' }, { $set: { status: 'annule', code_hash: '' } });
        if (!updated && found.status !== 'annule') return bad('Le patient a déjà répondu : ses réponses restent dans le dossier.', 409);
        if (updated) await journal('QUESTIONNAIRE_CANCELLED', found.id, found.patient_id);
        return Response.json({ success: true });
      }

      case 'status': {
        const ids = Array.isArray(body.patient_ids) ? [...new Set(body.patient_ids.filter((id: unknown) => typeof id === 'string' && id))].slice(0, MAX_PATIENTS) : [];
        const patients = ids.length ? await db.Patient.filter({ id: { $in: ids } }, 'created_date', MAX_PATIENTS) : [];
        const allowed = patients.filter((patient: Row) => canOpenPatient(user, patient)).map(({ id }: Row) => id);
        const today = allowed.length ? await db.VisitQuestionnaire.filter({
          patient_id: { $in: allowed }, status: { $in: ['en_attente', 'rempli'] }, expires_at: { $gte: brusselsMidnight(brusselsDate()).toISOString() },
        }, '-created_date', 500) : [];
        const shown = today.filter((q: Row) => q.status === 'rempli' || endOf(q) > Date.now());
        const latest = allowed.map((id: string) => shown.find((q: Row) => q.patient_id === id)).filter(Boolean);
        return Response.json({
          questionnaires: latest.map((q: Row) => ({
            id: q.id, patient_id: q.patient_id, status: q.status, expires_at: q.expires_at,
            ...(q.submitted_at && { submitted_at: q.submitted_at }),
            blocked: q.status === 'en_attente' && q.attempts >= MAX_ATTEMPTS,
          })),
        });
      }

      default:
        return bad('Action non reconnue');
    }
  } catch (error) {
    return serverError('questionnaire', error);
  }
}
