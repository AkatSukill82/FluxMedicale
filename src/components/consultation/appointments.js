const BEFORE = ['Planifié', 'Confirmé'];

/** Rendez-vous que cette consultation fait avancer : le premier du jour, chez ce médecin. */
export function appointmentToUpdate(appointments, doctorEmail, statut) {
  const from = statut === 'En cours' ? BEFORE : [...BEFORE, 'En cours'];
  return appointments
    .filter((rdv) => from.includes(rdv.statut || 'Planifié') && (!rdv.medecin_assigne || rdv.medecin_assigne === doctorEmail))
    // Ouvrir le dossier à l'avance ne commence rien : seul un patient noté arrivé passe « En cours ».
    .filter((rdv) => statut !== 'En cours' || rdv.arrive_a)
    .sort((a, b) => (b.statut === 'En cours') - (a.statut === 'En cours') || !!b.arrive_a - !!a.arrive_a
      || String(a.heure_debut).localeCompare(String(b.heure_debut)))[0];
}

/** Motif donné en prenant rendez-vous, pour ne pas le retaper ; vide sans rendez-vous aujourd'hui. */
export const reasonOf = (appointments, doctorEmail) => (appointments
  .filter((rdv) => rdv.statut !== 'Annulé' && (!rdv.medecin_assigne || rdv.medecin_assigne === doctorEmail) && rdv.motif?.trim())
  .sort((a, b) => !!b.arrive_a - !!a.arrive_a || String(a.heure_debut).localeCompare(String(b.heure_debut)))[0]?.motif.trim() || '');

/**
 * Patient suivant de ce médecin : d'abord celui qui attend déjà, sinon le prochain rendez-vous. Un
 * rendez-vous passé dont le patient n'est pas venu ne bloque pas la suite.
 *
 * @param {string} time  heure actuelle, HH:mm
 */
export function nextAppointment(appointments, { doctorEmail, patientId, time }) {
  const waiting = appointments
    .filter((rdv) => rdv.patient_id && rdv.patient_id !== patientId && rdv.medecin_assigne === doctorEmail && BEFORE.includes(rdv.statut || 'Planifié'))
    .sort((a, b) => String(a.heure_debut).localeCompare(String(b.heure_debut)));
  return waiting.find((rdv) => rdv.arrive_a) || waiting.find((rdv) => (rdv.heure_fin || rdv.heure_debut) > time) || null;
}
