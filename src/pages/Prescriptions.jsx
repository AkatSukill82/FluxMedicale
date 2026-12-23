import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Plus,
  Search,
  Clock,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Bell
} from 'lucide-react';
import { getDaysUntilTreatmentEnd, normalizeText } from '@/components/prescriptions/drugSafety';
import { getPatientFullName } from '@/components/prescriptions/prescriptionService';
import { useCanPrescribe } from '@/components/prescriptions/useCanPrescribe';
import PrescriptionsList from '@/components/prescriptions/PrescriptionsList';
import PrescriptionRemindersDashboard from '@/components/prescriptions/PrescriptionRemindersDashboard';
import CreatePrescriptionModal from '@/components/prescriptions/CreatePrescriptionModal';
import EPrescriptionsPanel from '@/components/eprescription/EPrescriptionsPanel';
import PrescriptionRenewalsPanel from '@/components/prescriptions/PrescriptionRenewalsPanel';
import ChapterIVPage from '@/components/chapterIV/ChapterIVPage';
import StatStrip from '../components/StatStrip';

// « En attente » et « En pause » restent à suivre : seules les ordonnances
// terminées ou arrêtées sont archivées.
const isArchivedPrescription = (p) => p.tracking_status === 'COMPLETED' || p.tracking_status === 'DISCONTINUED';

export default function PrescriptionsPage() {
  const canPrescribe = useCanPrescribe();
  const [activeTab, setActiveTab] = useState('actives');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Charger toutes les prescriptions
  const { data: prescriptions = [], isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['allPrescriptions'],
    queryFn: () => base44.entities.Prescription.list('-date_prescription', 200)
  });

  // Charger les patients pour affichage
  const { data: patients = [] } = useQuery({
    // Clé propre : ['patients'] contient ailleurs une liste limitée
    queryKey: ['patients', 'prescriptions'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  // Charger les rappels
  const { data: reminders = [] } = useQuery({
    queryKey: ['prescriptionReminders'],
    queryFn: () => base44.entities.PrescriptionReminder.filter({ status: 'active' })
  });

  // Map patients par ID
  const patientsMap = patients.reduce((acc, p) => {
    acc[p.id] = p;
    return acc;
  }, {});

  // Calcul des statistiques
  const stats = {
    total: prescriptions.length,
    actives: prescriptions.filter(p => !isArchivedPrescription(p)).length,
    aRenouveler: prescriptions.filter(p => {
      if (isArchivedPrescription(p)) return false;
      const daysLeft = getDaysUntilTreatmentEnd(p);
      return daysLeft !== null && daysLeft >= 0 && daysLeft <= 7;
    }).length,
    rappelsActifs: reminders.length
  };

  // Filtrage
  const filteredPrescriptions = prescriptions.filter(p => {
    const patient = patientsMap[p.patient_id];
    const search = normalizeText(searchTerm);

    const matchSearch = !search ||
      (patient && normalizeText(getPatientFullName(patient)).includes(search)) ||
      p.medicaments?.some(m => normalizeText(m.nom_produit).includes(search));
    
    let matchStatus = true;
    if (filterStatus === 'active') {
      matchStatus = p.tracking_status === 'ACTIVE' || !p.tracking_status;
    } else if (filterStatus === 'pending') {
      matchStatus = p.tracking_status === 'PENDING' || p.tracking_status === 'ON_HOLD';
    } else if (filterStatus === 'completed') {
      matchStatus = p.tracking_status === 'COMPLETED';
    } else if (filterStatus === 'discontinued') {
      matchStatus = p.tracking_status === 'DISCONTINUED';
    }

    return matchSearch && matchStatus;
  });

  // Séparer actives et archivées
  const activePrescriptions = filteredPrescriptions.filter(p => !isArchivedPrescription(p));
  const archivedPrescriptions = filteredPrescriptions.filter(isArchivedPrescription);

  // Un filtre de statut peut vider l'onglet affiché : passer à celui qui contient les résultats
  const handleStatusFilter = (status) => {
    setFilterStatus(status);
    if (status === 'completed' || status === 'discontinued') setActiveTab('archivees');
    else if (status !== 'all') setActiveTab('actives');
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-8">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Prescriptions
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Créez, suivez et renouvelez les prescriptions de vos patients
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`w-4 h-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
            Actualiser
          </Button>
          {canPrescribe && (
            <Button onClick={() => setShowCreateModal(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Nouvelle prescription
            </Button>
          )}
        </div>
      </div>

      {isError && (
        <div role="alert" className="flex items-center gap-2 p-4 rounded-lg border border-red-300 bg-red-50 text-red-800">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          Les prescriptions n'ont pas pu être chargées. Les listes ci-dessous sont incomplètes : cliquez sur « Actualiser ».
        </div>
      )}

      <StatStrip
        items={[
          { label: 'Actives', value: stats.actives },
          { label: 'À renouveler', value: stats.aRenouveler, tone: stats.aRenouveler > 0 ? 'warning' : undefined },
          { label: 'Rappels actifs', value: stats.rappelsActifs },
          { label: 'Total', value: stats.total },
        ]}
      />

      {/* Filtres */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[250px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Rechercher patient ou médicament..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterStatus} onValueChange={handleStatusFilter}>
          <SelectTrigger className="w-[180px]" aria-label="Filtrer par statut">
            <SelectValue placeholder="Statut" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            <SelectItem value="active">Actives</SelectItem>
            <SelectItem value="pending">En attente / en pause</SelectItem>
            <SelectItem value="completed">Terminées</SelectItem>
            <SelectItem value="discontinued">Arrêtées</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="actives" className="gap-2">
            <CheckCircle className="w-4 h-4" />
            Actives
            <Badge variant="secondary">{activePrescriptions.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="archivees" className="gap-2">
            <Clock className="w-4 h-4" />
            Archivées
            <Badge variant="secondary">{archivedPrescriptions.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="rappels" className="gap-2">
            <Bell className="w-4 h-4" />
            Rappels
            {stats.rappelsActifs > 0 && (
              <Badge className="bg-orange-500">{stats.rappelsActifs}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="eprescriptions" className="gap-2">
            e-Prescriptions
          </TabsTrigger>
          <TabsTrigger value="renouvellements" className="gap-2">
            Renouvellements
          </TabsTrigger>
          <TabsTrigger value="chapitre4" className="gap-2">
            Chapitre IV
          </TabsTrigger>
        </TabsList>

        <TabsContent value="actives" className="mt-6">
          <PrescriptionsList 
            prescriptions={activePrescriptions} 
            patientsMap={patientsMap}
            onRefresh={refetch}
          />
        </TabsContent>

        <TabsContent value="archivees" className="mt-6">
          <PrescriptionsList 
            prescriptions={archivedPrescriptions} 
            patientsMap={patientsMap}
            onRefresh={refetch}
            isArchived
          />
        </TabsContent>

        <TabsContent value="rappels" className="mt-6">
          <PrescriptionRemindersDashboard />
        </TabsContent>

        <TabsContent value="eprescriptions" className="mt-6">
          <EPrescriptionsPanel />
        </TabsContent>

        <TabsContent value="renouvellements" className="mt-6">
          <PrescriptionRenewalsPanel />
        </TabsContent>

        <TabsContent value="chapitre4" className="mt-6">
          <ChapterIVPage />
        </TabsContent>
      </Tabs>

      {/* Modal création : démontée à la fermeture, pour ne jamais conserver
          le patient ou les médicaments de la prescription précédente */}
      {showCreateModal && (
        <CreatePrescriptionModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
        />
      )}
    </div>
  );
}