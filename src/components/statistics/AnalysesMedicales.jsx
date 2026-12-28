import React, { useState, useEffect } from 'react';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent } from '@/components/ui/card';
import { Syringe, AlertTriangle, Heart, Users, Activity, FileCheck
} from 'lucide-react';
import AnalysisSelector, { PREDEFINED_ANALYSES } from './analyses/AnalysisSelector';
import CustomAnalysisCard from './analyses/CustomAnalysisCard';
import DemographySection from './analyses/DemographySection';
import InsuranceSection from './analyses/InsuranceSection';
import VaccinationsSection from './analyses/VaccinationsSection';
import AllergiesSection from './analyses/AllergiesSection';
import ChronicDiseasesSection from './analyses/ChronicDiseasesSection';
import DMGSection from './analyses/DMGSection';

const STORAGE_KEY = 'analyses_medicales_config';

function GaugeCard({ title, value, total, icon: Icon, color, description }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <Card>
      <CardContent className="p-5">
        <div className="mb-3 flex items-center gap-3">
          <div className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center ${color}`}>
            <Icon className="w-5 h-5 text-white" />
          </div>
          <p className="min-w-0 font-semibold leading-tight">{title}</p>
        </div>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold">{value}</span>
              <span className="text-sm text-muted-foreground">/ {total}</span>
            </div>
          </div>
          <span className="text-2xl font-bold" style={{ color: pct > 70 ? 'var(--graphe-vert)' : pct > 40 ? 'var(--graphe-or)' : 'var(--graphe-rouge)' }}>
            {pct}%
          </span>
        </div>
        <Progress value={pct} className="h-2" />
        {description && <p className="text-xs text-muted-foreground mt-2">{description}</p>}
      </CardContent>
    </Card>
  );
}

function StatCard({ title, value, subtitle, icon: Icon, color }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <div className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center ${color}`}>
            <Icon className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="text-2xl font-bold">{value}</p>
            {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// Configuration enregistrée sur ce poste ; ignorée si elle est illisible.
const lireConfig = () => {
  try {
    const config = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      selected: Array.isArray(config?.selected)
        ? config.selected
        : PREDEFINED_ANALYSES.filter(a => a.default).map(a => a.id),
      custom: Array.isArray(config?.custom) ? config.custom : []
    };
  } catch {
    return { selected: PREDEFINED_ANALYSES.filter(a => a.default).map(a => a.id), custom: [] };
  }
};

export default function AnalysesMedicales({ patients, vaccinations, allergies, medicalHistories, dmgs, prescriptions }) {
  const totalPatients = patients?.length || 0;

  const [selectedAnalyses, setSelectedAnalyses] = useState(() => lireConfig().selected);
  const [customAnalyses, setCustomAnalyses] = useState(() => lireConfig().custom);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ selected: selectedAnalyses, custom: customAnalyses }));
  }, [selectedAnalyses, customAnalyses]);

  const isVisible = (id) => selectedAnalyses.includes(id);
  const visibleCustom = customAnalyses.filter(a => selectedAnalyses.includes(a.id));

  // Quick stats
  const allergiesActives = (allergies || []).filter(a => (a.status || 'ACTIVE') === 'ACTIVE');
  const dmgActifs = new Set((dmgs || []).filter(d => d.statut === 'ACTIF').map(d => d.patient_id)).size;
  const vaccinatedCount = new Set((vaccinations || []).map(v => v.patient_id)).size;
  const allergyPatientsCount = new Set(allergiesActives.map(a => a.patient_id)).size;
  const chronicPatientsCount = new Set((medicalHistories || []).filter(h => h.type === 'maladie_chronique' && h.is_active !== false).map(h => h.patient_id)).size;

  return (
    <div className="space-y-6">
      {/* Sélecteur d'analyses */}
      <AnalysisSelector
        selectedAnalyses={selectedAnalyses}
        onSelectionChange={setSelectedAnalyses}
        customAnalyses={customAnalyses}
        onCustomAnalysesChange={setCustomAnalyses}
      />

      {/* Analyses personnalisées */}
      {visibleCustom.length > 0 && (
        <div>
          <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
            <Activity className="w-5 h-5" />
            Analyses personnalisées
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleCustom.map(analysis => (
              <CustomAnalysisCard
                key={analysis.id}
                analysis={analysis}
                patients={patients}
                vaccinations={vaccinations}
                allergies={allergies}
                medicalHistories={medicalHistories}
                prescriptions={prescriptions}
              />
            ))}
          </div>
        </div>
      )}

      {/* Chiffres principaux */}
      {isVisible('barometres') && (
        <div>
          <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
            <Activity className="w-5 h-5" />
            Chiffres de la patientèle
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <GaugeCard title="DMG Actifs" value={dmgActifs} total={totalPatients} icon={FileCheck} color="bg-green-600" description="Patients avec un DMG actif" />
            <GaugeCard title="Patients vaccinés" value={vaccinatedCount} total={totalPatients} icon={Syringe} color="bg-blue-600" description="Au moins 1 vaccination" />
            <GaugeCard title="Patients allergiques" value={allergyPatientsCount} total={totalPatients} icon={AlertTriangle} color="bg-amber-600" description="Au moins 1 allergie active" />
            <GaugeCard title="Maladies chroniques" value={chronicPatientsCount} total={totalPatients} icon={Heart} color="bg-red-600" description="≥ 1 pathologie chronique active" />
          </div>
        </div>
      )}

      {/* KPIs rapides */}
      {isVisible('kpis') && (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatCard title="Total patients" value={totalPatients} icon={Users} color="bg-slate-700" />
          <StatCard title="Vaccinations" value={vaccinations?.length || 0} subtitle="doses administrées" icon={Syringe} color="bg-blue-500" />
          <StatCard title="Allergies actives" value={allergiesActives.length} icon={AlertTriangle} color="bg-amber-500" />
          <StatCard title="Antécédents" value={(medicalHistories || []).length} subtitle="enregistrements" icon={Heart} color="bg-red-500" />
        </div>
      )}

      {/* Démographie */}
      {isVisible('demographie') && (
        <DemographySection patients={patients} />
      )}

      {/* Assurance */}
      {isVisible('assurance') && (
        <InsuranceSection patients={patients} />
      )}

      {/* DMG */}
      {isVisible('dmg') && (
        <DMGSection dmgs={dmgs} totalPatients={totalPatients} />
      )}

      {/* Vaccinations + couverture */}
      {(isVisible('vaccinations') || isVisible('couverture_vaccinale')) && (
        <VaccinationsSection
          vaccinations={vaccinations}
          patients={patients}
          showCoverage={isVisible('couverture_vaccinale')}
        />
      )}

      {/* Allergies */}
      {isVisible('allergies') && (
        <AllergiesSection allergies={allergies} />
      )}

      {/* Maladies chroniques */}
      {isVisible('maladies_chroniques') && (
        <ChronicDiseasesSection medicalHistories={medicalHistories} />
      )}
    </div>
  );
}