import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { ACCOUNT_ADVICE, answerRefusal, composeEmail, emailRefusal, isAccountRefusal, slotOf } from '@/lib/patientEmailText';
import { isUnanswered, statusOf } from '@/lib/plainError';

export { acceptsEmail, emailOf, emailRefusal } from '@/lib/patientEmailText';

/** Un refus qui vise l'app entière (formule, domaine, crédits) reçoit son propre conseil. */
const notSent = (error) => {
  if (!isAccountRefusal(error)) return error;
  console.error('E-mail refusé par Base44 :', error);
  return new Error(`L'e-mail n'est pas parti. ${ACCOUNT_ADVICE} Prévenez l'administrateur et téléphonez au patient.`);
};

/**
 * L'envoi passe par la fonction serveur `sendPatientEmail` : les crédits du cabinet ne se
 * consomment pas depuis une page, et l'adresse doit être celle inscrite dans la fiche.
 */
async function send(mail, patientId) {
  let answer;
  try {
    ({ data: { answer } = {} } = await base44.functions.invoke('sendPatientEmail', {
      patient_id: patientId,
      mail,
    }));
  } catch (error) {
    throw notSent(Object.assign(
      new Error(error?.response?.data?.error || error?.message || "L'e-mail n'est pas parti."),
      { status: error?.response?.status },
    ));
  }
  const refusal = answerRefusal(answer);
  if (refusal) throw notSent(Object.assign(new Error(refusal), { status: 400 }));
}

/**
 * Envoie un e-mail neutre à un patient, dans sa langue, et laisse une trace, sans le contenu.
 *
 * @param {object} mail
 * @param {object} mail.patient  fiche complète
 * @param {'document'|'renouvellement'|'rappel'|'rendezvous'|'rappel_rendezvous'|'paiement'|'message'} mail.kind
 * @param {object} [mail.details] lignes sans donnée de santé, voir `detailLines`
 * @param {string} [mail.cabinet] nom du cabinet
 * @param {string} [mail.phone] téléphone du cabinet
 */
export async function emailPatient({ patient, kind, details, cabinet, phone }) {
  const refusal = emailRefusal(patient);
  if (refusal) throw new Error(refusal);
  await send(composeEmail({ patient, kind, details, cabinet, phone }), patient.id);

  await recordAudit({
    action: 'EMAIL_PATIENT',
    target_entity: 'Patient',
    target_id: patient.id,
    patient_id: patient.id,
    access_action: 'EXPORT',
    resource_type: 'E-mail',
    details: JSON.stringify({ type: kind }),
  });
}

/**
 * Rappelle un rendez-vous à la main. Il est noté avant l'envoi, comme le fait le rappel de la
 * veille : celui-ci ne part donc pas en plus.
 */
export async function emailAppointmentReminder({ patient, rdv, cabinet, phone }) {
  const slot = slotOf(rdv);
  const before = { rappel_pour: rdv.rappel_pour || '', rappel_envoye: rdv.rappel_envoye === true };
  const note = (values) => base44.entities.RendezVous.update(rdv.id, values);
  await note({ rappel_pour: slot, rappel_envoye: false });
  try {
    await emailPatient({ patient, kind: 'rappel_rendezvous', details: { slot }, cabinet, phone });
  } catch (error) {
    // Sans réponse claire, l'e-mail est peut-être parti : le rendez-vous reste noté.
    if (!isUnanswered(error) && !(statusOf(error) >= 500)) await note(before).catch(() => {});
    throw error;
  }
  await note({ rappel_envoye: true, rappel_envoye_le: new Date().toISOString() })
    .catch((error) => console.error('Rappel parti, mais pas noté :', error));
}