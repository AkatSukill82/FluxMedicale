import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Génère les notifications automatiques : rappels RDV, prescriptions à
// renouveler, résultats labo non lus, prochaines doses de vaccin.

const patientName = (p) =>
  p ? `${p.name?.[0]?.given?.[0] || ''} ${p.name?.[0]?.family || ''}`.trim() || 'Patient' : 'Patient';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const db = base44.asServiceRole.entities;
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];
    const in7 = new Date(today);
    in7.setDate(in7.getDate() + 7);
    const in7Str = in7.toISOString().split('T')[0];

    const results = { rdvReminders: 0, prescriptionAlerts: 0, vaccinationAlerts: 0, labAlerts: 0 };

    const [rdvs, prescriptions, labs, vaccinations] = await Promise.all([
      db.RendezVous.filter({ date: { $in: [todayStr, tomorrowStr] }, statut: { $in: ['Planifié', 'Confirmé'] } }),
      db.Prescription.filter({ is_recurring: true, tracking_status: 'ACTIVE', next_renewal_date: { $lte: in7Str } }),
      db.LabResult.filter({ status: { $in: ['complete', 'partial'] } }),
      db.Vaccination.filter({ next_dose_date: { $gte: todayStr, $lte: in7Str } }),
    ]);
    const unreadLabs = labs.filter((l) => !l.read_by);

    // Notifications déjà créées pour ces éléments (une seule requête)
    const relatedIds = [...rdvs, ...prescriptions, ...unreadLabs, ...vaccinations].map((r) => r.id);
    const existing = relatedIds.length
      ? await db.Notification.filter({ related_entity_id: { $in: relatedIds } })
      : [];
    const already = new Set(existing.map((n) => `${n.related_entity_type}:${n.related_entity_id}`));

    // Patients concernés (une seule requête)
    const patientIds = [...new Set([...rdvs, ...prescriptions, ...unreadLabs, ...vaccinations]
      .map((r) => r.patient_id).filter(Boolean))];
    const patients = patientIds.length ? await db.Patient.filter({ id: { $in: patientIds } }) : [];
    const byId = new Map(patients.map((p) => [p.id, p]));

    const toCreate = [];

    for (const rdv of rdvs) {
      if (!rdv.medecin_assigne || already.has(`RendezVous:${rdv.id}`)) continue;
      const name = rdv.patient_id ? patientName(byId.get(rdv.patient_id))
        : `${rdv.patient_prenom || ''} ${rdv.patient_nom || 'Patient'}`.trim();
      const isToday = rdv.date === todayStr;
      toCreate.push({
        recipient_email: rdv.medecin_assigne,
        type: 'rdv_reminder',
        priority: isToday ? 'high' : 'normal',
        title: isToday ? `RDV aujourd'hui : ${name}` : `RDV demain : ${name}`,
        message: `${rdv.type_consultation || 'Consultation'} à ${rdv.heure_debut || '—'}${rdv.motif ? ` - ${rdv.motif}` : ''}`,
        link: `Agenda?date=${rdv.date}`,
        related_entity_type: 'RendezVous', related_entity_id: rdv.id,
        patient_id: rdv.patient_id, patient_name: name,
      });
      results.rdvReminders++;
    }

    for (const p of prescriptions) {
      if (!p.medecin_email || already.has(`Prescription:${p.id}`)) continue;
      const name = patientName(byId.get(p.patient_id));
      const daysUntil = Math.ceil((new Date(p.next_renewal_date) - today) / 86400000);
      toCreate.push({
        recipient_email: p.medecin_email,
        type: 'prescription_renewal',
        priority: daysUntil <= 3 ? 'urgent' : daysUntil <= 5 ? 'high' : 'normal',
        title: 'Prescription à renouveler',
        message: daysUntil < 0 ? `${name} - Renouvellement en retard` : `${name} - Renouvellement dans ${daysUntil} jour(s)`,
        link: `Patients?patient=${p.patient_id}`,
        related_entity_type: 'Prescription', related_entity_id: p.id,
        patient_id: p.patient_id, patient_name: name, action_required: true,
      });
      results.prescriptionAlerts++;
    }

    for (const lab of unreadLabs) {
      if (!lab.prescriber_email || already.has(`LabResult:${lab.id}`)) continue;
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
      if (!v.administered_by || already.has(`Vaccination:${v.id}`)) continue;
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

    return Response.json({ success: true, message: 'Notifications générées', results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}