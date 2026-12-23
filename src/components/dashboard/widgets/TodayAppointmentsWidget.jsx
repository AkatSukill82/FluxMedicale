import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { getRdvPatientName, heureEnMinutes } from '../../agenda/agendaUtils';
import WidgetCard from '../WidgetCard';

/** Repère « maintenant » : le seul usage du jaune sur cet écran. */
function RepereMaintenant({ heure }) {
  return (
    <li className="flex items-center gap-4 px-5" aria-label={`Maintenant, ${heure}`}>
      <time className="w-12 rounded bg-amber-300 text-center text-sm font-semibold text-amber-950">{heure}</time>
      <span className="h-0.5 flex-1 rounded bg-amber-300" />
    </li>
  );
}

/** La journée en ordre chronologique, avec le repère de l'heure actuelle. */
export default function TodayAppointmentsWidget() {
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setMaintenant(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const jour = format(maintenant, 'yyyy-MM-dd');
  const agenda = createPageUrl(`Agenda?date=${jour}`);

  const { data: appointments = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['today-appointments', jour],
    queryFn: async () => {
      const rdvs = await base44.entities.RendezVous.filter({ date: jour }, 'heure_debut');
      return rdvs
        .filter((rdv) => !['Annulé', 'Report'].includes(rdv.statut))
        .sort((a, b) => (a.heure_debut || '').localeCompare(b.heure_debut || ''));
    },
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients'],
    queryFn: () => base44.entities.Patient.list(),
  });

  const minutes = maintenant.getHours() * 60 + maintenant.getMinutes();
  const suivant = appointments.findIndex((rdv) => heureEnMinutes(rdv.heure_debut) > minutes);
  const position = suivant === -1 ? appointments.length : suivant;
  const repere = <RepereMaintenant key="maintenant" heure={format(maintenant, 'HH:mm')} />;

  return (
    <WidgetCard
      title="Rendez-vous du jour"
      aside={<Link to={agenda} className="font-medium text-primary hover:underline">Ouvrir l&apos;agenda</Link>}
      isLoading={isLoading}
      isError={isError}
      onRetry={refetch}
      empty={appointments.length === 0 && 'Aucun rendez-vous prévu aujourd\'hui.'}
    >
      <ul className="py-2">
        {appointments.map((rdv, index) => {
          const passe = index < position && rdv.statut !== 'En cours';
          return (
            <React.Fragment key={rdv.id}>
              {index === position && repere}
              <li>
                <Link
                  // Une réservation en ligne n'a pas forcément de dossier patient.
                  to={rdv.patient_id ? createPageUrl(`Patients?patient=${rdv.patient_id}`) : agenda}
                  className="flex items-center gap-4 px-5 py-2.5 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                >
                  <time className={cn('w-12 text-[15px] font-semibold', passe && 'font-normal text-muted-foreground')}>
                    {rdv.heure_debut}
                  </time>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate font-medium', passe && 'font-normal text-muted-foreground')}>
                      {getRdvPatientName(rdv, patients)}
                    </span>
                    {rdv.motif && <span className="block truncate text-sm text-muted-foreground">{rdv.motif}</span>}
                  </span>
                  <span className={cn('text-sm text-muted-foreground', rdv.statut === 'En cours' && 'font-semibold text-primary')}>
                    {rdv.statut || 'Planifié'}
                  </span>
                </Link>
              </li>
            </React.Fragment>
          );
        })}
        {position === appointments.length && repere}
      </ul>
    </WidgetCard>
  );
}
