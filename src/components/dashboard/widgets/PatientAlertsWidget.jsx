import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, FlaskConical, Syringe } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { createPageUrl } from '@/utils';
import { differenceInCalendarDays, format } from 'date-fns';
import { getPatientDisplayName, parseLocalDate } from '../../agenda/agendaUtils';
import WidgetCard from '../WidgetCard';

const APERCU = 5;

// Jours calendaires jusqu'à la prochaine dose, ou null si la date est inexploitable.
const joursAvant = (valeur) => {
  const date = parseLocalDate(valeur);
  return date ? differenceInCalendarDays(date, new Date()) : null;
};

export default function PatientAlertsWidget() {
  const [toutAfficher, setToutAfficher] = useState(false);
  const { data: allergies = [], isLoading: loadingAllergies, isError: allergiesError, refetch: refetchAllergies } = useQuery({
    queryKey: ['active-allergies'],
    queryFn: async () => {
      // Pas de limite avant le tri par gravité : une allergie vitale ancienne serait ignorée.
      const all = await base44.entities.Allergy.filter({ status: 'ACTIVE' }, '-created_date');
      return all.filter(a => a.severity === 'LIFE_THREATENING' || a.severity === 'SEVERE');
    }
  });

  const { data: vaccinations = [], isLoading: loadingVaccinations, isError: vaccinationsError, refetch: refetchVaccinations } = useQuery({
    queryKey: ['vaccination-alerts'],
    queryFn: async () => {
      const all = await base44.entities.Vaccination.list('-vaccination_date');
      return all.filter(v => {
        const daysUntil = joursAvant(v.next_dose_date);
        if (daysUntil === null || daysUntil > 30) return false; // garde les dates passées et proches
        // La dose suivante a déjà été administrée : plus rien à planifier.
        return !all.some(autre =>
          autre.id !== v.id && autre.patient_id === v.patient_id &&
          autre.vaccine_name === v.vaccine_name && autre.vaccination_date > v.vaccination_date
        );
      });
    }
  });

  const { data: criticalLabs = [], isLoading: loadingLabs, isError: labsError, refetch: refetchLabs } = useQuery({
    queryKey: ['critical-lab-results'],
    queryFn: async () => {
      const results = await base44.entities.LabResult.list('-result_date', 500);
      return results.filter(r => r.status !== 'archived' && (r.has_critical || (r.has_abnormal && !r.read_by)));
    }
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients'],
    queryFn: () => base44.entities.Patient.list()
  });

  const isLoading = loadingAllergies || loadingVaccinations || loadingLabs;
  // Une source en échec ne doit pas passer pour « aucune alerte ».
  const isError = allergiesError || vaccinationsError || labsError;

  const getPatientName = (patientId) =>
    getPatientDisplayName(patients.find(p => p.id === patientId)) || 'Patient inconnu';

  // Build alerts list
  const alerts = [];

  // Résultats labo critiques (priorité maximale)
  criticalLabs.forEach(lab => {
    const criticalResults = (lab.results || []).filter(r => 
      r.flag === 'critical_high' || r.flag === 'critical_low'
    );
    const abnormalResults = (lab.results || []).filter(r => 
      r.flag === 'high' || r.flag === 'low' || r.flag === 'abnormal'
    );

    if (criticalResults.length > 0 || lab.has_critical) {
      alerts.push({
        type: 'lab_critical',
        priority: 1,
        severity: 'CRITICAL',
        patient_id: lab.patient_id,
        message: criticalResults.length > 0
          ? `Résultat critique : ${criticalResults.map(r => r.name).join(', ')}`
          : 'Résultat critique à consulter',
        detail: lab.laboratory_name,
        icon: <FlaskConical className="h-5 w-5" />,
        date: lab.result_date
      });
    } else if (!lab.read_by) {
      alerts.push({
        type: 'lab_abnormal',
        priority: 2,
        severity: 'HIGH',
        patient_id: lab.patient_id,
        message: abnormalResults.length > 0
          ? `Résultat anormal non lu : ${abnormalResults.map(r => r.name).slice(0, 3).join(', ')}`
          : 'Résultat anormal non lu',
        detail: lab.laboratory_name,
        icon: <FlaskConical className="h-5 w-5" />,
        date: lab.result_date
      });
    }
  });

  // Vaccins en retard (passés)
  vaccinations.forEach(v => {
    const daysUntil = joursAvant(v.next_dose_date);
    const datePrevue = format(parseLocalDate(v.next_dose_date), 'dd/MM/yyyy');
    if (daysUntil < 0) {
      alerts.push({
        type: 'vaccination_overdue',
        priority: 2,
        severity: 'HIGH',
        patient_id: v.patient_id,
        message: `Vaccin en retard : ${v.vaccine_name}`,
        detail: `Prévu le ${datePrevue} (${Math.abs(daysUntil)} j de retard)`,
        icon: <Syringe className="h-5 w-5" />,
        date: v.next_dose_date
      });
    } else {
      alerts.push({
        type: 'vaccination_upcoming',
        priority: 3,
        severity: 'MODERATE',
        patient_id: v.patient_id,
        message: `Vaccination à planifier : ${v.vaccine_name}`,
        detail: `Prévue le ${datePrevue} (${daysUntil === 0 ? "aujourd'hui" : `dans ${daysUntil} j`})`,
        icon: <Syringe className="h-5 w-5" />,
        date: v.next_dose_date
      });
    }
  });

  // Allergies sévères
  allergies.forEach(a => {
    alerts.push({
      type: 'allergy',
      priority: a.severity === 'LIFE_THREATENING' ? 1 : 2,
      severity: a.severity,
      patient_id: a.patient_id,
      message: `Allergie sévère : ${a.allergen}`,
      detail: a.reaction || '',
      icon: <AlertTriangle className="h-5 w-5" />,
      date: a.created_date
    });
  });

  // Sort by priority
  alerts.sort((a, b) => a.priority - b.priority);
  const displayAlerts = toutAfficher ? alerts : alerts.slice(0, APERCU);
  const isUrgent = (alert) => ['CRITICAL', 'LIFE_THREATENING'].includes(alert.severity);

  return (
    <WidgetCard
      title="À ne pas oublier"
      icon={AlertTriangle}
      tone="jaune"
      aside={alerts.length > 0 && `${alerts.length} alerte${alerts.length > 1 ? 's' : ''}`}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => { refetchAllergies(); refetchVaccinations(); refetchLabs(); }}
      empty={alerts.length === 0 && 'Aucune alerte : pas de résultat critique, de vaccin en retard ni d\'allergie sévère.'}
    >
      <ul className="space-y-2">
        {displayAlerts.map((alert, idx) => (
          <li key={idx}>
            <Link
              to={createPageUrl(`Patients?patient=${alert.patient_id}`)}
              className="flex gap-3 rounded-xl bg-white/80 px-4 py-3 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className={cn('mt-0.5', isUrgent(alert) ? 'text-red-600' : 'text-amber-700')}>{alert.icon}</span>
              <span className="min-w-0">
                <span className="block break-words text-base font-bold">{getPatientName(alert.patient_id)}</span>
                <span className={cn('block break-words font-semibold', isUrgent(alert) && 'text-red-700')}>{alert.message}</span>
                {alert.detail && <span className="block break-words text-sm text-muted-foreground">{alert.detail}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {alerts.length > APERCU && (
        <Button variant="outline" className="mt-3 w-full border-transparent" onClick={() => setToutAfficher(!toutAfficher)}>
          {toutAfficher ? 'Réduire' : `Voir les ${alerts.length - APERCU} autres`}
        </Button>
      )}
    </WidgetCard>
  );
}
