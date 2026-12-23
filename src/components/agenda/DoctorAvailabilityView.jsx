import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Clock, User, CheckCircle, XCircle } from 'lucide-react';
import { format, startOfWeek, addDays } from 'date-fns';
import { fr } from 'date-fns/locale';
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
      const doctors = users.filter(u => ['admin', 'editor'].includes(u.role));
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

          return {
            date: day,
            totalSlots: doctorSlots.length,
            availableSlots,
            isAvailable: availableSlots > 0
          };
        });

        return {
          doctor,
          dailyAvailability
        };
      });
    }
  });

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-5">
          <div className="animate-pulse space-y-4">
            <div className="h-8 bg-slate-200 rounded w-1/3"></div>
            <div className="space-y-2">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-16 bg-slate-200 rounded"></div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (isError) {
    return (
      <Card>
        <CardContent role="alert" className="p-6 text-sm text-red-600">
          Impossible de charger les disponibilités.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="w-5 h-5" />
          Disponibilité des médecins
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Nombre de créneaux libres par jour, d'après les créneaux créés dans l'agenda.
        </p>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {availability?.map(({ doctor, dailyAvailability }) => (
            <div key={doctor.email} className="border rounded-lg p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 shrink-0 bg-blue-100 rounded-full flex items-center justify-center">
                  <User className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="font-semibold text-slate-900">{doctor.full_name}</p>
                  <p className="text-xs text-slate-600">{doctor.specialite || 'Médecin'}</p>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2">
                {dailyAvailability.map(({ date, totalSlots, availableSlots, isAvailable }, idx) => (
                  <div
                    key={idx}
                    title={totalSlots === 0 ? 'Aucun créneau créé' : `${availableSlots} créneau(x) libre(s) sur ${totalSlots}`}
                    className={`p-2 rounded text-center ${
                      isAvailable 
                        ? 'bg-green-50 border border-green-200' 
                        : totalSlots === 0
                          ? 'bg-slate-50 border border-slate-200'
                          : 'bg-red-50 border border-red-200'
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-700">
                      {format(date, 'EEE', { locale: fr })}
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      {format(date, 'd')}
                    </p>
                    <div className="mt-2">
                      {isAvailable ? (
                        <div className="flex items-center justify-center gap-1">
                          <CheckCircle className="w-3 h-3 text-green-600" />
                          <span className="text-xs font-bold text-green-700">
                            {availableSlots}
                          </span>
                        </div>
                      ) : totalSlots === 0 ? (
                        <span className="text-xs text-slate-400">-</span>
                      ) : (
                        <XCircle className="w-4 h-4 text-red-500 mx-auto" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {(!availability || availability.length === 0) && (
            <div className="text-center py-8 text-slate-500">
              <User className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">Aucun médecin configuré</p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}