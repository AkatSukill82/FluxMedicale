import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, Heart, Loader2, FlaskConical, Syringe } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { differenceInCalendarDays, format } from 'date-fns';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getPatientDisplayName, parseLocalDate } from '../../agenda/agendaUtils';

// Jours calendaires jusqu'à la prochaine dose, ou null si la date est inexploitable.
const joursAvant = (valeur) => {
  const date = parseLocalDate(valeur);
  return date ? differenceInCalendarDays(date, new Date()) : null;
};

export default function PatientAlertsWidget() {
  const navigate = useNavigate();

  const { data: allergies = [], isLoading: loadingAllergies } = useQuery({
    queryKey: ['active-allergies'],
    queryFn: async () => {
      // Pas de limite avant le tri par gravité : une allergie vitale ancienne serait ignorée.
      const all = await base44.entities.Allergy.filter({ status: 'ACTIVE' }, '-created_date');
      return all.filter(a => a.severity === 'LIFE_THREATENING' || a.severity === 'SEVERE');
    }
  });

  const { data: vaccinations = [], isLoading: loadingVaccinations } = useQuery({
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

  const { data: criticalLabs = [], isLoading: loadingLabs } = useQuery({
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

  if (isLoading) {
    return (
      <Card className="shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-orange-500" />
            Alertes patients
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        </CardContent>
      </Card>
    );
  }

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
        icon: <FlaskConical className="w-4 h-4" />,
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
        icon: <FlaskConical className="w-4 h-4" />,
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
        icon: <Syringe className="w-4 h-4" />,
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
        icon: <Syringe className="w-4 h-4" />,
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
      icon: <Heart className="w-4 h-4" />,
      date: a.created_date
    });
  });

  // Sort by priority
  alerts.sort((a, b) => a.priority - b.priority);
  const displayAlerts = alerts.slice(0, 8);

  const severityStyles = {
    CRITICAL: { bg: 'bg-red-50 hover:bg-red-100', icon: 'bg-red-200 text-red-700', badge: 'bg-red-600' },
    LIFE_THREATENING: { bg: 'bg-red-50 hover:bg-red-100', icon: 'bg-red-200 text-red-700', badge: 'bg-red-600' },
    HIGH: { bg: 'bg-orange-50 hover:bg-orange-100', icon: 'bg-orange-200 text-orange-700', badge: 'bg-orange-500' },
    SEVERE: { bg: 'bg-orange-50 hover:bg-orange-100', icon: 'bg-orange-200 text-orange-700', badge: 'bg-orange-500' },
    MODERATE: { bg: 'bg-yellow-50 hover:bg-yellow-100', icon: 'bg-yellow-200 text-yellow-700', badge: 'bg-yellow-500' },
  };


  const overdueCount = alerts.filter(a => a.type === 'vaccination_overdue').length;
  const labCount = alerts.filter(a => a.type === 'lab_critical' || a.type === 'lab_abnormal').length;

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-orange-500" />
            Alertes patients
          </CardTitle>
          {alerts.length > 0 && (
            <Badge variant="destructive" className="text-xs">
              {alerts.length}
            </Badge>
          )}
        </div>
        {alerts.length > 0 && (
          <div className="flex gap-2 flex-wrap mt-1">
            {labCount > 0 && (
              <Badge variant="outline" className="text-xs gap-1 text-red-700 border-red-200 bg-red-50">
                <FlaskConical className="w-3 h-3" /> {labCount} labo
              </Badge>
            )}
            {overdueCount > 0 && (
              <Badge variant="outline" className="text-xs gap-1 text-orange-700 border-orange-200 bg-orange-50">
                <Syringe className="w-3 h-3" /> {overdueCount} vaccin(s) en retard
              </Badge>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent>
        {displayAlerts.length === 0 ? (
          <div className="text-center py-6 text-slate-500">
            <AlertTriangle className="w-10 h-10 mx-auto mb-2 opacity-20" />
            <p className="text-sm">Aucune alerte patient</p>
            <p className="text-xs text-slate-400 mt-1">Tout est en ordre</p>
          </div>
        ) : (
          <div className="space-y-2">
            {displayAlerts.map((alert, idx) => {
              const style = severityStyles[alert.severity] || severityStyles.MODERATE;
              return (
                <button
                  type="button"
                  key={idx}
                  onClick={() => {
                    // Les resultats de laboratoire se consultent dans le
                    // dossier du patient concerne.
                    navigate(createPageUrl(`Patients?patient=${alert.patient_id}`));
                  }}
                  className={`w-full text-left flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${style.bg}`}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${style.icon}`}>
                    {alert.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {getPatientName(alert.patient_id)}
                    </p>
                    <p className="text-xs text-slate-700 truncate">{alert.message}</p>
                    {alert.detail && (
                      <p className="text-xs text-slate-500 truncate">{alert.detail}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}