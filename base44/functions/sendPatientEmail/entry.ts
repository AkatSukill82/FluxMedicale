import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { serverError, sessionUser } from '../../shared/auth.ts';
import { readBody } from '../../shared/input.ts';

/**
 * L'e-mail au patient part d'ici.
 *
 * `SendEmail` se paie en crédits et n'est pas ouvert aux pages : appelé depuis l'écran, il
 * pouvait écrire à n'importe quelle adresse aux frais du cabinet. Cette fonction n'écrit
 * qu'à une adresse inscrite dans un dossier que l'appelant peut lire, et ne transmet que
 * les champs du message : ni pièce jointe, ni destinataire secondaire.
 */

const ADDRESS = /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i;
const MAX_TEXT = 20_000;

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const text = (value: unknown, max: number): string => String(value ?? '').trim().slice(0, max);

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Adresse inscrite dans la fiche : la seule à laquelle ce dossier peut écrire. */
const recorded = (patient: Row, address: string): boolean => (patient?.telecom || [])
  .some((contact: Row) => contact?.system === 'email'
    && String(contact.value || '').trim().toLowerCase() === address.toLowerCase());

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);

    const body = await readBody(req, 60_000);
    const mail: Row = body.mail && typeof body.mail === 'object' && !Array.isArray(body.mail) ? body.mail : {};
    const to = text(mail.to, 200);
    if (!ADDRESS.test(to)) return bad("L'adresse du patient est illisible.");
    const subject = text(mail.subject, 200);
    const html = text(mail.body, MAX_TEXT);
    const plain = text(mail.text, MAX_TEXT);
    if (!subject || (!html && !plain)) return bad('Le message est vide.');

    const patientId = text(body.patient_id, 100);
    if (!patientId) return bad('Dossier manquant.');
    const patient = await base44.entities.Patient.get(patientId)
      .catch((error: Row) => (error?.status === 404 ? null : Promise.reject(error)));
    if (!patient) return bad('Dossier introuvable', 404);
    if (!recorded(patient, to)) return bad("Cette adresse n'est pas celle du dossier. Vérifiez la fiche du patient.", 409);

    const fromName = text(mail.from_name, 100);
    try {
      const answer = await base44.asServiceRole.integrations.Core.SendEmail({
        to, subject, body: html, text: plain, ...(fromName && { from_name: fromName }),
      });
      return Response.json({ answer });
    } catch (error) {
      // Un refus de Base44 (formule, domaine, crédits) s'affiche tel quel à l'écran.
      return Response.json({ answer: { success: false, error: (error as Error)?.message || "L'e-mail n'est pas parti." } });
    }
  } catch (error) {
    return serverError('sendPatientEmail', error);
  }
}