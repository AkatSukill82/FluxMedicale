import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
  Pill,
  Plus,
  Search,
  Clock,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Calendar,
  User,
  RefreshCw,
  Loader2,
  Bell,
  FileText,
  TrendingUp
} from 'lucide-react';
import { Send, ShieldCheck } from 'lucide-react';
import StatTile from '@/components/layout/StatTile';
import { format, isAfter, isBefore, addDays } from 'date-fns';
import { fr } from 'date-fns/locale';
import PrescriptionsList from '@/components/prescriptions/PrescriptionsList';
import PrescriptionRemindersDashboard from '@/components/prescriptions/PrescriptionRemindersDashboard';
import CreatePrescriptionModal from '@/components/prescriptions/CreatePrescriptionModal';
import EPrescriptionsPanel from '@/components/eprescription/EPrescriptionsPanel';
import PrescriptionRenewalsPanel from '@/components/prescriptions/PrescriptionRenewalsPanel';
import ChapterIVPage from '@/components/chapterIV/ChapterIVPage';

export default function PrescriptionsPage() {
  const [activeTab, setActiveTab] = useState('actives');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Charger toutes les prescriptions
  const { data: prescriptions = [], isLoading, refetch } = useQuery({
    queryKey: ['allPrescriptions'],
    queryFn: () => base44.entities.Prescription.list('-date_prescription', 200)
  });

  // Charger les patients pour affichage
  const { data: patients = [] } = useQuery({
    queryKey: ['patients'],
    queryFn: () => base44.entities.Patient.list()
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
    actives: prescriptions.filter(p => p.tracking_status === 'ACTIVE' || !p.tracking_status).length,
    aRenouveler: prescriptions.filter(p => {
      if (p.tracking_status !== 'ACTIVE' && p.tracking_status) return false;
      // Vérifier si un médicament arrive à expiration dans 7 jours
      return p.medicaments?.some(m => {
        if (!m.duree_traitement) return false;
        const startDate = new Date(p.date_prescription);
        const days = parseInt(m.duree_traitement) || 30;
        const endDate = addDays(startDate, days);
        return isBefore(endDate, addDays(new Date(), 7)) && isAfter(endDate, new Date());
      });
    }).length,
    rappelsActifs: reminders.length
  };

  // Filtrage
  const filteredPrescriptions = prescriptions.filter(p => {
    const patient = patientsMap[p.patient_id];
    const patientName = patient ? 
      `${patient.name?.[0]?.given?.[0] || ''} ${patient.name?.[0]?.family || ''}`.toLowerCase() : '';
    
    const matchSearch = !searchTerm || 
      patientName.includes(searchTerm.toLowerCase()) ||
      p.medicaments?.some(m => m.nom_produit?.toLowerCase().includes(searchTerm.toLowerCase()));
    
    let matchStatus = true;
    if (filterStatus === 'active') {
      matchStatus = p.tracking_status === 'ACTIVE' || !p.tracking_status;
    } else if (filterStatus === 'completed') {
      matchStatus = p.tracking_status === 'COMPLETED';
    } else if (filterStatus === 'discontinued') {
      matchStatus = p.tracking_status === 'DISCONTINUED';
    }

    return matchSearch && matchStatus;
  });

  // Séparer actives et archivées
  const activePrescriptions = filteredPrescriptions.filter(p => 
    p.tracking_status === 'ACTIVE' || !p.tracking_status
  );
  const archivedPrescriptions = filteredPrescriptions.filter(p => 
    p.tracking_status === 'COMPLETED' || p.tracking_status === 'DISCONTINUED'
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="max-w-[120rem] mx-auto p-4 md:p-6 lg:p-8 space-y-6">
      {/* En-tête */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Prescriptions</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Créez, suivez et renouvelez les prescriptions de vos patients
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw className="w-4 h-4 mr-2" />
            Actualiser
          </Button>
          <Button onClick={() => setShowCreateModal(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Nouvelle prescription
          </Button>
        </div>
      </div>

      {/* Statistiques */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatTile label="Total" value={stats.total} icon={FileText} />
        <StatTile label="Actives" value={stats.actives} icon={CheckCircle} tone="success" />
        <StatTile label="À renouveler" value={stats.aRenouveler} icon={AlertTriangle} tone="warning" />
        <StatTile label="Rappels actifs" value={stats.rappelsActifs} icon={Bell} tone="primary" />
      </div>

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
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Statut" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            <SelectItem value="active">Actives</SelectItem>
            <SelectItem value="completed">Terminées</SelectItem>
            <SelectItem value="discontinued">Arrêtées</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex w-full lg:w-fit justify-start overflow-x-auto h-auto">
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
              <span className="px-1.5 rounded-full bg-warning-soft text-warning text-[11px] font-semibold">{stats.rappelsActifs}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="eprescriptions" className="gap-2">
            <Send className="w-4 h-4" />
            e-Prescriptions
          </TabsTrigger>
          <TabsTrigger value="renouvellements" className="gap-2">
            <RefreshCw className="w-4 h-4" />
            Renouvellements
          </TabsTrigger>
          <TabsTrigger value="chapitre4" className="gap-2">
            <ShieldCheck className="w-4 h-4" />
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

      {/* Modal création */}
      <CreatePrescriptionModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={() => {
          refetch();
          setShowCreateModal(false);
        }}
      />
    </div>
  );
}