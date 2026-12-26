import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { atTime } from '@/i18n/dateLocale';
import { useOfflineConsultations } from '../../offline/useOfflineData';
import { formatDate } from '../../prescriptions/drugSafety';

const OVER = ['Annulé', 'Reporté', 'Terminé'];

function Fact({ label, children }) {
  return <div><dt className="text-muted-foreground">{label}</dt><dd className="tabular font-semibold">{children}</dd></div>;
}

function LastVisit({ patientId }) {
  const { data } = useOfflineConsultations(patientId);
  if (!data) return null;
  const dates = data.filter((c) => c.statut !== 'Brouillon' && c.date_consultation).map((c) => c.date_consultation).sort((a, b) => new Date(b) - new Date(a));
  return <Fact label="Dernière consultation">{dates.length ? formatDate(dates[0]) : 'Aucune'}</Fact>;
}

/**
 * Quand le patient est venu et quand il revient, en haut de son dossier.
 *
 * @param {boolean} hasVisits  le secrétariat ne lit pas les consultations : seulement le rendez-vous
 */
export default function VisitDates({ patientId, hasVisits, className }) {
  const { data: next, isSuccess } = useQuery({
    queryKey: ['rendezvous', 'patient', patientId],
    queryFn: () => base44.entities.RendezVous.filter({ patient_id: patientId }, '-date', 50),
    staleTime: 0,
    select: (all) => {
      const now = formatDate(new Date(), 'yyyy-MM-dd HH:mm');
      return all.filter((rdv) => !OVER.includes(rdv.statut)).map((rdv) => `${rdv.date} ${rdv.heure_debut || '23:59'}`).filter((time) => time >= now).sort()[0] || null;
    },
  });
  return (
    <dl className={className}>
      {hasVisits && <LastVisit patientId={patientId} />}
      {isSuccess && <Fact label="Prochain rendez-vous">{next ? formatDate(next.replace(' ', 'T'), next.endsWith('23:59') ? 'dd/MM/yyyy' : atTime('dd/MM/yyyy')) : 'Aucun'}</Fact>}
    </dl>
  );
}
