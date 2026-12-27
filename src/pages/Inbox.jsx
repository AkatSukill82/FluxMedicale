import { base44 } from '@/api/base44Client';
import React, { useState, useEffect } from 'react';
import Page from '@/components/Page';
import PageHeader from '@/components/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  Mail, 
  MailOpen, 
  Paperclip, 
  Search,
  RefreshCw,
  Send,
  FileText,
  Image
} from 'lucide-react';
import { format, isValid } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';

import { lazyPage } from '@/lib/lazyPage';
import MessageViewer from '../components/inbox/MessageViewer';
import { isReadable, loadAttachments } from '../components/inbox/attachments';
import ChatInbox from '../components/patientChat/ChatInbox';
import { usePatientChats } from '../components/patientChat/usePatientChat';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import LabInbox from '../components/inbox/LabInbox';
import { useLabFiling, useUnreadLabs } from '../components/inbox/useLabFiling';
import PatientAssignment from '../components/inbox/PatientAssignment';
import { recordAudit } from '@/lib/auditLog';
import { handleError } from '@/components/utils/ErrorHandler';
import { PERMISSIONS, usePermissions } from '@/components/auth/RBACGuard';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { estMessageSortant } from '@/components/ehealth/ehealthBoxUtils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ChatInternePanel from '@/components/chat/ChatInternePanel';
import InternalMessaging from '@/components/messaging/InternalMessaging';

const ReceiveDialog = lazyPage(() => import('../components/dossier/ReceiveDialog'));

const PRIORITES = { URGENT: 'Urgent', HIGH: 'Important', NORMAL: 'Normal', LOW: 'Faible' };

const formatReception = (valeur) => {
  const date = new Date(valeur || NaN);
  return isValid(date) ? format(date, 'dd/MM HH:mm', { locale: dateLocale }) : 'Date inconnue';
};

export default function InboxPage() {
  const [messages, setMessages] = useState([]);
  const [patients, setPatients] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { hasPermission } = usePermissions(currentUser);
  const canEdit = hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  // La boîte eHealth contient des courriers médicaux : le secrétariat n'a que la messagerie du cabinet.
  const canSeeMedical = hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA);
  const [tab, setTab] = useState(null);
  // Dérivé de la liste : le visualiseur suit ainsi l'assignation et les changements de statut.
  const selectedMessage = messages.find(m => m.id === selectedId) || null;
  const [showAssignment, setShowAssignment] = useState(false);
  const [received, setReceived] = useState(null); // message dont les pièces vont dans un dossier
  const [reviewed, setReviewed] = useState(null); // fichier de laboratoire à relire avant de le ranger
  const [filters, setFilters] = useState({
    status: 'all',
    type: 'all',
    priority: 'all',
    search: ''
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [messagesData, patientsData, userData] = await Promise.all([
        base44.entities.EHealthBoxMessage.list('-received_date'),
        base44.entities.Patient.list(),
        base44.auth.me()
      ]);
      
      setMessages(messagesData);
      setPatients(patientsData);
      setCurrentUser(userData);
      setLoadError(false);
      return true;
    } catch (error) {
      handleError(error, "Les messages n'ont pas pu être chargés");
      setLoadError(true);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    if (await loadData()) {
      filing.retry();
      toast.success('Liste des messages actualisée');
    }
    setIsRefreshing(false);
  };

  const remplacerMessage = (id, changements) =>
    setMessages(prev => prev.map(m => (m.id === id ? { ...m, ...changements } : m)));

  const handleMessageOpen = async (message) => {
    setSelectedId(message.id);
    
    if (message.status === 'UNREAD' && currentUser) {
      // Marquer comme lu
      const changements = {
        status: 'READ',
        opened_by: currentUser.email,
        opened_at: new Date().toISOString()
      };
      try {
        await base44.entities.EHealthBoxMessage.update(message.id, changements);
      } catch (error) {
        handleError(error, "Le message n'a pas été marqué comme lu");
        return;
      }
      remplacerMessage(message.id, changements);

      // Audit
      await recordAudit({
        user_email: currentUser.email,
        action: 'OPEN_EHEALTH_MESSAGE',
        target_entity: 'EHealthBoxMessage',
        target_id: message.id,
        details: 'Ouverture d\'un message eHealthBox',
        timestamp: new Date().toISOString()
      });
    }
  };

  const handleArchive = async (message) => {
    try {
      await base44.entities.EHealthBoxMessage.update(message.id, { status: 'ARCHIVED' });
      remplacerMessage(message.id, { status: 'ARCHIVED' });
      toast.success('Message archivé');
    } catch (error) {
      handleError(error, "Le message n'a pas été archivé");
    }
  };

  const handleAssignToPatient = async (message, patientId) => {
    try {
      const changements = {
        assigned_to_patient_id: patientId,
        status: 'ASSIGNED',
        assigned_by: currentUser.email,
        assigned_at: new Date().toISOString()
      };
      await base44.entities.EHealthBoxMessage.update(message.id, changements);
      remplacerMessage(message.id, changements);

      // Audit
      await recordAudit({
        user_email: currentUser.email,
        action: 'ASSIGN_MESSAGE_TO_PATIENT',
        target_entity: 'EHealthBoxMessage',
        target_id: message.id,
        patient_id: patientId,
        access_action: 'UPDATE',
        resource_type: 'Message eHealthBox',
        details: 'Message assigné à un patient',
        timestamp: new Date().toISOString()
      });

      setShowAssignment(false);
      toast.success('Message assigné au patient');
    } catch (error) {
      handleError(error, "Le message n'a pas été assigné au patient");
    }
  };

  const canFile = canSeeMedical && canEdit;
  const filing = useLabFiling({
    messages,
    user: currentUser,
    isActive: canFile,
    onFiled: async (message, patientIds) => {
      // Un message qui porte plusieurs patients n'est assigné à aucun en particulier
      const changements = {
        ...(patientIds.length === 1 && { assigned_to_patient_id: patientIds[0] }),
        status: 'ASSIGNED', assigned_by: currentUser.email, assigned_at: new Date().toISOString()
      };
      try {
        await base44.entities.EHealthBoxMessage.update(message.id, changements);
        remplacerMessage(message.id, changements);
      } catch (error) {
        handleError(error, "Les résultats sont dans les dossiers, mais le message n'a pas été marqué comme assigné");
        return;
      }
      await recordAudit({
        user_email: currentUser.email,
        action: 'ASSIGN_MESSAGE_TO_PATIENT',
        target_entity: 'EHealthBoxMessage',
        target_id: message.id,
        ...(patientIds.length === 1 && { patient_id: patientIds[0] }),
        access_action: 'UPDATE',
        resource_type: 'Message eHealthBox',
        details: 'Résultat de laboratoire rangé dans le dossier',
        timestamp: new Date().toISOString()
      });
    },
  });
  const { data: unreadLabs = [] } = useUnreadLabs(currentUser, canFile);
  const labCount = filing.rows.length + unreadLabs.length;
  const { features } = useCabinetFeatures();
  const { data: patientChats = [] } = usePatientChats(canSeeMedical && !!currentUser);
  const showsPatientChats = canSeeMedical && (features.patient_messages_enabled || patientChats.length > 0);
  const unreadChats = patientChats.filter((chat) => chat.unread).length;

  const getMessageIcon = (message) => {
    if (estMessageSortant(message)) {
      return <Send className="w-5 h-5 text-muted-foreground" />;
    }
    if (message.status === 'UNREAD') {
      return <Mail className="w-5 h-5 text-blue-600" />;
    }
    return <MailOpen className="w-5 h-5 text-muted-foreground" />;
  };

  const getTypeIcon = (type) => {
    switch (type) {
      case 'LAB_RESULT': return <FileText className="w-4 h-4 text-green-600" />;
      case 'RADIOLOGY': return <Image className="w-4 h-4 text-purple-600" />;
      case 'DISCHARGE_REPORT': return <FileText className="w-4 h-4 text-blue-600" />;
      default: return <FileText className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const getPriorityColor = (priority) => {
    switch (priority) {
      case 'URGENT': return 'bg-red-100 text-red-800';
      case 'HIGH': return 'bg-orange-100 text-orange-800';
      case 'NORMAL': return 'bg-muted text-foreground';
      case 'LOW': return 'bg-gray-100 text-gray-800';
      default: return 'bg-muted text-foreground';
    }
  };

  const filteredMessages = messages.filter(message => {
    const sortant = estMessageSortant(message);
    const statut = message.status || 'UNREAD';
    // Par défaut : courrier reçu et non archivé. Les archives et les envois ont leur propre filtre.
    const matchesStatus = filters.status === 'outgoing'
      ? sortant
      : !sortant && (filters.status === 'all' ? statut !== 'ARCHIVED' : statut.toLowerCase() === filters.status);
    const matchesType = filters.type === 'all' || message.message_type === filters.type;
    const matchesPriority = filters.priority === 'all' || (message.priority || 'NORMAL') === filters.priority;
    const recherche = filters.search.trim().toLowerCase();
    const matchesSearch = !recherche ||
      [message.subject, message.sender_name, message.sender].some(v => v?.toLowerCase().includes(recherche));
    
    return matchesStatus && matchesType && matchesPriority && matchesSearch;
  });

  const unreadCount = messages.filter(m => m.status === 'UNREAD').length;
  const assignedCount = messages.filter(m => m.status === 'ASSIGNED').length;

  return (
    <Page className="space-y-6">
      <PageHeader title="Messagerie" />
      <Tabs value={tab || (canSeeMedical ? 'main' : 'chat')} onValueChange={setTab}>
        <TabsList>
          {canSeeMedical && <TabsTrigger value="main">Boîte de réception</TabsTrigger>}
          {canFile && <TabsTrigger value="labo">Résultats labo{labCount > 0 && <span className="tabular ml-1.5">{labCount}</span>}</TabsTrigger>}
          {showsPatientChats && <TabsTrigger value="patients">Patients{unreadChats > 0 && <span className="tabular ml-1.5">{unreadChats}</span>}</TabsTrigger>}
          <TabsTrigger value="chat">Chat interne</TabsTrigger>
          <TabsTrigger value="messages">Messages internes</TabsTrigger>
        </TabsList>

        {showsPatientChats && <TabsContent value="patients"><ChatInbox patients={patients} /></TabsContent>}
        <TabsContent value="main">
          <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge className="bg-blue-100 text-blue-800">{unreadCount} non lus</Badge>
          <Badge className="bg-green-100 text-green-800">{assignedCount} assignés</Badge>
        </div>
        <Button
          variant="outline"
          onClick={handleRefresh}
          disabled={isRefreshing || isLoading}
          title="Recharge les messages déjà enregistrés ; aucune connexion eHealthBox n'est active"
        >
          <RefreshCw className={isRefreshing ? 'animate-spin' : ''} /> Actualiser
        </Button>
      </div>

      <IntegrationStatusBanner service="ehealthBox" />

      {/* Filtres */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-4 h-4" />
              <Input
                placeholder="Rechercher..."
                aria-label="Rechercher un message"
                value={filters.search}
                onChange={(e) => setFilters({...filters, search: e.target.value})}
                className="pl-10"
              />
            </div>
            <Select value={filters.status} onValueChange={(value) => setFilters({...filters, status: value})}>
              <SelectTrigger aria-label="Filtrer par statut">
                <SelectValue placeholder="Statut" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous (hors archives)</SelectItem>
                <SelectItem value="unread">Non lus</SelectItem>
                <SelectItem value="read">Lus</SelectItem>
                <SelectItem value="assigned">Assignés</SelectItem>
                <SelectItem value="archived">Archivés</SelectItem>
                <SelectItem value="outgoing">Envois (simulés)</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filters.type} onValueChange={(value) => setFilters({...filters, type: value})}>
              <SelectTrigger aria-label="Filtrer par type">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les types</SelectItem>
                <SelectItem value="LAB_RESULT">Résultats labo</SelectItem>
                <SelectItem value="RADIOLOGY">Imagerie</SelectItem>
                <SelectItem value="DISCHARGE_REPORT">Rapport de sortie</SelectItem>
                <SelectItem value="REFERRAL">Courrier</SelectItem>
                <SelectItem value="OTHER">Autre</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filters.priority} onValueChange={(value) => setFilters({...filters, priority: value})}>
              <SelectTrigger aria-label="Filtrer par priorité">
                <SelectValue placeholder="Priorité" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes priorités</SelectItem>
                <SelectItem value="URGENT">Urgent</SelectItem>
                <SelectItem value="HIGH">Important</SelectItem>
                <SelectItem value="NORMAL">Normal</SelectItem>
                <SelectItem value="LOW">Faible</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Liste des messages */}
      <div className="grid gap-4 md:grid-cols-5 xl:grid-cols-3">
        {/* Liste */}
        <div className="md:col-span-2 xl:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-blue-600" />
                Messages ({filteredMessages.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
                {isLoading && <p className="p-8 text-center text-sm text-muted-foreground">Chargement...</p>}
                {!isLoading && loadError && messages.length === 0 && (
                  <p role="alert" className="p-8 text-center text-sm text-red-600">
                    Les messages n'ont pas pu être chargés.
                  </p>
                )}
                {!isLoading && !loadError && filteredMessages.length === 0 && (
                  <p className="p-8 text-center text-sm text-muted-foreground">
                    {messages.length === 0 ? 'Aucun message' : 'Aucun message ne correspond aux filtres'}
                  </p>
                )}
                {filteredMessages.map((message) => (
                  <button
                    type="button"
                    key={message.id}
                    onClick={() => handleMessageOpen(message)}
                    className={`w-full text-left p-4 cursor-pointer hover:bg-slate-50 transition-colors ${
                      selectedMessage?.id === message.id ? 'bg-blue-50 border-r-2 border-blue-500' : ''
                    } ${message.status === 'UNREAD' ? 'font-semibold' : ''}`}
                  >
                    <div className="flex items-start gap-3">
                      {getMessageIcon(message)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          {getTypeIcon(message.message_type)}
                          <Badge className={getPriorityColor(message.priority)} size="sm">
                            {PRIORITES[message.priority] || PRIORITES.NORMAL}
                          </Badge>
                        </div>
                        <h4 translate="no" className="text-sm font-medium text-foreground truncate mb-1">
                          {message.subject}
                        </h4>
                        <p className="text-xs text-muted-foreground mb-2">
                          De : <span translate="no">{message.sender_name || message.sender}</span>
                        </p>
                        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                          <span>{formatReception(message.received_date)}</span>
                          {message.attachments?.length > 0 && (
                            <div className="flex items-center gap-1">
                              <Paperclip className="w-3 h-3" />
                              <span>{message.attachments.length}</span>
                            </div>
                          )}
                        </div>
                        {message.assigned_to_patient_id && (
                          <Badge className="bg-green-100 text-green-800 mt-2" size="sm">
                            Assigné
                          </Badge>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Visualiseur */}
        <div className="min-w-0 md:col-span-3 xl:col-span-2">
          {selectedMessage ? (
            <MessageViewer
              key={selectedMessage.id}
              message={selectedMessage}
              patients={patients}
              onAssignToPatient={canEdit ? () => setShowAssignment(true) : undefined}
              onArchive={canEdit ? () => handleArchive(selectedMessage) : undefined}
              onReceive={canEdit && !estMessageSortant(selectedMessage) && selectedMessage.attachments?.some(isReadable) ? () => setReceived(selectedMessage) : undefined}
            />
          ) : (
            <Card className="h-full flex items-center justify-center">
              <CardContent className="text-center">
                <Mail className="w-12 h-12 mx-auto text-slate-300 mb-4" />
                <h3 className="text-lg font-medium text-foreground mb-2">
                  Sélectionnez un message
                </h3>
                <p className="text-muted-foreground">
                  Cliquez sur un message pour le visualiser
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Dialog d'assignation */}
      {showAssignment && selectedMessage && (
        <PatientAssignment
          message={selectedMessage}
          patients={patients}
          onAssign={(patientId) => handleAssignToPatient(selectedMessage, patientId)}
          onCancel={() => setShowAssignment(false)}
        />
      )}
</div>
        </TabsContent>

        {canFile && (
          <TabsContent value="labo" className="space-y-4">
            <IntegrationStatusBanner service="ehealthBox" />
            <LabInbox
              filing={filing}
              currentUser={currentUser}
              onReview={(row) => (row.message ? setReceived(row.message) : setReviewed(row))}
              onOpenMessage={(message) => { setTab('main'); handleMessageOpen(message); }}
            />
          </TabsContent>
        )}

        <TabsContent value="chat">
          <ChatInternePanel />
        </TabsContent>

        <TabsContent value="messages">
          <InternalMessaging />
        </TabsContent>
      </Tabs>

      {received && (
        <React.Suspense fallback={null}>
          <ReceiveDialog
            patient={patients.find((p) => p.id === received.assigned_to_patient_id)}
            load={() => loadAttachments(received)}
            origin={{ source: 'ehealthbox', source_message_id: received.message_id }}
            sender={received.message_type === 'LAB_RESULT' ? received.sender_name : ''}
            onAdded={(patientId) => { if (patientId !== received.assigned_to_patient_id) handleAssignToPatient(received, patientId); }}
            onClose={() => setReceived(null)}
          />
        </React.Suspense>
      )}
      {reviewed && (
        <React.Suspense fallback={null}>
          <ReceiveDialog load={async () => reviewed.files} onAdded={() => filing.drop(reviewed.id)} onClose={() => setReviewed(null)} />
        </React.Suspense>
      )}
    </Page>
  );
}