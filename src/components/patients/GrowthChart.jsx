import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, 
  ResponsiveContainer, ReferenceLine, Area, ComposedChart
} from 'recharts';
import { Plus, TrendingUp, Scale, Ruler, Heart, Thermometer, Activity } from 'lucide-react';
import { format, differenceInMonths, isValid, parseISO } from 'date-fns';
import { usePermissions, PERMISSIONS } from '../auth/RBACGuard';
import { toast } from 'sonner';
import GrowthSummaryPanel from '../clinical/GrowthSummaryPanel';

// Données de référence OMS pour courbes de croissance (étendues 0-216 mois / 18 ans)
const WHO_PERCENTILES = {
  weight_boys: {
    p3: [[0, 2.5], [6, 6.4], [12, 7.8], [24, 10.5], [36, 12.5], [48, 14.5], [60, 16.5], [72, 18.5], [84, 20.5], [96, 23], [108, 26], [120, 29], [132, 33], [144, 38], [156, 44], [168, 51], [180, 56], [192, 60], [204, 63], [216, 65]],
    p50: [[0, 3.3], [6, 7.9], [12, 9.6], [24, 12.2], [36, 14.3], [48, 16.3], [60, 18.3], [72, 20.5], [84, 23], [96, 26], [108, 29], [120, 33], [132, 38], [144, 44], [156, 51], [168, 58], [180, 64], [192, 68], [204, 71], [216, 73]],
    p97: [[0, 4.3], [6, 9.7], [12, 11.8], [24, 14.5], [36, 17.0], [48, 19.5], [60, 22.0], [72, 25], [84, 28], [96, 32], [108, 37], [120, 43], [132, 50], [144, 58], [156, 67], [168, 75], [180, 82], [192, 87], [204, 90], [216, 93]]
  },
  weight_girls: {
    p3: [[0, 2.4], [6, 5.8], [12, 7.2], [24, 9.8], [36, 11.8], [48, 13.8], [60, 15.8], [72, 17.5], [84, 19.5], [96, 22], [108, 25], [120, 28], [132, 32], [144, 37], [156, 42], [168, 46], [180, 48], [192, 49], [204, 50], [216, 51]],
    p50: [[0, 3.2], [6, 7.3], [12, 8.9], [24, 11.5], [36, 13.5], [48, 15.8], [60, 17.8], [72, 20], [84, 22.5], [96, 26], [108, 29], [120, 33], [132, 38], [144, 44], [156, 49], [168, 53], [180, 55], [192, 56], [204, 57], [216, 57]],
    p97: [[0, 4.2], [6, 9.0], [12, 11.0], [24, 13.8], [36, 16.2], [48, 19.0], [60, 21.5], [72, 25], [84, 29], [96, 34], [108, 40], [120, 47], [132, 55], [144, 63], [156, 70], [168, 75], [180, 78], [192, 80], [204, 81], [216, 82]]
  },
  height_boys: {
    p3: [[0, 46], [6, 63], [12, 71], [24, 82], [36, 90], [48, 97], [60, 103], [72, 109], [84, 115], [96, 120], [108, 125], [120, 130], [132, 136], [144, 142], [156, 150], [168, 158], [180, 165], [192, 170], [204, 173], [216, 175]],
    p50: [[0, 50], [6, 67], [12, 76], [24, 87], [36, 96], [48, 103], [60, 110], [72, 116], [84, 122], [96, 128], [108, 133], [120, 138], [132, 145], [144, 152], [156, 161], [168, 170], [180, 176], [192, 178], [204, 179], [216, 180]],
    p97: [[0, 54], [6, 71], [12, 81], [24, 92], [36, 102], [48, 110], [60, 118], [72, 124], [84, 130], [96, 136], [108, 142], [120, 149], [132, 157], [144, 166], [156, 175], [168, 182], [180, 187], [192, 189], [204, 190], [216, 191]]
  },
  height_girls: {
    p3: [[0, 45], [6, 61], [12, 69], [24, 80], [36, 88], [48, 95], [60, 101], [72, 107], [84, 112], [96, 117], [108, 122], [120, 127], [132, 133], [144, 141], [156, 148], [168, 152], [180, 154], [192, 155], [204, 156], [216, 156]],
    p50: [[0, 49], [6, 65], [12, 74], [24, 86], [36, 95], [48, 102], [60, 109], [72, 115], [84, 121], [96, 126], [108, 132], [120, 138], [132, 145], [144, 153], [156, 159], [168, 162], [180, 164], [192, 165], [204, 165], [216, 165]],
    p97: [[0, 53], [6, 69], [12, 79], [24, 91], [36, 101], [48, 109], [60, 116], [72, 123], [84, 129], [96, 135], [108, 142], [120, 150], [132, 158], [144, 165], [156, 170], [168, 173], [180, 174], [192, 175], [204, 175], [216, 175]]
  },
  // IMC adultes - valeurs de référence
  imc_adults: {
    underweight: 18.5,
    normal_low: 18.5,
    normal_high: 25,
    overweight: 30,
    obese: 35
  },
  // Tension artérielle adultes
  bp_adults: {
    systolic_normal: 120,
    systolic_elevated: 130,
    systolic_high: 140,
    diastolic_normal: 80,
    diastolic_high: 90
  }
};

// Interpolation linéaire pour obtenir les percentiles à n'importe quel âge
const interpolatePercentile = (data, ageMonths) => {
  for (let i = 0; i < data.length - 1; i++) {
    const [age1, val1] = data[i];
    const [age2, val2] = data[i + 1];
    if (ageMonths >= age1 && ageMonths <= age2) {
      const ratio = (ageMonths - age1) / (age2 - age1);
      return val1 + ratio * (val2 - val1);
    }
  }
  return null;
};

const MEASURE_FIELDS = [
  'poids_kg', 'taille_cm', 'perimetre_cranien_cm',
  'tension_systolique', 'tension_diastolique', 'frequence_cardiaque', 'temperature'
];

export default function GrowthChart({ patient }) {
  const queryClient = useQueryClient();
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [activeTab, setActiveTab] = useState('weight');
  const [newMeasurement, setNewMeasurement] = useState({
    date_mesure: format(new Date(), 'yyyy-MM-dd'),
    poids_kg: '',
    taille_cm: '',
    perimetre_cranien_cm: '',
    tension_systolique: '',
    tension_diastolique: '',
    frequence_cardiaque: '',
    temperature: '',
    notes: ''
  });

  const patientBirthDate = patient?.birthDate ? parseISO(patient.birthDate) : null;
  const patientGender = patient?.gender || 'unknown';
  const isChild = patientBirthDate ? differenceInMonths(new Date(), patientBirthDate) < 216 : false; // < 18 ans

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);

  const { data: rawMeasurements = [], isLoading } = useQuery({
    queryKey: ['growth_measurements', patient?.id],
    queryFn: () => base44.entities.GrowthMeasurement.filter({ patient_id: patient.id }, '-date_mesure'),
    enabled: !!patient?.id
  });

  // Écarter les dates illisibles et calculer l'âge depuis la date de naissance :
  // l'âge enregistré devient faux si celle-ci a été corrigée depuis.
  const measurements = rawMeasurements
    .filter(m => m.date_mesure && isValid(parseISO(m.date_mesure)))
    .map(m => ({
      ...m,
      age_mois: patientBirthDate
        ? differenceInMonths(parseISO(m.date_mesure), patientBirthDate)
        : (m.age_mois ?? null)
    }));

  const handleAdd = () => {
    if (!newMeasurement.date_mesure) {
      toast.error('Veuillez indiquer la date de la mesure');
      return;
    }
    if (!MEASURE_FIELDS.some(field => newMeasurement[field] !== '')) {
      toast.error('Veuillez saisir au moins une mesure');
      return;
    }
    addMutation.mutate(newMeasurement);
  };

  const addMutation = useMutation({
    mutationFn: async (data) => {
      const currentUser = await base44.auth.me();
      const ageMois = patientBirthDate 
        ? differenceInMonths(parseISO(data.date_mesure), patientBirthDate)
        : null;
      
      // Calculer l'IMC si poids et taille sont renseignés
      let imc = null;
      if (data.poids_kg && data.taille_cm) {
        const tailleM = data.taille_cm / 100;
        imc = Math.round((data.poids_kg / (tailleM * tailleM)) * 10) / 10;
      }

      // N'envoyer que les valeurs réellement mesurées
      const measured = Object.fromEntries(
        MEASURE_FIELDS
          .map(field => [field, parseFloat(data[field])])
          .filter(([, value]) => !isNaN(value))
      );

      return base44.entities.GrowthMeasurement.create({
        patient_id: patient.id,
        date_mesure: data.date_mesure,
        ...(ageMois !== null && { age_mois: ageMois }),
        ...measured,
        ...(imc !== null && { imc }),
        ...(data.notes && { notes: data.notes }),
        medecin_email: currentUser.email
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['growth_measurements', patient?.id] });
      queryClient.invalidateQueries({ queryKey: ['growthMeasurements', patient?.id] });
      toast.success('Mesure enregistrée');
      setShowAddDialog(false);
      setNewMeasurement({
        date_mesure: format(new Date(), 'yyyy-MM-dd'),
        poids_kg: '',
        taille_cm: '',
        perimetre_cranien_cm: '',
        tension_systolique: '',
        tension_diastolique: '',
        frequence_cardiaque: '',
        temperature: '',
        notes: ''
      });
    },
    onError: () => {
      toast.error('Erreur lors de l\'enregistrement');
    }
  });

  // Préparer les données pour les graphiques
  const chartData = measurements
    .slice()
    .sort((a, b) => new Date(a.date_mesure) - new Date(b.date_mesure))
    .map(m => ({
      ...m,
      date: format(parseISO(m.date_mesure), 'dd/MM/yy'),
      dateObj: parseISO(m.date_mesure),
      ageMoisDisplay: m.age_mois !== null ? `${Math.floor(m.age_mois / 12)}a ${m.age_mois % 12}m` : null
    }));

  // Données avec percentiles OMS pour enfants
  const getPercentileData = (type) => {
    if (!isChild || !patientBirthDate) return chartData;
    
    const genderKey = patientGender === 'female' ? 'girls' : 'boys';
    const percentiles = type === 'weight' 
      ? WHO_PERCENTILES[`weight_${genderKey}`]
      : WHO_PERCENTILES[`height_${genderKey}`];

    return chartData.map(d => {
      if (d.age_mois === null || d.age_mois > 60) return d;
      return {
        ...d,
        p3: interpolatePercentile(percentiles.p3, d.age_mois),
        p50: interpolatePercentile(percentiles.p50, d.age_mois),
        p97: interpolatePercentile(percentiles.p97, d.age_mois)
      };
    });
  };

  const latestMeasurement = measurements[0];
  const previousMeasurement = measurements[1];

  const getEvolution = (current, previous, field) => {
    if (!current?.[field] || !previous?.[field]) return null;
    const diff = current[field] - previous[field];
    return diff;
  };

  const weightEvolution = getEvolution(latestMeasurement, previousMeasurement, 'poids_kg');
  const heightEvolution = getEvolution(latestMeasurement, previousMeasurement, 'taille_cm');

  // Calculer l'écart par rapport aux normes
  const calculateDeviation = (measurement) => {
    if (!measurement || !patientBirthDate) return null;
    const genderKey = patientGender === 'female' ? 'girls' : 'boys';
    const ageMois = measurement.age_mois;
    
    const deviations = {};
    
    // Poids
    if (measurement.poids_kg && ageMois !== null) {
      const p50Weight = interpolatePercentile(WHO_PERCENTILES[`weight_${genderKey}`].p50, ageMois);
      if (p50Weight) {
        deviations.weight = {
          actual: measurement.poids_kg,
          expected: p50Weight,
          diff: measurement.poids_kg - p50Weight,
          percent: ((measurement.poids_kg - p50Weight) / p50Weight * 100).toFixed(1)
        };
      }
    }
    
    // Taille
    if (measurement.taille_cm && ageMois !== null) {
      const p50Height = interpolatePercentile(WHO_PERCENTILES[`height_${genderKey}`].p50, ageMois);
      if (p50Height) {
        deviations.height = {
          actual: measurement.taille_cm,
          expected: p50Height,
          diff: measurement.taille_cm - p50Height,
          percent: ((measurement.taille_cm - p50Height) / p50Height * 100).toFixed(1)
        };
      }
    }
    
    // IMC (pour adultes)
    if (measurement.imc) {
      const idealIMC = 22; // Centre de la zone normale
      deviations.imc = {
        actual: measurement.imc,
        expected: idealIMC,
        diff: (measurement.imc - idealIMC).toFixed(1),
        status: measurement.imc < 18.5 ? 'insuffisant' : 
                measurement.imc < 25 ? 'normal' : 
                measurement.imc < 30 ? 'surpoids' : 'obèse'
      };
    }
    
    // Tension
    if (measurement.tension_systolique && measurement.tension_diastolique) {
      const normalSys = WHO_PERCENTILES.bp_adults.systolic_normal;
      const normalDia = WHO_PERCENTILES.bp_adults.diastolic_normal;
      deviations.bp = {
        actual: `${measurement.tension_systolique}/${measurement.tension_diastolique}`,
        expected: `${normalSys}/${normalDia}`,
        sysDiff: measurement.tension_systolique - normalSys,
        diaDiff: measurement.tension_diastolique - normalDia,
        status: measurement.tension_systolique >= 140 || measurement.tension_diastolique >= 90 ? 'élevée' :
                measurement.tension_systolique >= 130 || measurement.tension_diastolique >= 85 ? 'limite' : 'normale'
      };
    }
    
    return deviations;
  };

  const latestDeviations = calculateDeviation(latestMeasurement);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-600" />
            Courbes de croissance & Constantes
          </CardTitle>
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            {canEdit && (
              <DialogTrigger asChild>
                <Button size="sm" className="gap-2">
                  <Plus className="w-4 h-4" />
                  Nouvelle mesure
                </Button>
              </DialogTrigger>
            )}
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Ajouter une mesure</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div>
                  <Label>Date</Label>
                  <Input
                    type="date"
                    value={newMeasurement.date_mesure}
                    onChange={(e) => setNewMeasurement({...newMeasurement, date_mesure: e.target.value})}
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="flex items-center gap-2">
                      <Scale className="w-4 h-4" /> Poids (kg)
                    </Label>
                    <Input
                      type="number"
                      step="0.1"
                      placeholder="Ex: 72.5"
                      value={newMeasurement.poids_kg}
                      onChange={(e) => setNewMeasurement({...newMeasurement, poids_kg: e.target.value})}
                    />
                  </div>
                  <div>
                    <Label className="flex items-center gap-2">
                      <Ruler className="w-4 h-4" /> Taille (cm)
                    </Label>
                    <Input
                      type="number"
                      step="0.1"
                      placeholder="Ex: 175"
                      value={newMeasurement.taille_cm}
                      onChange={(e) => setNewMeasurement({...newMeasurement, taille_cm: e.target.value})}
                    />
                  </div>
                </div>

                {isChild && differenceInMonths(new Date(), patientBirthDate) < 36 && (
                  <div>
                    <Label>Périmètre crânien (cm)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      placeholder="Ex: 35"
                      value={newMeasurement.perimetre_cranien_cm}
                      onChange={(e) => setNewMeasurement({...newMeasurement, perimetre_cranien_cm: e.target.value})}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="flex items-center gap-2">
                      <Heart className="w-4 h-4" /> Tension (mmHg)
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        placeholder="Sys"
                        value={newMeasurement.tension_systolique}
                        onChange={(e) => setNewMeasurement({...newMeasurement, tension_systolique: e.target.value})}
                      />
                      <Input
                        type="number"
                        placeholder="Dia"
                        value={newMeasurement.tension_diastolique}
                        onChange={(e) => setNewMeasurement({...newMeasurement, tension_diastolique: e.target.value})}
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="flex items-center gap-2">
                      <Activity className="w-4 h-4" /> FC (bpm)
                    </Label>
                    <Input
                      type="number"
                      placeholder="Ex: 72"
                      value={newMeasurement.frequence_cardiaque}
                      onChange={(e) => setNewMeasurement({...newMeasurement, frequence_cardiaque: e.target.value})}
                    />
                  </div>
                </div>

                <div>
                  <Label className="flex items-center gap-2">
                    <Thermometer className="w-4 h-4" /> Température (°C)
                  </Label>
                  <Input
                    type="number"
                    step="0.1"
                    placeholder="Ex: 37.0"
                    value={newMeasurement.temperature}
                    onChange={(e) => setNewMeasurement({...newMeasurement, temperature: e.target.value})}
                  />
                </div>

                <div>
                  <Label>Notes</Label>
                  <Input
                    placeholder="Observations..."
                    value={newMeasurement.notes}
                    onChange={(e) => setNewMeasurement({...newMeasurement, notes: e.target.value})}
                  />
                </div>

                <Button 
                  className="w-full" 
                  onClick={handleAdd}
                  disabled={addMutation.isPending}
                >
                  {addMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent>
        {/* Bilan de croissance global */}
        <GrowthSummaryPanel patient={patient} measurements={measurements} />

        {/* Résumé des dernières mesures avec comparaison */}
        {latestMeasurement && (
          <div className="space-y-4 mb-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {latestMeasurement.poids_kg && (
                <div className="p-3 bg-blue-50 rounded-lg">
                  <div className="flex items-center gap-2 text-blue-700 mb-1">
                    <Scale className="w-4 h-4" />
                    <span className="text-xs font-medium">Poids</span>
                  </div>
                  <p className="text-xl font-bold text-blue-900">{latestMeasurement.poids_kg} kg</p>
                  {latestDeviations?.weight && (
                    <div className="mt-1 text-xs">
                      <span className="text-slate-500">Norme: {latestDeviations.weight.expected.toFixed(1)} kg</span>
                      <span className={`ml-1 font-medium ${
                        Math.abs(parseFloat(latestDeviations.weight.percent)) <= 10 ? 'text-green-600' :
                        Math.abs(parseFloat(latestDeviations.weight.percent)) <= 20 ? 'text-yellow-600' : 'text-red-600'
                      }`}>
                        ({latestDeviations.weight.percent > 0 ? '+' : ''}{latestDeviations.weight.percent}%)
                      </span>
                    </div>
                  )}
                  {weightEvolution !== null && (
                    <p className={`text-xs ${weightEvolution > 0 ? 'text-green-600' : weightEvolution < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                      Évol: {weightEvolution > 0 ? '+' : ''}{weightEvolution.toFixed(1)} kg
                    </p>
                  )}
                </div>
              )}
              {latestMeasurement.taille_cm && (
                <div className="p-3 bg-green-50 rounded-lg">
                  <div className="flex items-center gap-2 text-green-700 mb-1">
                    <Ruler className="w-4 h-4" />
                    <span className="text-xs font-medium">Taille</span>
                  </div>
                  <p className="text-xl font-bold text-green-900">{latestMeasurement.taille_cm} cm</p>
                  {latestDeviations?.height && (
                    <div className="mt-1 text-xs">
                      <span className="text-slate-500">Norme: {latestDeviations.height.expected.toFixed(1)} cm</span>
                      <span className={`ml-1 font-medium ${
                        Math.abs(parseFloat(latestDeviations.height.percent)) <= 5 ? 'text-green-600' :
                        Math.abs(parseFloat(latestDeviations.height.percent)) <= 10 ? 'text-yellow-600' : 'text-red-600'
                      }`}>
                        ({latestDeviations.height.percent > 0 ? '+' : ''}{latestDeviations.height.percent}%)
                      </span>
                    </div>
                  )}
                  {heightEvolution !== null && (
                    <p className="text-xs text-green-600">
                      Évol: {heightEvolution > 0 ? '+' : ''}{heightEvolution.toFixed(1)} cm
                    </p>
                  )}
                </div>
              )}
              {latestMeasurement.imc && (
                <div className={`p-3 rounded-lg ${
                  latestMeasurement.imc < 18.5 ? 'bg-yellow-50' :
                  latestMeasurement.imc < 25 ? 'bg-emerald-50' :
                  latestMeasurement.imc < 30 ? 'bg-orange-50' : 'bg-red-50'
                }`}>
                  <div className="flex items-center gap-2 text-slate-700 mb-1">
                    <TrendingUp className="w-4 h-4" />
                    <span className="text-xs font-medium">IMC</span>
                  </div>
                  <p className="text-xl font-bold">{latestMeasurement.imc}</p>
                  <div className="mt-1 text-xs">
                    <span className="text-slate-500">Idéal: 18.5-25</span>
                    {latestDeviations?.imc && (
                      <span className={`ml-1 font-medium ${
                        latestDeviations.imc.status === 'normal' ? 'text-green-600' :
                        latestDeviations.imc.status === 'surpoids' ? 'text-orange-600' : 'text-red-600'
                      }`}>
                        • {latestDeviations.imc.status}
                      </span>
                    )}
                  </div>
                </div>
              )}
              {(latestMeasurement.tension_systolique && latestMeasurement.tension_diastolique) && (
                <div className={`p-3 rounded-lg ${
                  latestDeviations?.bp?.status === 'normale' ? 'bg-green-50' :
                  latestDeviations?.bp?.status === 'limite' ? 'bg-yellow-50' : 'bg-rose-50'
                }`}>
                  <div className="flex items-center gap-2 text-rose-700 mb-1">
                    <Heart className="w-4 h-4" />
                    <span className="text-xs font-medium">Tension</span>
                  </div>
                  <p className="text-xl font-bold text-rose-900">
                    {latestMeasurement.tension_systolique}/{latestMeasurement.tension_diastolique}
                  </p>
                  <div className="mt-1 text-xs">
                    <span className="text-slate-500">Norme: 120/80</span>
                    {latestDeviations?.bp && (
                      <span className={`ml-1 font-medium ${
                        latestDeviations.bp.status === 'normale' ? 'text-green-600' :
                        latestDeviations.bp.status === 'limite' ? 'text-yellow-600' : 'text-red-600'
                      }`}>
                        • {latestDeviations.bp.status}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bilan comparatif */}
            {latestDeviations && Object.keys(latestDeviations).length > 0 && (
              <Card className="bg-slate-50 border-slate-200">
                <CardContent className="p-3">
                  <h4 className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-2">
                    <Activity className="w-3 h-3" />
                    Comparaison avec les normes de référence
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                    {latestDeviations.weight && (
                      <div className="flex items-center justify-between gap-3 p-2 bg-white rounded">
                        <span className="text-slate-600">Poids</span>
                        <div className="text-right">
                          <span className="font-medium">{latestDeviations.weight.actual} kg</span>
                          <span className="text-slate-400 mx-1">vs</span>
                          <span className="text-slate-500">{latestDeviations.weight.expected.toFixed(1)} kg</span>
                          <Badge className={`ml-2 text-xs ${
                            Math.abs(parseFloat(latestDeviations.weight.percent)) <= 10 ? 'bg-green-100 text-green-700' :
                            Math.abs(parseFloat(latestDeviations.weight.percent)) <= 20 ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                          }`}>
                            {latestDeviations.weight.percent > 0 ? '+' : ''}{latestDeviations.weight.percent}%
                          </Badge>
                        </div>
                      </div>
                    )}
                    {latestDeviations.height && (
                      <div className="flex items-center justify-between gap-3 p-2 bg-white rounded">
                        <span className="text-slate-600">Taille</span>
                        <div className="text-right">
                          <span className="font-medium">{latestDeviations.height.actual} cm</span>
                          <span className="text-slate-400 mx-1">vs</span>
                          <span className="text-slate-500">{latestDeviations.height.expected.toFixed(1)} cm</span>
                          <Badge className={`ml-2 text-xs ${
                            Math.abs(parseFloat(latestDeviations.height.percent)) <= 5 ? 'bg-green-100 text-green-700' :
                            Math.abs(parseFloat(latestDeviations.height.percent)) <= 10 ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                          }`}>
                            {latestDeviations.height.percent > 0 ? '+' : ''}{latestDeviations.height.percent}%
                          </Badge>
                        </div>
                      </div>
                    )}
                    {latestDeviations.imc && (
                      <div className="flex items-center justify-between gap-3 p-2 bg-white rounded">
                        <span className="text-slate-600">IMC</span>
                        <div className="text-right">
                          <span className="font-medium">{latestDeviations.imc.actual}</span>
                          <span className="text-slate-400 mx-1">vs</span>
                          <span className="text-slate-500">18.5-25 (idéal)</span>
                          <Badge className={`ml-2 text-xs ${
                            latestDeviations.imc.status === 'normal' ? 'bg-green-100 text-green-700' :
                            latestDeviations.imc.status === 'surpoids' ? 'bg-orange-100 text-orange-700' : 'bg-red-100 text-red-700'
                          }`}>
                            {latestDeviations.imc.status}
                          </Badge>
                        </div>
                      </div>
                    )}
                    {latestDeviations.bp && (
                      <div className="flex items-center justify-between gap-3 p-2 bg-white rounded">
                        <span className="text-slate-600">Tension</span>
                        <div className="text-right">
                          <span className="font-medium">{latestDeviations.bp.actual}</span>
                          <span className="text-slate-400 mx-1">vs</span>
                          <span className="text-slate-500">{latestDeviations.bp.expected}</span>
                          <Badge className={`ml-2 text-xs ${
                            latestDeviations.bp.status === 'normale' ? 'bg-green-100 text-green-700' :
                            latestDeviations.bp.status === 'limite' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
                          }`}>
                            {latestDeviations.bp.status}
                          </Badge>
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* Graphiques */}
        {chartData.length > 0 ? (
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="weight">Poids</TabsTrigger>
              <TabsTrigger value="height">Taille</TabsTrigger>
              <TabsTrigger value="imc">IMC</TabsTrigger>
              <TabsTrigger value="vitals">Constantes</TabsTrigger>
            </TabsList>

            <TabsContent value="weight">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={getPercentileData('weight')}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DCEF" />
                    <XAxis 
                      dataKey={isChild ? "ageMoisDisplay" : "date"} 
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis 
                      tick={{ fontSize: 11 }}
                      domain={['auto', 'auto']}
                      label={{ value: 'kg', angle: -90, position: 'insideLeft', fontSize: 11 }}
                    />
                    <Tooltip 
                      contentStyle={{ fontSize: 12 }}
                      formatter={(value, name) => {
                        // name est le libellé de la série, pas la clé de donnée
                        if (name === 'Poids') return [`${value} kg`, name];
                        const label = name === 'P50' ? 'P50 (médiane)' : name;
                        return [value == null ? '—' : `${Number(value).toFixed(1)} kg`, label];
                      }}
                    />
                    <Legend />
                    {isChild && (
                      <>
                        <Area type="monotone" dataKey="p97" stroke="#857A9E" fill="#f1f5f9" name="P97" />
                        <Area type="monotone" dataKey="p50" stroke="#62577A" fill="#E2DCEF" name="P50" />
                        <Area type="monotone" dataKey="p3" stroke="#857A9E" fill="#fff" name="P3" />
                      </>
                    )}
                    <Line 
                      type="monotone" 
                      dataKey="poids_kg" 
                      stroke="#5A3FA0" 
                      strokeWidth={3}
                      dot={{ fill: '#5A3FA0', strokeWidth: 2, r: 5 }}
                      name="Poids"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 p-2 bg-slate-50 rounded text-xs text-center">
                <p className="text-slate-600 mb-1">
                  <span className="inline-block w-3 h-3 bg-slate-200 mr-1"></span>
                  Zone grise = Normes OMS (P3 à P97) • 
                  <span className="text-blue-600 font-semibold ml-1">━ Ligne bleue = Patient</span>
                </p>
                {isChild && (
                  <p className="text-slate-500">
                    Référence: {patientGender === 'female' ? 'filles' : 'garçons'} 0-18 ans
                  </p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="height">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={getPercentileData('height')}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DCEF" />
                    <XAxis 
                      dataKey={isChild ? "ageMoisDisplay" : "date"} 
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis 
                      tick={{ fontSize: 11 }}
                      domain={['auto', 'auto']}
                      label={{ value: 'cm', angle: -90, position: 'insideLeft', fontSize: 11 }}
                    />
                    <Tooltip 
                      contentStyle={{ fontSize: 12 }}
                      formatter={(value, name) => {
                        if (name === 'Taille') return [`${value} cm`, name];
                        const label = name === 'P50' ? 'P50 (médiane)' : name;
                        return [value == null ? '—' : `${Number(value).toFixed(1)} cm`, label];
                      }}
                    />
                    <Legend />
                    {isChild && (
                      <>
                        <Area type="monotone" dataKey="p97" stroke="#857A9E" fill="#f1f5f9" name="P97" />
                        <Area type="monotone" dataKey="p50" stroke="#62577A" fill="#E2DCEF" name="P50" />
                        <Area type="monotone" dataKey="p3" stroke="#857A9E" fill="#fff" name="P3" />
                      </>
                    )}
                    <Line 
                      type="monotone" 
                      dataKey="taille_cm" 
                      stroke="#25804D" 
                      strokeWidth={3}
                      dot={{ fill: '#25804D', strokeWidth: 2, r: 5 }}
                      name="Taille"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </TabsContent>

            <TabsContent value="imc">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DCEF" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis 
                      tick={{ fontSize: 11 }}
                      domain={[15, 35]}
                      label={{ value: 'IMC', angle: -90, position: 'insideLeft', fontSize: 11 }}
                    />
                    <Tooltip contentStyle={{ fontSize: 12 }} />
                    <ReferenceLine y={18.5} stroke="#C78F0A" strokeDasharray="5 5" label={{ value: '18.5', fontSize: 10 }} />
                    <ReferenceLine y={25} stroke="#8A5F06" strokeDasharray="5 5" label={{ value: '25', fontSize: 10 }} />
                    <ReferenceLine y={30} stroke="#CF3347" strokeDasharray="5 5" label={{ value: '30', fontSize: 10 }} />
                    <Line 
                      type="monotone" 
                      dataKey="imc" 
                      stroke="#8A3A7B" 
                      strokeWidth={3}
                      dot={{ fill: '#8A3A7B', strokeWidth: 2, r: 5 }}
                      name="IMC"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="flex gap-4 justify-center mt-2 text-xs">
                <span className="text-yellow-600">― 18.5 (insuffisance)</span>
                <span className="text-orange-600">― 25 (surpoids)</span>
                <span className="text-red-600">― 30 (obésité)</span>
              </div>
            </TabsContent>

            <TabsContent value="vitals">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DCEF" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ fontSize: 12 }} />
                    <Legend />
                    <Line 
                      type="monotone" 
                      dataKey="tension_systolique" 
                      stroke="#CF3347" 
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Systolique"
                      connectNulls
                    />
                    <Line 
                      type="monotone" 
                      dataKey="tension_diastolique" 
                      stroke="#8A5F06" 
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="Diastolique"
                      connectNulls
                    />
                    <Line 
                      type="monotone" 
                      dataKey="frequence_cardiaque" 
                      stroke="#C46FB3" 
                      strokeWidth={2}
                      dot={{ r: 4 }}
                      name="FC (bpm)"
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </TabsContent>
          </Tabs>
        ) : (
          <div className="text-center py-12 text-slate-500">
            <TrendingUp className="w-12 h-12 mx-auto mb-3 text-slate-300" />
            <p>Aucune mesure enregistrée</p>
            <p className="text-sm mt-1">Cliquez sur "Nouvelle mesure" pour commencer le suivi</p>
          </div>
        )}

        {/* Historique des mesures */}
        {measurements.length > 0 && (
          <div className="mt-6">
            <h4 className="font-semibold text-sm mb-3">Historique des mesures</h4>
            <div className="max-h-48 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="text-left p-2">Date</th>
                    <th className="text-right p-2">Poids</th>
                    <th className="text-right p-2">Taille</th>
                    <th className="text-right p-2">IMC</th>
                    <th className="text-right p-2">Tension</th>
                    <th className="text-right p-2">FC</th>
                  </tr>
                </thead>
                <tbody>
                  {measurements.map(m => (
                    <tr key={m.id} className="border-b hover:bg-slate-50">
                      <td className="p-2">{format(parseISO(m.date_mesure), 'dd/MM/yyyy')}</td>
                      <td className="p-2 text-right">{m.poids_kg ? `${m.poids_kg} kg` : '-'}</td>
                      <td className="p-2 text-right">{m.taille_cm ? `${m.taille_cm} cm` : '-'}</td>
                      <td className="p-2 text-right">{m.imc || '-'}</td>
                      <td className="p-2 text-right">
                        {m.tension_systolique && m.tension_diastolique 
                          ? `${m.tension_systolique}/${m.tension_diastolique}` 
                          : '-'}
                      </td>
                      <td className="p-2 text-right">{m.frequence_cardiaque || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}