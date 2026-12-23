import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Users, FileText, Calendar, TrendingUp } from 'lucide-react';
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
      value: patients.length,
      icon: <Users className="w-5 h-5 text-blue-600" />,
      color: 'bg-blue-100'
    },
    {
      label: 'Consultations (mois)',
      value: consultations.mois,
      icon: <FileText className="w-5 h-5 text-green-600" />,
      color: 'bg-green-100'
    },
    {
      label: 'RDV (semaine)',
      value: appointments.length,
      icon: <Calendar className="w-5 h-5 text-purple-600" />,
      color: 'bg-purple-100'
    },
    {
      label: 'Consultations vs mois précédent, à la même date',
      value: evolution === null ? '-' : `${evolution > 0 ? '+' : ''}${evolution} %`,
      icon: <TrendingUp className="w-5 h-5 text-orange-600" />,
      color: 'bg-orange-100'
    }
  ];

  return (
    <div className="grid grid-cols-2 gap-3">
      {stats.map((stat, idx) => (
        <div key={idx} className={`${stat.color} p-4 rounded-lg`}>
          <div className="flex items-center gap-2 mb-2">
            {stat.icon}
          </div>
          <p className="text-2xl font-bold text-slate-900">{stat.value}</p>
          <p className="text-xs text-slate-600 mt-1">{stat.label}</p>
        </div>
      ))}
    </div>
  );
}