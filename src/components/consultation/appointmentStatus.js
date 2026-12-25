import { base44 } from '@/api/base44Client';
import { appointmentToUpdate } from './appointments';

/**
 * L'agenda suit la consultation, sans rien demander. Un échec ne gêne jamais le médecin :
 * le statut se corrige aussi depuis l'agenda.
 */
export async function followAppointment({ patientId, day, doctorEmail, statut, found }) {
  try {
    const appointments = found || await base44.entities.RendezVous.filter({ patient_id: patientId, date: day }, 'heure_debut', 20);
    const rdv = appointmentToUpdate(appointments, doctorEmail, statut);
    if (rdv) await base44.entities.RendezVous.update(rdv.id, { statut });
    return !!rdv;
  } catch (error) {
    console.warn('Statut du rendez-vous non mis à jour :', error);
    return false;
  }
}
