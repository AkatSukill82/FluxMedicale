import React from 'react';
import { useQuery } from '@tanstack/react-query';
import WidgetCard from '../WidgetCard';
import { base44 } from '@/api/base44Client';
import { endOfWeek, format, startOfMonth, startOfWeek, subMonths } from 'date-fns';

export default function QuickStatsWidget() {
  const today = new Date();
  const jour = format(today, 'yyyy-MM-dd');

  const { data: patients = [] } = useQuery({
    queryKey: ['patients'],
    queryFn: () => base44.entities.Patient.list()
  });

  // Mois en cours, et mois précédent arrêté au même moment pour comparer à durée égale.
  const { data: consultations = { mois: 0, precedent: 0 } } = useQuery({
    queryKey: ['monthly-consultations', jour],
    queryFn: async () => {
      const all = await base44.entities.Consultation.list('-date_consultation');
      const now = new Date();
      const compter = (debut, fin) => all.filter(c => {
        const date = new Date(c.date_consultation);
        return date >= debut && date <= fin;
      }).length;
      return {
        mois: compter(startOfMonth(now), now),
        precedent: compter(startOfMonth(subMonths(now, 1)), subMonths(now, 1))
      };
    }
  });

  const { data: appointments = [] } = useQuery({
    queryKey: ['weekly-appointments', jour],
    queryFn: async () => {
      const all = await base44.entities.RendezVous.list('-date');
      const debut = format(startOfWeek(today, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      const fin = format(endOfWeek(today, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      return all.filter(rdv => rdv.date >= debut && rdv.date <= fin && !['Annulé', 'Report'].includes(rdv.statut));
    }
  });

  const evolution = consultations.precedent > 0
    ? Math.round(((consultations.mois - consultations.precedent) / consultations.precedent) * 100)
    : null;

  const stats = [
    {
      label: 'Patients totaux',
      value: patients.length
    },
    {
      label: 'Consultations (mois)',
      value: consultations.mois
    },
    {
      label: 'RDV (semaine)',
      value: appointments.length
    },
    {
      label: 'Consultations vs mois précédent, à la même date',
      value: evolution === null ? '-' : `${evolution > 0 ? '+' : ''}${evolution} %`
    }
  ];

  return (
    <WidgetCard title="Activité">
      <dl className="divide-y">
        {stats.map(({ label, value }) => (
          <div key={label} className="flex items-baseline justify-between gap-4 px-5 py-3">
            <dt>{label}</dt>
            <dd className="tabular text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </WidgetCard>
  );
}
