import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Calendar,
  Plus,
  Clock,
  CheckCircle,
  XCircle,
  RefreshCw,
  Loader2,
  Zap
} from 'lucide-react';
import { startOfDay } from 'date-fns';
import RemindersList from './RemindersList';

import CreateReminderModal from './CreateReminderModal';
import AutoReminderScanner from './AutoReminderScanner';

export default function PatientRemindersSystem() {
  const queryClient = useQueryClient();
  const { features } = useCabinetFeatures();
  const [chosenTab, setActiveTab] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  // Charger les rappels
  const { data: reminders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['patientReminders'],
    queryFn: () => base44.entities.PatientReminder.list('-date_rappel')
  });

  // Stats
  const stats = {
    planifies: reminders.filter(r => r.statut === 'planifie').length,
    envoyes: reminders.filter(r => r.statut === 'envoye').length,
    echecs: reminders.filter(r => r.statut === 'echec').length,
    aujourdhui: reminders.filter(r => {
      if (r.statut !== 'planifie') return false;
      const today = startOfDay(new Date());
      const reminderDate = startOfDay(new Date(r.date_rappel));
      return reminderDate.getTime() === today.getTime();
    }).length
  };

  // Filtrer les rappels
  const pendingReminders = reminders.filter(r => r.statut === 'planifie');
  const sentReminders = reminders.filter(r => r.statut === 'envoye');
  const failedReminders = reminders.filter(r => r.statut === 'echec');

  // Ce qui n'est pas arrivé passe devant : c'est ce qui demande un geste.
  const activeTab = chosenTab || (failedReminders.length > 0 ? 'failed' : 'pending');

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (isError) {
    return (
      <Card>
        <CardContent role="alert" className="py-8 text-center space-y-3">
          <p>Impossible de charger les rappels.</p>
          <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Rappels patients
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Préparez vos rappels puis envoyez-les par e-mail, un par un.{' '}
            {features.appointment_reminder_enabled
              ? 'Seul le rappel d\'un rendez-vous part tout seul, la veille, si le patient a donné son accord.'
              : 'Rien ne part tout seul.'}{' '}
            Aucun service SMS n'est configuré. Le texte de l'e-mail est fixe et ne dit rien de la santé du patient.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setShowScanner(true)}>
            <Zap className="w-4 h-4 mr-2" />
            Scanner auto
          </Button>
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw className="w-4 h-4 mr-2" />
            Actualiser
          </Button>
          <Button onClick={() => setShowCreateModal(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Nouveau rappel
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-orange-50 border-orange-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-orange-600 font-medium">Aujourd'hui</p>
                <p className="text-2xl font-bold text-orange-900">{stats.aujourdhui}</p>
              </div>
              <Clock className="w-8 h-8 text-orange-400" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-blue-50 border-blue-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-blue-600 font-medium">Planifiés</p>
                <p className="text-2xl font-bold text-blue-900">{stats.planifies}</p>
              </div>
              <Calendar className="w-8 h-8 text-blue-400" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-green-50 border-green-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-green-600 font-medium">Envoyés</p>
                <p className="text-2xl font-bold text-green-900">{stats.envoyes}</p>
              </div>
              <CheckCircle className="w-8 h-8 text-green-400" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-red-50 border-red-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-red-600 font-medium">Échecs</p>
                <p className="text-2xl font-bold text-red-900">{stats.echecs}</p>
              </div>
              <XCircle className="w-8 h-8 text-red-400" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="pending" className="gap-2">
            <Clock className="w-4 h-4" />
            En attente
            <Badge variant="secondary">{pendingReminders.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="sent" className="gap-2">
            <CheckCircle className="w-4 h-4" />
            Envoyés
          </TabsTrigger>
          <TabsTrigger value="failed" className="gap-2">
            <XCircle className="w-4 h-4" />
            Échecs
            {stats.echecs > 0 && <Badge className="bg-red-500">{stats.echecs}</Badge>}
          </TabsTrigger>

        </TabsList>

        <TabsContent value="pending">
          <RemindersList reminders={pendingReminders} onRefresh={refetch} showActions />
        </TabsContent>

        <TabsContent value="sent">
          <RemindersList reminders={sentReminders} onRefresh={refetch} />
        </TabsContent>

        <TabsContent value="failed">
          <RemindersList reminders={failedReminders} onRefresh={refetch} showRetry />
        </TabsContent>


      </Tabs>

      {/* Modals */}
      <CreateReminderModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={() => {
          refetch();
          setShowCreateModal(false);
        }}
      />

      <AutoReminderScanner
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onSuccess={() => {
          refetch();
          setShowScanner(false);
        }}
      />
    </div>
  );
}