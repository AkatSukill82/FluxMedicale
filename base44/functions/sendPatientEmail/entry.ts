import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { appOrigin, clientIp, forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { asId, asText, readBody } from '../../shared/input.ts';
import { videoLink } from '../../shared/patientChat.ts';
import { answerRefusal, composeEmail, emailRefusal, isAccountRefusal, isKind, neutralLink, reminderRefusal, senderOf } from '../../shared/patientEmail.ts';
import { isMember, practiceStamp } from '../../shared/practice.ts';
import { countToday } from '../../shared/quota.ts';

/**
 * L'e-mail au patient part d'ici.
 *
 * L'écran donne le dossier, le type d'e-mail et ses détails ; l'adresse, le texte et la signature viennent du
 * serveur. Un compte volé ne peut donc ni écrire à quelqu'un d'autre, ni faire dire autre chose au cabinet.
 */
/** Bien plus qu'une journée de rappels faits à la main. */
const MAX_PER_DAY = 300;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });

/** Détails d'un e-mail, chacun dans sa forme exacte ; null si l'un d'eux est illisible. Un texte libre porterait un lien piégé. */
const SHAPES: Record<string, RegExp> = {
  slot: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/,
  invoice: /^[\p{L}\p{N}][\p{L}\p{N} /_-]{0,39}$/u,
  amount: /^€?\s?-?[\d\s.,]{1,20}€?$/u,
  due: /^\d{2}\/\d{2}\/\d{4}$/,
};
function detailsOf(sent: unknown, page?: string): Row | null {
  const given: Row = sent && typeof sent === 'object' && !Array.isArray(sent) ? sent : {};
  const details: Row = { ...(given.isRemote === true && { isRemote: true }), ...(page && { page }) };
  for (const [name, shape] of Object.entries(SHAPES)) {
    const value = asText(given[name], 60);
    // Sans échéance connue, l'écran écrit « - ».
    if (!value || value === '-') continue;
    if (!shape.test(value) || (name === 'slot' && Number.isNaN(Date.parse(`${value.replace(' ', 'T')}:00Z`)))) return null;
    details[name] = value;
  }
  const video = neutralLink(videoLink(given.video));
  if (video) details.video = video;
  return details;
}

/** Même trace pour tous les e-mails : qui, à quel dossier, de quel type. Jamais l'adresse ni le contenu. */
async function journal(db: Row, user: Row, patient: Row, kind: string, req: Request): Promise<void> {
  const line = { cabinet_id: practiceStamp(user).cabinet_id, user_email: user.email, timestamp: new Date().toISOString() };
  await db.AuditLog.create({ ...line, action: 'EMAIL_PATIENT', target_entity: 'Patient', target_id: patient.id, details: JSON.stringify({ type: kind }) });
  await db.DataAccessLog.create({
    ...line, patient_id: patient.id, action: 'EXPORT', resource_type: 'E-mail', resource_id: patient.id,
    ip_address: clientIp(req), user_agent: asText(req.headers.get('user-agent'), 500),
  });
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (!isDoctor(user) && !isMember(user)) return forbidden("Action réservée à l'équipe d'un cabinet");

    const { patient_id: patientId, kind, details: sent } = await readBody(req, 10_000);
    const details = detailsOf(sent, kind === 'message' ? `${appOrigin(req)}/messages-patient` : undefined);
    if (!asId(patientId) || !isKind(kind) || !details) return bad('Demande incomplète');

    const [patient] = await base44.entities.Patient.filter({ id: asId(patientId) });
    if (!patient) return bad('Dossier introuvable', 404);
    const refusal = kind === 'rappel_rendezvous' ? reminderRefusal(patient) : emailRefusal(patient);
    if (refusal) return bad(refusal, 409);

    const db = base44.asServiceRole.entities;
    if (!await countToday(db, user, { action: 'SERVER_EMAILS_SENT', unit: 'emails', added: 1, max: MAX_PER_DAY })) {
      return bad("Trop d'e-mails envoyés aujourd'hui. Réessayez demain ou téléphonez.", 429);
    }
    const [cabinets, [config]] = await Promise.all([db.Cabinet.list('created_date', 200), db.CabinetConfig.list('created_date', 1)]);
    const mail = composeEmail({ patient, kind, details, ...senderOf(patient.cabinet_id || (isMember(user) ? user.cabinet_id : undefined), user, cabinets, config) });

    try {
      const refused = answerRefusal(await base44.asServiceRole.integrations.Core.SendEmail(mail));
      if (refused) throw Object.assign(new Error(refused), { status: 400 });
    } catch (error) {
      const { message = '' } = error as Error;
      const status = (error as Row).status ?? (error as Row).response?.status;
      console.error('E-mail au patient non envoyé :', status ?? 'sans réponse', message.replace(/\S+@\S+/g, '…'));
      if (isAccountRefusal({ status, message })) return Response.json({ sent: false, reason: 'compte' });
      // Sans réponse claire, l'e-mail est peut-être parti : l'écran ne doit pas proposer de le renvoyer.
      if (!status || status === 408 || status >= 500) return bad("Base44 n'a pas confirmé l'envoi. Le patient l'a peut-être reçu : téléphonez plutôt que de le renvoyer.", 502);
      return Response.json({ sent: false, reason: 'adresse' });
    }
    await journal(db, user, patient, kind, req).catch((error) => console.error('E-mail parti, mais absent du journal :', (error as Error)?.message));
    return Response.json({ sent: true });
  } catch (error) {
    return serverError('sendPatientEmail', error);
  }
}
