import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Stethoscope, History, FolderOpen, Lock, Receipt, ClipboardList, Shield,
  Network, FlaskConical, Tablets, RefreshCw, User, UserX,
} from 'lucide-react';
import { useI18n } from '../components/i18n/i18nContext';
import { createPageUrl } from '@/utils';
import { useEIDReader } from '../components/eid/useEIDReader';
import { usePermissions, PERMISSIONS } from '../components/auth/RBACGuard';
import { useOfflinePatients, useOfflinePatient } from '../components/offline/useOfflineData';

// Sections du dossier
import ConsultationTab from '../components/patients/tabs/ConsultationTab';
import FicheAdministrativeTab from '../components/patients/tabs/FicheAdministrativeTab';
import HubsTab from '../components/patients/tabs/HubsTab';
import FacturationTab from '../components/patients/tabs/FacturationTab';
import DocumentsTab from '../components/patients/tabs/DocumentsTab';
import MedicalHistory from '../components/patients/MedicalHistory';
import SecureDocuments from '../components/patients/SecureDocuments';
import ProtocolesTab from '../components/patients/tabs/ProtocolesTab';
import ChapitreIVTab from '../components/patients/tabs/ChapitreIVTab';
import LabResultsManager from '@/components/lab/LabResultsManager';
import MedicamentsPanel from '@/components/medications/MedicamentsPanel';
import FollowUpDashboard from '@/components/followup/FollowUpDashboard';

// Fenêtres d'action
import BillingModal from '../components/facturation/BillingModal';
import PrescriptionModal from '../components/prescriptions/PrescriptionModal';
import QuickBilling from '../components/facturation/QuickBilling';
import QuickPrescription from '../components/prescriptions/QuickPrescription';
import QuickVaccination from '../components/vaccinations/QuickVaccination';
import SumehrEditor from '../components/sumehr/SumehrEditor';
import MedicalDocumentGenerator from '../components/documents/MedicalDocumentGenerator';

// Mise en page du dossier
import PatientDirectory from '../components/patients/record/PatientDirectory';
import PatientRecordHeader from '../components/patients/record/PatientRecordHeader';
import PatientRecordNav from '../components/patients/record/PatientRecordNav';
import OfflineBanner from '../components/offline/OfflineBanner';

export default function Patients() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const urlParams = new URLSearchParams(location.search);
  const patientId = urlParams.get('patient');
  const initialSearch = urlParams.get('search') || '';

  const [currentUser, setCurrentUser] = React.useState(null);
  const permissions = usePermissions(currentUser);

  React.useEffect(() => {
    base44.auth.me().then(setCurrentUser).catch(() => {
      try {
        const cachedUser = JSON.parse(localStorage.getItem('fluxmed_cached_user') || 'null');
        if (cachedUser) setCurrentUser(cachedUser);
      } catch {}
    });
  }, []);

  const [activeTab, setActiveTab] = useState(() => window.location.hash.slice(1) || 'consultation');
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [showPrescriptionModal, setShowPrescriptionModal] = useState(false);
  const [showQuickBilling, setShowQuickBilling] = useState(false);
  const [showQuickPrescription, setShowQuickPrescription] = useState(false);
  const [showQuickVaccination, setShowQuickVaccination] = useState(false);
  const [showSumehrEditor, setShowSumehrEditor] = useState(false);
  const [showDocumentGenerator, setShowDocumentGenerator] = useState(false);

  const { readEID } = useEIDReader();
  const { data: patient, isLoading } = useOfflinePatient(patientId);

  const selectSection = (key) => {
    setActiveTab(key);
    window.history.replaceState(null, '', `${location.pathname}${location.search}#${key}`);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!e.altKey) return;
      switch (e.key.toLowerCase()) {
        case 'e': e.preventDefault(); handleReadEID(); break;
        case 'f': e.preventDefault(); setShowQuickBilling(true); break;
        case 'p': e.preventDefault(); setShowQuickPrescription(true); break;
        case 'v': e.preventDefault(); setShowQuickVaccination(true); break;
        default: break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [patientId]);

  const handleReadEID = async () => {
    const result = await readEID();
    if (result && (result.status === 'MATCH' || result.status === 'CREATED')) {
      navigate(createPageUrl(`Patients?patient=${result.patient.id}`));
    }
  };

  // Chargement paginé : 100 patients max pour ne pas bloquer l'interface
  const { data: allPatientsRaw = [], isLoading: isLoadingList } = useOfflinePatients('-created_date', 100);

  const allPatients = React.useMemo(() => {
    return [...allPatientsRaw].sort((a, b) => {
      const nameA = a.name?.find(n => n.use === 'official') || a.name?.[0] || {};
      const nameB = b.name?.find(n => n.use === 'official') || b.name?.[0] || {};
      const familyA = (nameA.family || '').toLowerCase();
      const familyB = (nameB.family || '').toLowerCase();
      if (familyA !== familyB) return familyA.localeCompare(familyB, 'fr');
      return (nameA.given?.[0] || '').toLowerCase().localeCompare((nameB.given?.[0] || '').toLowerCase(), 'fr');
    });
  }, [allPatientsRaw]);

  const notFound = !!patientId && !isLoading && !patient;
  useEffect(() => {
    if (!notFound) return;
    const meta = document.createElement('meta');
    meta.name = 'prerender-status-code';
    meta.content = '404';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, [notFound]);

  if (!patientId) {
    return <PatientDirectory key={initialSearch} patients={allPatients} isLoading={isLoadingList} t={t} initialSearch={initialSearch} />;
  }

  if (isLoading) {
    return (
      <div className="flex flex-col h-full">
        <div className="bg-card border-b px-6 py-5 flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-secondary animate-pulse" />
          <div className="space-y-2">
            <div className="h-4 w-48 rounded bg-secondary animate-pulse" />
            <div className="h-3 w-32 rounded bg-secondary animate-pulse" />
          </div>
        </div>
        <div className="flex-1 flex">
          <div className="hidden md:block w-[232px] border-r bg-card p-3 space-y-2">
            {[...Array(10)].map((_, i) => <div key={i} className="h-8 rounded bg-secondary animate-pulse" />)}
          </div>
          <div className="flex-1 p-6"><div className="h-64 rounded-xl bg-secondary animate-pulse" /></div>
        </div>
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="flex flex-col items-center justify-center text-center h-full min-h-[60vh] p-6">
        <UserX className="w-10 h-10 text-muted-foreground/40 mb-3" />
        <p className="text-lg font-semibold">{t('patient.notFound')}</p>
        <p className="text-sm text-muted-foreground mt-1 mb-5">Ce dossier n'existe pas ou vous n'y avez pas accès.</p>
        <Button variant="outline" onClick={() => navigate(createPageUrl('Patients'))}>Retour aux patients</Button>
      </div>
    );
  }

  const canMedical = permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA);
  const navGroups = [
    {
      label: 'Clinique',
      items: [
        canMedical && { key: 'consultation', label: t('patient.consultation'), icon: Stethoscope },
        { key: 'history', label: t('patient.history'), icon: History },
        canMedical && { key: 'labo', label: 'Laboratoire', icon: FlaskConical },
        permissions.hasPermission(PERMISSIONS.VIEW_PRESCRIPTIONS) && { key: 'medicaments', label: 'Médicaments', icon: Tablets },
        canMedical && { key: 'suivi', label: 'Suivi', icon: RefreshCw },
      ].filter(Boolean),
    },
    {
      label: 'Documents et réseaux',
      items: [
        { key: 'documents', label: t('patient.documents'), icon: FolderOpen },
        canMedical && { key: 'secure-files', label: t('patient.secureFiles'), icon: Lock },
        { key: 'chapter4', label: t('patient.chapter4'), icon: Shield },
        { key: 'hubs', label: t('patient.hubs'), icon: Network },
      ].filter(Boolean),
    },
    {
      label: 'Administratif',
      items: [
        { key: 'admin', label: t('patient.admin'), icon: User },
        { key: 'billing', label: t('patient.billing'), icon: Receipt },
        { key: 'protocoles', label: t('patient.protocols'), icon: ClipboardList },
      ],
    },
  ];
  const allKeys = navGroups.flatMap(g => g.items.map(i => i.key));
  const currentTab = allKeys.includes(activeTab) ? activeTab : allKeys[0];

  const renderContent = () => {
    switch (currentTab) {
      case 'consultation': return <ConsultationTab patient={patient} />;
      case 'history': return <MedicalHistory patient={patient} />;
      case 'documents': return <DocumentsTab patient={patient} />;
      case 'secure-files': return <SecureDocuments patient={patient} />;
      case 'billing': return <FacturationTab patient={patient} onNewBilling={() => setShowBillingModal(true)} />;
      case 'protocoles': return <ProtocolesTab patient={patient} />;
      case 'chapter4': return <ChapitreIVTab patient={patient} />;
      case 'hubs': return <HubsTab patient={patient} onOpenSumehr={() => setShowSumehrEditor(true)} />;
      case 'labo': return <LabResultsManager patientId={patient.id} />;
      case 'medicaments': return <MedicamentsPanel />;
      case 'suivi': return <FollowUpDashboard patient={patient} />;
      case 'admin': return <FicheAdministrativeTab patient={patient} />;
      default: return null;
    }
  };

  return (
    <div className="flex flex-col md:h-full">
      <PatientRecordHeader
        patient={patient}
        onBack={() => navigate(createPageUrl('Patients'))}
        actions={{
          canPrescribe: permissions.hasPermission(PERMISSIONS.CREATE_PRESCRIPTIONS),
          canBill: permissions.hasPermission(PERMISSIONS.CREATE_INVOICES),
          onPrescribe: () => setShowQuickPrescription(true),
          onBill: () => setShowQuickBilling(true),
          onVaccinate: () => setShowQuickVaccination(true),
          onDocument: () => setShowDocumentGenerator(true),
        }}
      />

      <div className="flex-1 flex flex-col md:flex-row md:min-h-0">
        <PatientRecordNav groups={navGroups} active={currentTab} onSelect={selectSection} />
        <div className="flex-1 min-w-0 md:overflow-y-auto p-4 md:p-6">
          <OfflineBanner />
          <div key={currentTab} className="animate-page-in">{renderContent()}</div>
        </div>
      </div>

      {showBillingModal && (
        <BillingModal patient={patient} isOpen={showBillingModal} onClose={() => setShowBillingModal(false)} />
      )}
      {showPrescriptionModal && (
        <PrescriptionModal patient={patient} isOpen={showPrescriptionModal} onClose={() => setShowPrescriptionModal(false)} />
      )}
      {showQuickBilling && (
        <QuickBilling patient={patient} isOpen={showQuickBilling} onClose={() => setShowQuickBilling(false)} />
      )}
      {showQuickPrescription && (
        <QuickPrescription patient={patient} isOpen={showQuickPrescription} onClose={() => setShowQuickPrescription(false)} />
      )}
      {showQuickVaccination && (
        <QuickVaccination patient={patient} isOpen={showQuickVaccination} onClose={() => setShowQuickVaccination(false)} />
      )}
      {showSumehrEditor && (
        <SumehrEditor patient={patient} onClose={() => setShowSumehrEditor(false)} />
      )}
      {showDocumentGenerator && (
        <MedicalDocumentGenerator isOpen={showDocumentGenerator} onClose={() => setShowDocumentGenerator(false)} patient={patient} />
      )}
    </div>
  );
}