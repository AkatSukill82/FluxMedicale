import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { purgeOldAppointments, readDueLinks } from '../../shared/agendaLinks.ts';
import { remindPatients } from '../../shared/appointmentReminders.ts';
import { closeExpired } from '../../shared/access.ts';
import { serverError, signedInUser } from '../../shared/auth.ts';
import { markRemindersDone } from '../../shared/automation.ts';
import { addDays, brusselsDate, daysBetween } from '../../shared/brussels.ts';
import { canOpenPatient, canOpenRecord } from '../../shared/practice.ts';
import { purgeQuestionnaires } from '../../shared/questionnaires.ts';
import { purgeTraces, warnOldRecords } from '../../shared/retention.ts';
import { completeOldRecords } from '../../shared/reprise.ts';

// Génère les notifications automatiques : rappels RDV, prescriptions à
// renouveler, résultats labo non lus, prochaines doses de vaccin. Rappelle aussi
// leur rendez-vous de demain aux patients qui l'acceptent, et relit les agendas externes.

const patientName = (p) =>
  p ? `${p.name?.[0]?.given?.[0] || ''} ${p.name?.[0]?.family || ''}`.trim() || 'Patient' : 'Patient';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await signedInUser(base44);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const db = base44.asServiceRole.entities;
    // En premier : une panne des rappels ne doit pas laisser un accès ouvert.
    await closeExpired(db).catch((e) => console.error('Accès expirés non fermés :', e?.message));
    // Un échec ici ne doit pas priver le cabinet de ses rappels.
    const completed = await completeOldRecords(db).catch((e) => {
      console.error('Anciens enregistrements non complétés :', e?.message);
      return 0;
    });
    await purgeTraces(db).catch((e) => console.error('Traces périmées non effacées :', e?.message));
    await purgeQuestionnaires(db).catch((e) => console.error('Questionnaires expirés non effacés :', e?.message));
    await purgeOldAppointments(db).catch((e) => console.error('Anciens rendez-vous externes non effacés :', e?.message));
    // Dates du cabinet : à 0 h 30 en Belgique, le serveur UTC est encore la veille.
    const todayStr = brusselsDate();
    const tomorrowStr = addDays(todayStr, 1);
    const in7Str = addDays(todayStr, 7);

    const results = { rdvReminders: 0, prescriptionAlerts: 0, vaccinationAlerts: 0, labAlerts: 0 };

    const [rdvs, prescriptions, labs, vaccinations] = await Promise.all([
      db.RendezVous.filter({ date: { $in: [todayStr, tomorrowStr] }, statut: { $in: ['Planifié', 'Confirmé'] } }, '-created_date', 1000),
      db.Prescription.filter({ is_recurring: true, tracking_status: 'ACTIVE', next_renewal_date: { $lte: in7Str } }, '-created_date', 1000),
      db.LabResult.filter({ status: { $in: ['complete', 'partial'] } }, '-created_date', 1000),
      db.Vaccination.filter({ next_dose_date: { $gte: todayStr, $lte: in7Str } }, '-created_date', 1000),
    ]);
    const unreadLabs = labs.filter((l) => !l.read_by);

    // Notifications déjà créées pour ces éléments (une seule requête)
    const relatedIds = [...rdvs, ...prescriptions, ...unreadLabs, ...vaccinations].map((r) => r.id);
    const existing = relatedIds.length
      ? await db.Notification.filter({ related_entity_id: { $in: relatedIds } }, '-created_date', 1000)
      : [];
    const already = new Set(existing.map((n) => `${n.related_entity_type}:${n.related_entity_id}`));

    // Une prescription récurrente revient à chaque échéance : seule une alerte
    // créée dans la fenêtre de l'échéance en cours compte comme déjà envoyée.
    const renewalNotified = (p) => existing.some((n) => n.related_entity_type === 'Prescription'
      && n.related_entity_id === p.id
      && brusselsDate(new Date(n.created_date)) >= addDays(String(p.next_renewal_date).slice(0, 10), -7));

    // Patients concernés (une seule requête)
    const patientIds = [...new Set([...rdvs, ...prescriptions, ...unreadLabs, ...vaccinations]
      .map((r) => r.patient_id).filter(Boolean))];
    const patients = patientIds.length ? await db.Patient.filter({ id: { $in: patientIds } }, '-created_date', 1000) : [];
    const byId = new Map(patients.map((p) => [p.id, p]));

    // Un médecin parti, ou qui n'a pas accès au dossier, ne doit pas recevoir le nom du patient.
    const people = new Map((await db.User.list('email', 1000)).map((u) => [u.email, u]));
    const canRead = (email, patientId) => !byId.has(patientId) || canOpenPatient(people.get(email), byId.get(patientId));
    const mayTell = (email, record) => people.has(email) && canOpenRecord(people.get(email), record);

    const toCreate = [];

    for (const rdv of rdvs) {
      // Un médecin seul a des rendez-vous hors cabinet, pris par lui ou par la réservation en ligne.
      if (!(rdv.cabinet_id === '' ? people.has(rdv.medecin_assigne) : mayTell(rdv.medecin_assigne, rdv)) || already.has(`RendezVous:${rdv.id}`)) continue;
      const isNamed = rdv.patient_id && canRead(rdv.medecin_assigne, rdv.patient_id);
      // Le titre d'un agenda externe est un texte libre : il peut dire pourquoi le patient vient.
      const name = isNamed ? patientName(byId.get(rdv.patient_id)) : rdv.source === 'agenda_externe' ? ''
        : `${rdv.patient_prenom || ''} ${rdv.patient_nom || 'Patient'}`.trim();
      const isToday = rdv.date === todayStr;
      const [today, tomorrow] = name ? [`RDV aujourd'hui : ${name}`, `RDV demain : ${name}`] : [`RDV aujourd'hui à ${rdv.heure_debut}`, `RDV demain à ${rdv.heure_debut}`];
      toCreate.push({
        recipient_email: rdv.medecin_assigne,
        type: 'rdv_reminder',
        priority: isToday ? 'high' : 'normal',
        title: isToday ? today : tomorrow,
        message: `${rdv.type_consultation || 'Consultation'} à ${rdv.heure_debut || '—'}`,
        link: `Agenda?date=${rdv.date}`,
        related_entity_type: 'RendezVous', related_entity_id: rdv.id,
        patient_id: rdv.patient_id, patient_name: name,
      });
      results.rdvReminders++;
    }

    for (const p of prescriptions) {
      if (!mayTell(p.medecin_email, p) || !canRead(p.medecin_email, p.patient_id) || renewalNotified(p)) continue;
      const name = patientName(byId.get(p.patient_id));
      const daysUntil = daysBetween(todayStr, String(p.next_renewal_date).slice(0, 10));
      toCreate.push({
        recipient_email: p.medecin_email,
        type: 'prescription_renewal',
        priority: daysUntil <= 3 ? 'urgent' : daysUntil <= 5 ? 'high' : 'normal',
        title: 'Prescription à renouveler',
        message: daysUntil < 0 ? `${name} - Renouvellement en retard`
          : daysUntil === 0 ? `${name} - Renouvellement aujourd'hui` : `${name} - Renouvellement dans ${daysUntil} jour(s)`,
        link: `Patients?patient=${p.patient_id}`,
        related_entity_type: 'Prescription', related_entity_id: p.id,
        patient_id: p.patient_id, patient_name: name, action_required: true,
      });
      results.prescriptionAlerts++;
    }

    for (const lab of unreadLabs) {
      if (!mayTell(lab.prescriber_email, lab) || !canRead(lab.prescriber_email, lab.patient_id) || already.has(`LabResult:${lab.id}`)) continue;
      const name = patientName(byId.get(lab.patient_id));
      const critical = lab.has_critical === true;
      toCreate.push({
        recipient_email: lab.prescriber_email,
        type: critical ? 'lab_critical' : 'lab_result',
        priority: critical ? 'urgent' : 'normal',
        title: critical ? 'Résultat CRITIQUE' : 'Nouveau résultat labo',
        message: `${name} - ${lab.laboratory_name || 'Laboratoire'}`,
        link: `Patients?patient=${lab.patient_id}`,
        related_entity_type: 'LabResult', related_entity_id: lab.id,
        patient_id: lab.patient_id, patient_name: name, action_required: critical,
      });
      results.labAlerts++;
    }

    for (const v of vaccinations) {
      if (!mayTell(v.administered_by, v) || !canRead(v.administered_by, v.patient_id) || already.has(`Vaccination:${v.id}`)) continue;
      const name = patientName(byId.get(v.patient_id));
      toCreate.push({
        recipient_email: v.administered_by,
        type: 'vaccination_due',
        priority: 'normal',
        title: 'Prochaine dose de vaccin',
        message: `${name} - ${v.vaccine_name} (le ${v.next_dose_date})`,
        link: `Patients?patient=${v.patient_id}`,
        related_entity_type: 'Vaccination', related_entity_id: v.id,
        patient_id: v.patient_id, patient_name: name, action_required: true,
      });
      results.vaccinationAlerts++;
    }

    if (toCreate.length) {
      await db.Notification.bulkCreate(toCreate.map((n) => ({ ...n, read: false, archived: false })));
    }

    // Les rappels sont créés : ne pas noter le passage ne doit pas le faire passer pour un échec.
    await markRemindersDone(db).catch((e) => console.error('Passage non noté :', e?.message));
    // En dernier : l'envoi est lent, et son échec ne prive aucun médecin de ses notifications.
    const patientReminders = await remindPatients(base44).catch((e) => {
      console.error('Rappels aux patients interrompus :', e?.message);
      return null;
    });
    await warnOldRecords(db).catch((e) => console.error('Fins de conservation non vérifiées :', e?.message));
    // Après tout le reste : un agenda qui ne répond pas fait attendre dix secondes.
    const agendas = await readDueLinks(db).catch((e) => {
      console.error('Agendas externes non lus :', e?.message);
      return null;
    });
    return Response.json({ success: true, message: 'Notifications générées', results: { ...results, patientReminders, agendas: agendas?.read ?? null }, completed });
  } catch (error) {
    return serverError('notificationScheduler', error);
  }
}