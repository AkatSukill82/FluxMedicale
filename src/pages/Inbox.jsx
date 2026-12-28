import { base44 } from '@/api/base44Client';
import React, { useState, useEffect } from 'react';
import Page from '@/components/Page';
import PageHeader from '@/components/PageHeader';
import { toast } from 'sonner';

import { lazyPage } from '@/lib/lazyPage';
import { doneWithUndo } from '@/lib/undo';
import Mailbox from '../components/inbox/Mailbox';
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

export default function InboxPage() {
  const [messages, setMessages] = useState([]);
  const [patients, setPatients] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { hasPermission } = usePermissions(currentUser);
  const canEdit = hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  // La boîte eHealth contient des courriers médicaux : le secrétariat et les infirmières n'ont que la messagerie du cabinet.
  const canSeeMedical = canEdit;
  const [tab, setTab] = useState(null);
  // Dérivé de la liste : le visualiseur suit ainsi l'assignation et les changements de statut.
  const selectedMessage = messages.find(m => m.id === selectedId) || null;
  const [showAssignment, setShowAssignment] = useState(false);
  const [received, setReceived] = useState(null); // message dont les pièces vont dans un dossier
  const [reviewed, setReviewed] = useState(null); // fichier de laboratoire à relire avant de le ranger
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
      setSelectedId(null);
      const avant = message.status || 'READ';
      doneWithUndo('Message archivé', async () => {
        await base44.entities.EHealthBoxMessage.update(message.id, { status: avant });
        remplacerMessage(message.id, { status: avant });
      });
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

  const unreadCount = messages.filter((message) => message.status === 'UNREAD' && !estMessageSortant(message)).length;

  return (
    <Page className="space-y-4 max-md:overflow-x-clip">
      <PageHeader title="Messagerie" />
      <Tabs value={tab || (canSeeMedical ? 'main' : 'chat')} onValueChange={setTab}>
        <TabsList>
          {canSeeMedical && <TabsTrigger value="main">Boîte de réception{unreadCount > 0 && <span className="tabular ml-1.5">{unreadCount}</span>}</TabsTrigger>}
          {canFile && <TabsTrigger value="labo">Résultats labo{labCount > 0 && <span className="tabular ml-1.5">{labCount}</span>}</TabsTrigger>}
          {showsPatientChats && <TabsTrigger value="patients">Patients{unreadChats > 0 && <span className="tabular ml-1.5">{unreadChats}</span>}</TabsTrigger>}
          <TabsTrigger value="chat">Chat interne</TabsTrigger>
          <TabsTrigger value="messages">Messages internes</TabsTrigger>
        </TabsList>

        {showsPatientChats && <TabsContent value="patients"><ChatInbox patients={patients} /></TabsContent>}
        <TabsContent value="main" className="space-y-4">
          {/* Sur téléphone, un message ouvert prend toute la place : la liste vient de le dire. */}
          <div className={selectedMessage ? 'max-md:hidden' : undefined}><IntegrationStatusBanner service="ehealthBox" /></div>
          <Mailbox
            messages={messages} isLoading={isLoading} isError={loadError} isRefreshing={isRefreshing} onRefresh={handleRefresh}
            selected={selectedMessage} onOpen={handleMessageOpen} onBack={() => setSelectedId(null)}
          >
            {selectedMessage && (
              <MessageViewer
                key={selectedMessage.id}
                message={selectedMessage}
                patients={patients}
                onAssignToPatient={canEdit ? () => setShowAssignment(true) : undefined}
                onArchive={canEdit ? () => handleArchive(selectedMessage) : undefined}
                onReceive={canEdit && !estMessageSortant(selectedMessage) && selectedMessage.attachments?.some(isReadable) ? () => setReceived(selectedMessage) : undefined}
              />
            )}
          </Mailbox>

      {/* Dialog d'assignation */}
      {showAssignment && selectedMessage && (
        <PatientAssignment
          message={selectedMessage}
          patients={patients}
          onAssign={(patientId) => handleAssignToPatient(selectedMessage, patientId)}
          onCancel={() => setShowAssignment(false)}
        />
      )}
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