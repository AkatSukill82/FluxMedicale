import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { AlertTriangle, CalendarDays, FolderOpen } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { Button } from '@/components/ui/button';
import { getRdvPatientName, heureEnMinutes } from '../../agenda/agendaUtils';
import WidgetCard from '../WidgetCard';

const dansCombien = (minutes) => {
  if (minutes < 60) return `dans ${minutes} min`;
  const reste = minutes % 60;
  return `dans ${Math.floor(minutes / 60)} h${reste ? ` ${String(reste).padStart(2, '0')}` : ''}`;
};

/** Repère de l'heure actuelle, entre les consultations passées et à venir. */
function RepereMaintenant({ heure }) {
  return (
    <li className="flex items-center gap-3 px-1" aria-label={`Maintenant, ${heure}`}>
      <time className="tabular rounded-full bg-amber-300 px-3 py-0.5 text-sm font-bold text-amber-950">{heure}</time>
      <span className="h-1 flex-1 rounded bg-amber-300" />
    </li>
  );
}

/** Le patient en cours ou suivant : l'information la plus utile de l'écran, en grand. */
function PatientSuivant({ rdv, patient, nom, attente, lien }) {
  return (
    <section className="rounded-3xl bg-orange-200/80 p-5 lg:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="font-bold text-orange-800">{rdv.statut === 'En cours' ? 'Consultation en cours' : 'Patient suivant'}</h2>
        <p className="tabular text-xl font-extrabold">
          {rdv.heure_debut}
          {rdv.statut !== 'En cours' && <span className="ml-2 text-base font-bold text-orange-800">{dansCombien(attente)}</span>}
        </p>
      </div>
      <p className="mt-1 break-words text-3xl font-extrabold">{nom}</p>
      {rdv.motif && <p className="mt-1 break-words text-lg">{rdv.motif}</p>}
      {patient?.allergies && (
        <p className="mt-3 flex items-center gap-2 font-bold text-red-700">
          <AlertTriangle className="h-5 w-5 shrink-0" /> Allergies : {patient.allergies}
        </p>
      )}
      <Button asChild size="lg" className="mt-4 bg-foreground hover:bg-foreground/90">
        <Link to={lien}>{rdv.patient_id ? <><FolderOpen /> Ouvrir le dossier</> : <><CalendarDays /> Ouvrir l&apos;agenda</>}</Link>
      </Button>
    </section>
  );
}

/** Le prochain patient, puis toute la journée en ordre chronologique. */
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
  // Une réservation en ligne n'a pas forcément de dossier patient.
  const lien = (rdv) => (rdv.patient_id ? createPageUrl(`Patients?patient=${rdv.patient_id}`) : agenda);
  const vedette = appointments.find((rdv) => rdv.statut === 'En cours')
    || appointments.slice(position).find((rdv) => rdv.statut !== 'Terminé');

  return (
    <>
      {vedette && (
        <PatientSuivant
          rdv={vedette}
          nom={getRdvPatientName(vedette, patients)}
          patient={patients.find((p) => p.id === vedette.patient_id)}
          attente={heureEnMinutes(vedette.heure_debut) - minutes}
          lien={lien(vedette)}
        />
      )}
      <WidgetCard
        title="La journée"
        icon={CalendarDays}
        tone="bleu"
        aside={<Link to={agenda} className="rounded-full text-primary underline-offset-2 hover:underline">Ouvrir l&apos;agenda</Link>}
        isLoading={isLoading}
        isError={isError}
        onRetry={refetch}
        empty={appointments.length === 0 && 'Aucun rendez-vous prévu aujourd\'hui.'}
      >
        <ul className="space-y-2">
          {appointments.map((rdv, index) => {
            const enCours = rdv.statut === 'En cours';
            const passe = !enCours && (index < position || rdv.statut === 'Terminé');
            return (
              <React.Fragment key={rdv.id}>
                {index === position && repere}
                <li>
                  <Link
                    to={lien(rdv)}
                    className={cn(
                      'flex items-start gap-4 rounded-xl bg-white px-4 py-3 transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      passe && 'bg-sky-200/60 text-sky-900 hover:bg-sky-200',
                      enCours && 'bg-foreground text-white hover:bg-foreground/90'
                    )}
                  >
                    <time className="tabular w-12 shrink-0 text-lg font-extrabold leading-6">{rdv.heure_debut}</time>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-bold">{getRdvPatientName(rdv, patients)}</span>
                      {rdv.motif && <span className="block break-words text-sm">{rdv.motif}</span>}
                    </span>
                    <span className="shrink-0 text-sm font-semibold leading-6">{rdv.statut || 'Planifié'}</span>
                  </Link>
                </li>
              </React.Fragment>
            );
          })}
          {position === appointments.length && repere}
        </ul>
      </WidgetCard>
    </>
  );
}
