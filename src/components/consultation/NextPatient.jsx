import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { createPageUrl } from '@/utils';
import { getRdvPatientName } from '../agenda/agendaUtils';
import { nextAppointment } from './appointments';

const loadNext = async (doctorEmail, patientId) => {
  const now = new Date();
  const appointments = await base44.entities.RendezVous.filter({ date: format(now, 'yyyy-MM-dd'), medecin_assigne: doctorEmail }, 'heure_debut', 200);
  const appointment = nextAppointment(appointments, { doctorEmail, patientId, time: format(now, 'HH:mm') });
  if (!appointment) return null;
  const [patient] = await base44.entities.Patient.filter({ id: appointment.patient_id });
  return patient ? { appointment, patient } : null;
};

/**
 * Dossier du patient suivant, en un geste. Nom, heure et date de naissance : assez pour vérifier que
 * c'est la bonne personne avant d'écrire. Sans rendez-vous, rien ne s'affiche.
 */
export default function NextPatient({ doctorEmail, patientId, ...props }) {
  const { data: next } = useQuery({ queryKey: ['next-patient', doctorEmail, patientId], queryFn: () => loadNext(doctorEmail, patientId) });
  if (!next) return null;
  const { appointment, patient } = next;
  const born = patient.birthDate?.slice(0, 10).split('-').reverse().join('/');
  return (
    <Button asChild size="lg" {...props}>
      <Link to={createPageUrl(`Patients?patient=${patient.id}`)}>
        <span className="min-w-0 text-left">
          <span className="block break-words">Suivant : <span translate="no">{getRdvPatientName(appointment, [patient])}</span>, {appointment.heure_debut}</span>
          <span className="block text-sm font-normal opacity-80">
            {[
              appointment.arrive_a && (patient.gender === 'female' ? 'arrivée' : 'arrivé'),
              born ? `né${patient.gender === 'female' ? 'e' : patient.gender === 'male' ? '' : '(e)'} le ${born}` : 'date de naissance non notée',
            ].filter(Boolean).join(', ')}
          </span>
        </span>
        <ArrowRight className="ml-auto" />
      </Link>
    </Button>
  );
}
