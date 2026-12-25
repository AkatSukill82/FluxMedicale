import { addDays, brusselsDate, brusselsMinutes } from './brussels.ts';
import { featureEnabled } from './features.ts';
import { notifyAdmins } from './notify.ts';
import { answerRefusal, emailOf, isAccountRefusal, mayRemind, reminderEmail, slotOf } from './patientEmail.ts';
import { canOpenPatient, isMember, keeperOf } from './practice.ts';

/**
 * Rappel de rendez-vous au patient, la veille, par e-mail.
 *
 * Le rendez-vous est noté AVANT l'envoi, avec la date et l'heure rappelées : un passage
 * interrompu ou deux passages en même temps n'écrivent jamais deux fois, et un rendez-vous
 * déplacé reçoit un nouveau rappel. Un rappel envoyé à la main laisse la même note.
 *
 * Champs du rendez-vous : `rappel_pour` (note), `rappel_envoye` et `rappel_envoye_le` (parti).
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Heures belges où l'on peut écrire à un patient. */
const FROM = 9 * 60;
const UNTIL = 19 * 60;
const ACTIVE = ['Planifié', 'Confirmé'];
/** Un appel reste sous la limite de durée d'une fonction ; la suite part une heure plus tard. */
const MAX_PER_PASS = 100;
/** Autant d'échecs de suite : la panne est générale, les patients suivants attendent le prochain passage. */
const STOP_AFTER = 3;
/** Personne n'a fait cet envoi : le journal le dit. */
const AUTHOR = 'rappel automatique';

/**
 * Résultat d'un envoi.
 *  - account : Base44 refuse d'écrire aux patients, quel que soit le patient ;
 *  - busy    : trop de demandes à la fois ;
 *  - refused : refus propre à cet envoi, rien n'est parti ;
 *  - unclear : pas de réponse claire, l'e-mail est peut-être parti.
 */
type Outcome = 'sent' | 'account' | 'busy' | 'refused' | 'unclear';

// deno-lint-ignore no-explicit-any
async function send(base44: any, mail: Row): Promise<Outcome> {
  try {
    const refusal = answerRefusal(await base44.asServiceRole.integrations.Core.SendEmail(mail));
    if (!refusal) return 'sent';
    throw Object.assign(new Error(refusal), { status: 400 });
  } catch (error) {
    const { message = '' } = error as Error;
    const status = (error as Row).status ?? (error as Row).response?.status;
    console.error('Rappel au patient non envoyé :', status ?? 'sans réponse', message.replace(/\S+@\S+/g, '…'));
    if (isAccountRefusal({ status, message })) return 'account';
    if (status === 429) return 'busy';
    return !status || status === 408 || status >= 500 ? 'unclear' : 'refused';
  }
}

/** Nom et téléphone du cabinet où a lieu ce rendez-vous ; un médecin installé seul n'a que son téléphone. */
function senderOf(rdv: Row, doctor: Row | undefined, cabinets: Row[], config: Row): { cabinet?: string; phone?: string } {
  const home = cabinets.find(({ id }) => id === (rdv.cabinet_id || (isMember(doctor ?? null) && doctor!.cabinet_id)));
  if (home) return { cabinet: home.nom, phone: home.telephone || doctor?.telephone_cabinet || config.contact?.phone };
  // Plusieurs cabinets dans l'app : le nom général n'est pas forcément le sien.
  if (cabinets.length) return { phone: doctor?.telephone_cabinet };
  return { cabinet: config.cabinet_name, phone: config.contact?.phone || doctor?.telephone_cabinet };
}

/** Même trace que l'envoi à la main : ni nom, ni contenu. */
async function journal(db: Row, patient: Row): Promise<void> {
  const timestamp = new Date().toISOString();
  const patientId = patient.id;
  const cabinet_id = patient.cabinet_id || keeperOf(patient);
  await db.AuditLog.create({
    cabinet_id, user_email: AUTHOR, action: 'EMAIL_PATIENT', target_entity: 'Patient', target_id: patientId, timestamp,
    details: JSON.stringify({ type: 'rappel_rendezvous', automatique: true }),
  });
  await db.DataAccessLog.create({ cabinet_id, user_email: AUTHOR, patient_id: patientId, action: 'EXPORT', resource_type: 'E-mail', resource_id: patientId, timestamp });
}

/** Rien ne part vers un patient pour un rendez-vous que son cabinet n'a pas pris. */
const isTogether = (rdv: Row, patient: Row, doctor?: Row): boolean => canOpenPatient(doctor as never, patient)
  || (!!rdv.cabinet_id && [patient.cabinet_id, patient.partage_cabinet_id].includes(rdv.cabinet_id))
  // Tous deux d'avant les cabinets.
  || (rdv.cabinet_id ?? patient.cabinet_id ?? null) === null;

const ofAppointment = (rdv: Row) => ({ related_entity_type: 'RendezVous', related_entity_id: rdv.id, statut: { $in: ['planifie', 'echec'] } });

/** L'échec apparaît dans « Rappels aux patients » et dans « À régler », où il se renvoie à la main. */
async function reportFailure(db: Row, rdv: Row, patient: Row, slot: string, message: string): Promise<void> {
  const failure = { statut: 'echec', erreur_envoi: message };
  const { updated } = await db.PatientReminder.updateMany(ofAppointment(rdv), { $set: failure });
  if (updated) return;
  const name = patient.name?.find((n: Row) => n.use === 'official') || patient.name?.[0];
  await db.PatientReminder.create({
    patient_id: patient.id,
    patient_name: [...(name?.given || []), name?.family].filter(Boolean).join(' '),
    type: 'rdv', canal: 'email', date_rappel: new Date().toISOString(), delai_avant_jours: 1,
    titre: `Rappel : RDV le ${slot.slice(0, 10).split('-').reverse().join('/')} à ${slot.slice(11)}`,
    related_entity_type: 'RendezVous', related_entity_id: rdv.id,
    contact_email: emailOf(patient), medecin_email: rdv.medecin_assigne,
    // Comme toute fiche liée à un patient, elle suit le partage de son dossier.
    cabinet_id: patient.cabinet_id || keeperOf(patient),
    ...failure,
  });
}

/** Prévient l'administrateur au premier refus ; la note reste jusqu'au prochain envoi réussi. */
async function reportBlocked(db: Row, config: Row): Promise<void> {
  const { updated } = await db.CabinetConfig.updateMany(
    { id: config.id, appointment_reminder_blocked_at: { $in: [null, ''] } },
    { $set: { appointment_reminder_blocked_at: new Date().toISOString() } },
  );
  if (!updated) return;
  await notifyAdmins(db, {
    title: 'Les rappels de rendez-vous ne partent pas',
    message: 'Base44 n\'a pas accepté les e-mails aux patients. Vérifiez dans Base44 : une formule payante, un nom de domaine relié à l\'app et des crédits restants.',
    link: 'Services',
  });
}

const failed = (what: string) => (error: unknown) => console.error(`${what} :`, (error as Error)?.message);

/** Rappels de demain. À appeler à chaque passage ; ne fait rien hors des heures ni service éteint. */
// deno-lint-ignore no-explicit-any
export async function remindPatients(base44: any): Promise<{ sent: number; failed: number; isBlocked: boolean }> {
  const results = { sent: 0, failed: 0, isBlocked: false };
  const minutes = brusselsMinutes();
  if (minutes < FROM || minutes >= UNTIL) return results;
  if (!await featureEnabled(base44, 'appointment_reminder_enabled')) return results;

  const db = base44.asServiceRole.entities;
  const appointments = (await db.RendezVous.filter({ date: addDays(brusselsDate(), 1), statut: { $in: ACTIVE } }, 'heure_debut', 1000))
    .filter((rdv: Row) => rdv.patient_id && slotOf(rdv) && !(rdv.rappel_pour ? rdv.rappel_pour === slotOf(rdv) : rdv.rappel_envoye));
  if (!appointments.length) return results;

  const ids = [...new Set(appointments.map((rdv: Row) => rdv.patient_id))];
  const [patients, people, cabinets, [config]] = await Promise.all([
    db.Patient.filter({ id: { $in: ids } }, '-created_date', 1000),
    db.User.list('email', 1000),
    db.Cabinet.list('created_date', 200),
    db.CabinetConfig.list('created_date', 1),
  ]);
  const patientOf = new Map<string, Row>(patients.map((p: Row) => [p.id, p]));
  const doctorOf = new Map<string, Row>(people.map((u: Row) => [u.email, u]));
  let failuresInARow = 0;

  for (const rdv of appointments) {
    if (results.sent + results.failed >= MAX_PER_PASS) break;
    const patient = patientOf.get(rdv.patient_id);
    if (!mayRemind(patient) || !isTogether(rdv, patient!, doctorOf.get(rdv.medecin_assigne))) continue;
    const slot = slotOf(rdv);
    try {
      // Un seul passage obtient ce rendez-vous, s'il n'a été ni déplacé ni annulé entre-temps.
      const { updated } = await db.RendezVous.updateMany(
        { id: rdv.id, date: rdv.date, heure_debut: rdv.heure_debut, statut: { $in: ACTIVE }, rappel_pour: { $ne: slot } },
        { $set: { rappel_pour: slot, rappel_envoye: false } },
      );
      if (!updated) continue;

      const outcome = await send(base44, reminderEmail({ patient: patient!, slot, ...senderOf(rdv, doctorOf.get(rdv.medecin_assigne), cabinets, config) }));

      if (outcome === 'account' || outcome === 'busy') {
        // Rien n'est parti : le rendez-vous redevient libre pour le prochain passage.
        await db.RendezVous.update(rdv.id, { rappel_pour: rdv.rappel_pour || '', rappel_envoye: rdv.rappel_envoye === true });
        results.isBlocked = outcome === 'account';
        break;
      }
      if (outcome === 'sent') {
        results.sent += 1;
        failuresInARow = 0;
        const sentAt = new Date().toISOString();
        await db.RendezVous.update(rdv.id, { rappel_envoye: true, rappel_envoye_le: sentAt }).catch(failed('Rappel parti, mais pas noté'));
        await journal(db, patient!).catch(failed('Rappel absent du journal'));
        // Le même rappel, préparé à la main, ne doit plus attendre.
        await db.PatientReminder.updateMany(ofAppointment(rdv), { $set: { statut: 'envoye', date_envoi: sentAt, erreur_envoi: '' } }).catch(failed('Rappel préparé non fermé'));
        if (results.sent === 1 && config.appointment_reminder_blocked_at) await db.CabinetConfig.update(config.id, { appointment_reminder_blocked_at: '' });
        continue;
      }
      results.failed += 1;
      failuresInARow += 1;
      await reportFailure(db, rdv, patient!, slot, outcome === 'unclear'
        ? 'Base44 n\'a pas confirmé l\'envoi. Le patient l\'a peut-être reçu : téléphonez plutôt que de le renvoyer.'
        : 'Base44 a refusé cet e-mail. Vérifiez l\'adresse du patient, puis renvoyez-le ou téléphonez.');
      if (failuresInARow >= STOP_AFTER) {
        results.isBlocked = true;
        break;
      }
    } catch (error) {
      failed('Rappel d\'un rendez-vous')(error);
    }
  }
  if (results.isBlocked) await reportBlocked(db, config).catch(failed('Refus de Base44 non signalé'));
  return results;
}
