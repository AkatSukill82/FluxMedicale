import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { cn } from '@/lib/utils';
import { hasAgenda } from '@/lib/staff';
import { Loader2 } from 'lucide-react';
import { format, startOfWeek, addDays } from 'date-fns';
import { dateLocale, SHORT_DAY } from '@/i18n/dateLocale';
import { intervalleCreneau, intervalleRdv, seChevauchent } from './agendaUtils';

export default function DoctorAvailabilityView({ currentDate }) {
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });

  const { data: availability, isLoading, isError } = useQuery({
    queryKey: ['doctor-availability', format(weekStart, 'yyyy-MM-dd')],
    queryFn: async () => {
      const [users, slots, appointments] = await Promise.all([
        base44.entities.User.list().catch(() => []),
        base44.entities.CalendarSlot.list('-start_time'),
        base44.entities.RendezVous.list('-date')
      ]);

      // Sans accès à la liste des utilisateurs, on part des propriétaires de créneaux.
      const doctors = users.filter(hasAgenda);
      slots.forEach(({ medecin_email: email }) => {
        if (email && !doctors.some(d => d.email === email)) doctors.push({ email, full_name: email });
      });
      const creneaux = slots
        .map(s => ({ ...s, plage: intervalleCreneau(s) }))
        .filter(s => s.plage);

      // Pour chaque médecin, calculer disponibilités par jour
      const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
      
      return doctors.map(doctor => {
        const dailyAvailability = weekDays.map(day => {
          const dayStr = format(day, 'yyyy-MM-dd');
          
          // Créneaux du médecin pour ce jour
          const doctorSlots = creneaux.filter(s =>
            s.medecin_email === doctor.email &&
            s.type !== 'Bloque' &&
            format(s.plage.debut, 'yyyy-MM-dd') === dayStr
          );
          const blocages = creneaux.filter(s => s.medecin_email === doctor.email && s.type === 'Bloque');

          // RDV du médecin pour ce jour
          const doctorAppointments = appointments.filter(a =>
            a.medecin_assigne === doctor.email &&
            a.date === dayStr &&
            !['Annulé', 'Report'].includes(a.statut)
          );

          // Un créneau est libre s'il n'est ni réservé, ni recouvert par un rendez-vous
          // ou une indisponibilité (un rendez-vous long occupe plusieurs créneaux).
          const availableSlots = doctorSlots.filter(s =>
            (s.statut || 'Disponible') === 'Disponible' &&
            !blocages.some(b => seChevauchent(s.plage, b.plage)) &&
            !doctorAppointments.some(a => seChevauchent(s.plage, intervalleRdv(a)))
          ).length;

          return { date: day, totalSlots: doctorSlots.length, availableSlots };
        });

        return {
          doctor,
          dailyAvailability
        };
      });
    }
  });

  if (isLoading) return <div className="flex justify-center p-6"><Loader2 className="animate-spin" /></div>;
  if (isError) return <p role="alert" className="text-red-800">Les plages libres n&apos;ont pas pu être chargées.</p>;

  return (
    <div className="space-y-5">
      <p className="text-muted-foreground">Semaine du {format(weekStart, 'd MMMM', { locale: dateLocale })}, d&apos;après vos heures de consultation.</p>
      {availability.length === 0 && <p>Aucune heure de consultation encodée.</p>}
      {availability.map(({ doctor, dailyAvailability }) => (
        <section key={doctor.email}>
          <h3 className="mb-2 font-semibold">{doctor.full_name}</h3>
          <div className="grid grid-cols-7 gap-1.5">
            {dailyAvailability.map(({ date, totalSlots, availableSlots }) => (
              <div
                key={date.toISOString()}
                title={totalSlots === 0 ? 'Pas de consultation ce jour-là' : `${availableSlots} libre(s) sur ${totalSlots}`}
                className={cn(
                  'rounded-2xl py-2 text-center text-sm',
                  totalSlots === 0 ? 'bg-secondary text-muted-foreground' : availableSlots > 0 ? 'bg-green-100 text-green-950' : 'bg-orange-100 text-orange-950',
                )}
              >
                <p>{format(date, `${SHORT_DAY} d`, { locale: dateLocale })}</p>
                <p className="tabular text-lg font-semibold">{totalSlots === 0 ? '-' : availableSlots}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
