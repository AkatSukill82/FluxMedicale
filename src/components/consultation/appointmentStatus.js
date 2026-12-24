import { base44 } from '@/api/base44Client';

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

/**
 * L'agenda suit la consultation, sans rien demander. Un échec ne gêne jamais le médecin :
 * le statut se corrige aussi depuis l'agenda.
 */
export async function followAppointment({ patientId, day, doctorEmail, statut }) {
  try {
    const appointments = await base44.entities.RendezVous.filter({ patient_id: patientId, date: day }, 'heure_debut', 20);
    const rdv = appointmentToUpdate(appointments, doctorEmail, statut);
    if (rdv) await base44.entities.RendezVous.update(rdv.id, { statut });
    return !!rdv;
  } catch (error) {
    console.warn('Statut du rendez-vous non mis à jour :', error);
    return false;
  }
}
