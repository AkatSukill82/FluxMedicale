import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import {
  Calendar as CalendarIcon,
  BarChart3,
  PieChart as PieChartIcon,
  TrendingUp,
  Stethoscope,
  Pill,
  Download,
  RefreshCw,
  Loader2
} from 'lucide-react';
import { format, subMonths, startOfMonth, endOfMonth, startOfDay, endOfDay, isValid, eachMonthOfInterval } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import ClinicalStatistics from './ClinicalStatistics';
import AnalysesMedicales from './AnalysesMedicales';
import { usePermissions, PERMISSIONS } from '../auth/RBACGuard';
import { toast } from 'sonner';
import StatStrip from '../StatStrip';
import { usePractice } from '../cabinet/usePractice';

const COLORS = ['var(--graphe-violet)', 'var(--graphe-vert)', 'var(--graphe-or)', 'var(--graphe-rouge)', 'var(--graphe-prune)', 'var(--graphe-rose)', 'var(--graphe-lavande)', 'var(--graphe-pousse)'];

const LIBELLES_STATUT = { Completee: 'Complétée', Verrouillee: 'Verrouillée' };

// Les `n` derniers mois calendaires, mois en cours compris.
const derniersMois = (n) => ({
  start: startOfMonth(subMonths(new Date(), n - 1)),
  end: endOfMonth(new Date())
});

// Cellule CSV : neutralise les formules interprétées par les tableurs.
const celluleCsv = (valeur) => {
  let texte = String(valeur ?? '');
  if (/^[=+\-@\t\r]/.test(texte)) texte = `'${texte}`;
  return /[";\n\r]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
};

/** Activité du cabinet : consultations, diagnostics, ordonnances et profil des patients sur une période. */
export default function ActivityStatistics() {
  const [dateRange, setDateRange] = useState(() => derniersMois(3));
  const [chosenPraticien, setSelectedPraticien] = useState(null);
  const { shared, members } = usePractice();

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const { hasPermission } = usePermissions(currentUser);
  // À plusieurs, un médecin arrive sur ses propres chiffres.
  const selectedPraticien = chosenPraticien ?? (shared && currentUser?.role === 'editor' ? currentUser.email : 'all');

  // Toutes les données sont chargées une fois ; période et praticien filtrent en mémoire.
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['statisticsData'],
    queryFn: async () => {
      const [consultations, prescriptions, users, patients, vaccinations, allergies, medicalHistories, dmgs] = await Promise.all([
        base44.entities.Consultation.list('-date_consultation', 5000),
        base44.entities.Prescription.list('-date_prescription', 5000),
        base44.entities.User.list().catch(() => []),
        base44.entities.Patient.list('-created_date', 5000).catch(() => []),
        base44.entities.Vaccination.list('-vaccination_date', 5000).catch(() => []),
        base44.entities.Allergy.list('-created_date', 5000).catch(() => []),
        base44.entities.MedicalHistory.list('-created_date', 5000).catch(() => []),
        base44.entities.DMG.list('-created_date', 5000).catch(() => [])
      ]);
      return { consultations, prescriptions, users: users.filter(u => u.role === 'admin' || u.role === 'editor'), patients, vaccinations, allergies, medicalHistories, dmgs };
    }
  });

  // Le dernier jour choisi est compris en entier.
  const debutPeriode = startOfDay(dateRange.start);
  const finPeriode = endOfDay(dateRange.end);
  const dansPeriode = (valeur) => {
    const date = new Date(valeur || NaN);
    return isValid(date) && date >= debutPeriode && date <= finPeriode;
  };
  const duPraticien = (email) => selectedPraticien === 'all' || email === selectedPraticien;

  const filteredConsultations = data?.consultations?.filter(c =>
    dansPeriode(c.date_consultation) && duPraticien(c.medecin_email)
  ) || [];

  const filteredPrescriptions = data?.prescriptions?.filter(p =>
    dansPeriode(p.date_prescription) && duPraticien(p.medecin_email)
  ) || [];

  // Praticiens proposés : comptes accessibles, complétés par ceux présents dans les données.
  const isDoctor = (person) => person.role === 'admin' || person.role === 'editor';
  const praticiens = data?.users?.length ? [...data.users] : members.filter(isDoctor);
  [...(data?.consultations || []), ...(data?.prescriptions || [])].forEach(({ medecin_email: email }) => {
    if (email && !praticiens.some(p => p.email === email)) praticiens.push({ email, full_name: email });
  });

  // Consultations by status
  const consultationsByStatus = filteredConsultations.reduce((acc, c) => {
    const status = LIBELLES_STATUT[c.statut] || c.statut || 'Non défini';
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});

  const statusChartData = Object.entries(consultationsByStatus).map(([name, value]) => ({
    name,
    value
  }));

  // Évolution mensuelle : les mois sans consultation apparaissent à zéro.
  const consultationsByMonth = filteredConsultations.reduce((acc, c) => {
    const month = format(new Date(c.date_consultation), 'yyyy-MM');
    acc[month] = (acc[month] || 0) + 1;
    return acc;
  }, {});

  const trendChartData = eachMonthOfInterval({ start: debutPeriode, end: finPeriode }).map(mois => ({
    name: format(mois, 'MMM yyyy', { locale: dateLocale }),
    consultations: consultationsByMonth[format(mois, 'yyyy-MM')] || 0
  }));

  // Consultations by praticien
  const consultationsByPraticien = filteredConsultations.reduce((acc, c) => {
    const praticien = praticiens.find(u => u.email === c.medecin_email)?.full_name || c.medecin_email || 'Non assigné';
    acc[praticien] = (acc[praticien] || 0) + 1;
    return acc;
  }, {});

  const praticienChartData = Object.entries(consultationsByPraticien).map(([name, value]) => ({
    name: name.length > 15 ? name.substring(0, 15) + '...' : name,
    consultations: value
  }));

  // Top diagnostics
  const diagnosticCounts = filteredConsultations.reduce((acc, c) => {
    if (c.diagnostic) {
      const diag = c.diagnostic.substring(0, 50);
      acc[diag] = (acc[diag] || 0) + 1;
    }
    return acc;
  }, {});

  const topDiagnostics = Object.entries(diagnosticCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, value]) => ({ name, value }));

  // Top medications
  const medicationCounts = filteredPrescriptions.reduce((acc, p) => {
    p.medicaments?.forEach(m => {
      const name = m.nom_produit || 'Inconnu';
      acc[name] = (acc[name] || 0) + 1;
    });
    return acc;
  }, {});

  const topMedications = Object.entries(medicationCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, value]) => ({ name: name.length > 25 ? name.substring(0, 25) + '...' : name, prescriptions: value }));

  // Prescriptions by status
  const prescriptionsByStatus = filteredPrescriptions.reduce((acc, p) => {
    const status = p.statut_recip_e || 'Brouillon';
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});

  const prescriptionStatusData = Object.entries(prescriptionsByStatus).map(([name, value]) => ({
    name,
    value
  }));

  // Stats summary
  const totalConsultations = filteredConsultations.length;
  const totalPrescriptions = filteredPrescriptions.length;
  const uniquePatients = new Set(filteredConsultations.map(c => c.patient_id)).size;
  const avgPrescriptionsPerConsult = totalConsultations > 0 
    ? (totalPrescriptions / totalConsultations).toFixed(2) 
    : 0;

  // Export des chiffres affichés (agrégats uniquement, aucune donnée nominative).
  const handleExport = () => {
    const praticien = praticiens.find(p => p.email === selectedPraticien);
    const lignes = [
      ['Statistiques', `${format(debutPeriode, 'dd/MM/yyyy')} au ${format(finPeriode, 'dd/MM/yyyy')}`],
      ['Praticien', selectedPraticien === 'all' ? 'Tous les praticiens' : (praticien?.full_name || selectedPraticien)],
      [],
      ['Indicateur', 'Valeur'],
      ['Consultations', totalConsultations],
      ['Prescriptions', totalPrescriptions],
      ['Patients uniques', uniquePatients],
      ['Prescriptions par consultation', String(avgPrescriptionsPerConsult).replace('.', ',')],
      [],
      ['Mois', 'Consultations'],
      ...trendChartData.map(d => [d.name, d.consultations]),
      [],
      ['Statut des consultations', 'Nombre'],
      ...statusChartData.map(d => [d.name, d.value]),
      [],
      ['Praticien', 'Consultations'],
      ...Object.entries(consultationsByPraticien),
      [],
      ['Diagnostic', 'Cas'],
      ...topDiagnostics.map(d => [d.name, d.value]),
      [],
      ['Médicament', 'Prescriptions'],
      ...topMedications.map(d => [d.name, d.prescriptions]),
      [],
      ['Statut des prescriptions', 'Nombre'],
      ...prescriptionStatusData.map(d => [d.name, d.value])
    ];
    const csv = lignes.map(ligne => ligne.map(celluleCsv).join(';')).join('\r\n');
    // BOM : Excel reconnaît ainsi l'UTF-8.
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = `statistiques_${format(debutPeriode, 'yyyy-MM-dd')}_${format(finPeriode, 'yyyy-MM-dd')}.csv`;
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    URL.revokeObjectURL(url);
    toast.success('Statistiques exportées');
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-center justify-center gap-4 h-96 text-muted-foreground">
        <p>Impossible de charger les statistiques.</p>
        <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>Réessayer</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <Label className="text-sm mb-2 block">Date de début</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-40">
                    <CalendarIcon className="w-4 h-4 mr-2" />
                    {format(dateRange.start, 'dd/MM/yyyy')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={dateRange.start}
                    defaultMonth={dateRange.start}
                    disabled={{ after: dateRange.end }}
                    onSelect={(date) => date && setDateRange({ ...dateRange, start: date })}
                    locale={dateLocale}
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div>
              <Label className="text-sm mb-2 block">Date de fin</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-40">
                    <CalendarIcon className="w-4 h-4 mr-2" />
                    {format(dateRange.end, 'dd/MM/yyyy')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={dateRange.end}
                    defaultMonth={dateRange.end}
                    disabled={{ before: dateRange.start }}
                    onSelect={(date) => date && setDateRange({ ...dateRange, end: date })}
                    locale={dateLocale}
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div>
              <Label className="text-sm mb-2 block">Praticien</Label>
              <Select value={selectedPraticien} onValueChange={setSelectedPraticien}>
                <SelectTrigger className="w-48" aria-label="Praticien">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les praticiens</SelectItem>
                  {praticiens.map(user => (
                    <SelectItem key={user.email} value={user.email}>
                      {user.full_name || user.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => setDateRange({
                  start: startOfMonth(subMonths(new Date(), 1)),
                  end: endOfMonth(subMonths(new Date(), 1))
                })}
              >
                Mois dernier
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => setDateRange(derniersMois(3))}
              >
                3 mois
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => setDateRange(derniersMois(12))}
              >
                12 mois
              </Button>
            </div>
            <div className="flex gap-2 sm:ml-auto">
              <Button variant="outline" size="icon" aria-label="Actualiser" onClick={() => refetch()} disabled={isFetching}>
                <RefreshCw className={isFetching ? 'animate-spin' : ''} />
              </Button>
              {hasPermission(PERMISSIONS.EXPORT_DATA) && (
                <Button variant="outline" onClick={handleExport}><Download /> Exporter</Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Summary Cards */}
      <StatStrip
        items={[
          { label: 'Consultations', value: totalConsultations },
          { label: 'Prescriptions', value: totalPrescriptions },
          { label: 'Patients uniques', value: uniquePatients },
          { label: 'Prescriptions par consultation', value: String(avgPrescriptionsPerConsult).replace('.', ',') },
        ]}
      />

      {/* Charts */}
      <Tabs defaultValue="consultations">
        <TabsList>
          <TabsTrigger value="consultations" className="gap-2">
            <Stethoscope className="w-4 h-4" />
            Consultations
          </TabsTrigger>
          <TabsTrigger value="diagnostics" className="gap-2">
            <BarChart3 className="w-4 h-4" />
            Diagnostics
          </TabsTrigger>
          <TabsTrigger value="prescriptions" className="gap-2">
            <Pill className="w-4 h-4" />
            Prescriptions
          </TabsTrigger>
          <TabsTrigger value="clinique" className="gap-2">
            <BarChart3 className="w-4 h-4" />
            Clinique
          </TabsTrigger>
          <TabsTrigger value="analyses" className="gap-2">
            <TrendingUp className="w-4 h-4" />
            Analyses
          </TabsTrigger>
        </TabsList>

        {/* Consultations Tab */}
        <TabsContent value="consultations" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Trend Chart */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  Évolution des consultations
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={trendChartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis fontSize={12} allowDecimals={false} />
                    <Tooltip />
                    <Line 
                      type="monotone" 
                      dataKey="consultations" 
                      stroke="var(--graphe-violet)" 
                      strokeWidth={2}
                      dot={{ fill: 'var(--graphe-violet)' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Status Pie Chart */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <PieChartIcon className="w-5 h-5" />
                  Répartition par statut
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={statusChartData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                      outerRadius={100}
                      fill="var(--graphe-violet)"
                      dataKey="value"
                    >
                      {statusChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* By Praticien */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <BarChart3 className="w-5 h-5" />
                  Consultations par praticien
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={praticienChartData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" fontSize={12} />
                    <YAxis type="category" dataKey="name" fontSize={12} width={120} />
                    <Tooltip />
                    <Bar dataKey="consultations" fill="var(--graphe-violet)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Diagnostics Tab */}
        <TabsContent value="diagnostics" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <BarChart3 className="w-5 h-5" />
                Top 10 des diagnostics
              </CardTitle>
            </CardHeader>
            <CardContent>
              {topDiagnostics.length > 0 ? (
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={topDiagnostics} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" fontSize={12} />
                    <YAxis type="category" dataKey="name" fontSize={11} width={200} />
                    <Tooltip />
                    <Bar dataKey="value" fill="var(--graphe-vert)" radius={[0, 4, 4, 0]}>
                      {topDiagnostics.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-64 text-muted-foreground">
                  Aucun diagnostic enregistré pour cette période
                </div>
              )}
            </CardContent>
          </Card>

          {/* Diagnostic List */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Liste détaillée des diagnostics</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {topDiagnostics.map((diag, index) => (
                  <div key={index} className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-lg">
                    <div className="flex items-center gap-3">
                      <Badge variant="outline" className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full">
                        {index + 1}
                      </Badge>
                      <span className="font-medium">{diag.name}</span>
                    </div>
                    <Badge>{diag.value} cas</Badge>
                  </div>
                ))}
                {topDiagnostics.length === 0 && (
                  <p className="text-center text-muted-foreground py-8">
                    Aucun diagnostic enregistré
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Prescriptions Tab */}
        <TabsContent value="prescriptions" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Medications */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Pill className="w-5 h-5" />
                  Médicaments les plus prescrits
                </CardTitle>
              </CardHeader>
              <CardContent>
                {topMedications.length > 0 ? (
                  <ResponsiveContainer width="100%" height={400}>
                    <BarChart data={topMedications}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" fontSize={10} angle={-45} textAnchor="end" height={100} />
                      <YAxis fontSize={12} />
                      <Tooltip />
                      <Bar dataKey="prescriptions" fill="var(--graphe-prune)" radius={[4, 4, 0, 0]}>
                        {topMedications.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-64 text-muted-foreground">
                    Aucune prescription pour cette période
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Prescription Status */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <PieChartIcon className="w-5 h-5" />
                  Statut des prescriptions
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={prescriptionStatusData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                      outerRadius={100}
                      fill="var(--graphe-violet)"
                      dataKey="value"
                    >
                      {prescriptionStatusData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Medication List */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Top 10 médicaments</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {topMedications.map((med, index) => (
                    <div key={index} className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-lg">
                      <div className="flex items-center gap-3">
                        <Badge 
                          variant="outline" 
                          className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full"
                          style={{ backgroundColor: COLORS[index % COLORS.length] + '20', color: COLORS[index % COLORS.length] }}
                        >
                          {index + 1}
                        </Badge>
                        <span className="font-medium text-sm">{med.name}</span>
                      </div>
                      <Badge variant="secondary">{med.prescriptions}</Badge>
                    </div>
                  ))}
                  {topMedications.length === 0 && (
                    <p className="text-center text-muted-foreground py-8">
                      Aucune prescription enregistrée
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Clinical Statistics Tab */}
        <TabsContent value="clinique" className="space-y-6">
          <ClinicalStatistics
            consultations={filteredConsultations}
            prescriptions={filteredPrescriptions}
            patients={data?.patients || []}
          />
        </TabsContent>

        {/* Analyses médicales Tab */}
        <TabsContent value="analyses" className="space-y-6">
          <AnalysesMedicales
            patients={data?.patients || []}
            vaccinations={data?.vaccinations || []}
            allergies={data?.allergies || []}
            medicalHistories={data?.medicalHistories || []}
            dmgs={data?.dmgs || []}
            prescriptions={data?.prescriptions || []}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}