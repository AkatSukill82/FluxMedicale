import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, 
  ResponsiveContainer, ReferenceLine
} from 'recharts';
import { Plus, TrendingUp, Scale, Ruler, Heart, Thermometer, Activity } from 'lucide-react';
import { format, differenceInMonths, isValid, parseISO } from 'date-fns';
import { usePermissions, PERMISSIONS } from '../auth/RBACGuard';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';

/** Repères d'adulte seulement : ils ne valent rien pour un enfant. */
const adultBmi = (imc) => (imc < 18.5 ? 'insuffisance pondérale' : imc < 25 ? 'corpulence normale' : imc < 30 ? 'surpoids' : 'obésité');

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
  const isChild = patientBirthDate ? differenceInMonths(new Date(), patientBirthDate) < 216 : false; // < 18 ans

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);

  const { data: rawMeasurements = [] } = useQuery({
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
    onError: (error) => {
      toast.error("La mesure n'a pas été enregistrée", { description: plainError(error) });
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

  const latestMeasurement = measurements[0];
  const previousMeasurement = measurements[1];
  const measuredAsAdult = latestMeasurement?.age_mois >= 216;

  const getEvolution = (current, previous, field) => {
    if (!current?.[field] || !previous?.[field]) return null;
    const diff = current[field] - previous[field];
    return diff;
  };

  const weightEvolution = getEvolution(latestMeasurement, previousMeasurement, 'poids_kg');
  const heightEvolution = getEvolution(latestMeasurement, previousMeasurement, 'taille_cm');

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-600" />
            Mesures et constantes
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
        {/* Dernières mesures */}
        {latestMeasurement && (
          <div className="space-y-4 mb-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {latestMeasurement.poids_kg && (
                <div className="p-3 bg-blue-50 rounded-lg">
                  <div className="flex items-center gap-2 text-blue-700 mb-1">
                    <Scale className="w-4 h-4" />
                    <span className="text-sm font-medium">Poids</span>
                  </div>
                  <p className="text-xl font-bold text-blue-900">{latestMeasurement.poids_kg} kg</p>
                  {weightEvolution !== null && (
                    <p className="text-sm text-slate-600">
                      Évolution : {weightEvolution > 0 ? '+' : ''}{weightEvolution.toFixed(1)} kg
                    </p>
                  )}
                </div>
              )}
              {latestMeasurement.taille_cm && (
                <div className="p-3 bg-green-50 rounded-lg">
                  <div className="flex items-center gap-2 text-green-700 mb-1">
                    <Ruler className="w-4 h-4" />
                    <span className="text-sm font-medium">Taille</span>
                  </div>
                  <p className="text-xl font-bold text-green-900">{latestMeasurement.taille_cm} cm</p>
                  {heightEvolution !== null && (
                    <p className="text-sm text-slate-600">
                      Évolution : {heightEvolution > 0 ? '+' : ''}{heightEvolution.toFixed(1)} cm
                    </p>
                  )}
                </div>
              )}
              {latestMeasurement.imc && (
                <div className="p-3 rounded-lg bg-slate-50">
                  <div className="flex items-center gap-2 text-slate-700 mb-1">
                    <TrendingUp className="w-4 h-4" />
                    <span className="text-sm font-medium">IMC</span>
                  </div>
                  <p className="text-xl font-bold">{latestMeasurement.imc}</p>
                  {measuredAsAdult && <p className="text-sm text-slate-600">{adultBmi(latestMeasurement.imc)}</p>}
                </div>
              )}
              {(latestMeasurement.tension_systolique && latestMeasurement.tension_diastolique) && (
                <div className="p-3 bg-rose-50 rounded-lg">
                  <div className="flex items-center gap-2 text-rose-700 mb-1">
                    <Heart className="w-4 h-4" />
                    <span className="text-sm font-medium">Tension</span>
                  </div>
                  <p className="text-xl font-bold text-rose-900">
                    {latestMeasurement.tension_systolique}/{latestMeasurement.tension_diastolique}
                  </p>
                  {measuredAsAdult && <p className="text-sm text-slate-600">Seuil d&apos;hypertension au cabinet : 140/90</p>}
                </div>
              )}
            </div>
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
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DCEF" />
                    <XAxis 
                      dataKey={isChild ? "ageMoisDisplay" : "date"} 
                      tick={{ fontSize: 14 }}
                    />
                    <YAxis 
                      tick={{ fontSize: 14 }}
                      domain={['auto', 'auto']}
                      label={{ value: 'kg', angle: -90, position: 'insideLeft', fontSize: 14 }}
                    />
                    <Tooltip 
                      contentStyle={{ fontSize: 12 }}
                      formatter={(value, name) => [`${value} kg`, name]}
                    />
                    <Legend />
                    <Line 
                      type="monotone" 
                      dataKey="poids_kg" 
                      stroke="#5A3FA0" 
                      strokeWidth={3}
                      dot={{ fill: '#5A3FA0', strokeWidth: 2, r: 5 }}
                      name="Poids"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </TabsContent>

            <TabsContent value="height">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DCEF" />
                    <XAxis 
                      dataKey={isChild ? "ageMoisDisplay" : "date"} 
                      tick={{ fontSize: 14 }}
                    />
                    <YAxis 
                      tick={{ fontSize: 14 }}
                      domain={['auto', 'auto']}
                      label={{ value: 'cm', angle: -90, position: 'insideLeft', fontSize: 14 }}
                    />
                    <Tooltip 
                      contentStyle={{ fontSize: 12 }}
                      formatter={(value, name) => [`${value} cm`, name]}
                    />
                    <Legend />
                    <Line 
                      type="monotone" 
                      dataKey="taille_cm" 
                      stroke="#25804D" 
                      strokeWidth={3}
                      dot={{ fill: '#25804D', strokeWidth: 2, r: 5 }}
                      name="Taille"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </TabsContent>

            <TabsContent value="imc">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DCEF" />
                    <XAxis dataKey="date" tick={{ fontSize: 14 }} />
                    <YAxis 
                      tick={{ fontSize: 14 }}
                      domain={['auto', 'auto']}
                      label={{ value: 'IMC', angle: -90, position: 'insideLeft', fontSize: 14 }}
                    />
                    <Tooltip contentStyle={{ fontSize: 12 }} />
                    {measuredAsAdult && [18.5, 25, 30].map((limit) => (
                      <ReferenceLine key={limit} y={limit} stroke="hsl(var(--muted-foreground))" strokeDasharray="5 5" label={{ value: limit, fontSize: 14 }} />
                    ))}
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
              <p className="mt-2 text-center text-sm text-muted-foreground">
                {measuredAsAdult
                  ? 'Repères adultes : 18,5 (insuffisance), 25 (surpoids), 30 (obésité).'
                  : "Les seuils d'IMC de l'adulte ne valent pas pour un enfant : aucun repère n'est tracé."}
              </p>
            </TabsContent>

            <TabsContent value="vitals">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2DCEF" />
                    <XAxis dataKey="date" tick={{ fontSize: 14 }} />
                    <YAxis tick={{ fontSize: 14 }} />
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