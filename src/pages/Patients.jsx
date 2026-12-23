import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { 
  AlertTriangle,
  ArrowLeft,
  CreditCard,
  Pill,
  FileText,
  Shield,
  UserPlus,
  Stethoscope,
  History,
  FolderOpen,
  Lock,
  Receipt,
  ClipboardList,
  FlaskConical,
  Tablets,
  RefreshCw,
  User,
  Network,
  Search
} from 'lucide-react';
import { differenceInYears } from 'date-fns';
import { useI18n } from '../components/i18n/i18nContext';
import { createPageUrl } from '@/utils';
import { useEIDReader } from '../components/eid/useEIDReader';
import { usePermissions, PERMISSIONS } from '../components/auth/RBACGuard';
import { useOfflinePatients, useOfflinePatient } from '../components/offline/useOfflineData';
import PageHeader from '../components/PageHeader';
import { nissValidator } from '../components/eid/nissValidator';
import OfflineBanner from '../components/offline/OfflineBanner';

// Import tabs
import ConsultationTab from '../components/patients/tabs/ConsultationTab';
import FicheAdministrativeTab from '../components/patients/tabs/FicheAdministrativeTab';
import HubsTab from '../components/patients/tabs/HubsTab';
import FacturationTab from '../components/patients/tabs/FacturationTab';
import DocumentsTab from '../components/patients/tabs/DocumentsTab';
import MedicalHistory from '../components/patients/MedicalHistory';
import SecureDocuments from '../components/patients/SecureDocuments';
import ProtocolesTab from '../components/patients/tabs/ProtocolesTab';
import ChapitreIVTab from '../components/patients/tabs/ChapitreIVTab';

// Import modals
import BillingModal from '../components/facturation/BillingModal';
import PrescriptionModal from '../components/prescriptions/PrescriptionModal';
import QuickBilling from '../components/facturation/QuickBilling';
import QuickPrescription from '../components/prescriptions/QuickPrescription';
import QuickVaccination from '../components/vaccinations/QuickVaccination';
import SumehrEditor from '../components/sumehr/SumehrEditor';
import EIDReaderButton from '../components/patients/EIDReaderButton';
import MedicalDocumentGenerator from '../components/documents/MedicalDocumentGenerator';
import NewPatientDialog from '../components/patients/NewPatientDialog';
import LabResultsManager from '@/components/lab/LabResultsManager';
import MedicamentsPanel from '@/components/medications/MedicamentsPanel';
import FollowUpDashboard from '@/components/followup/FollowUpDashboard';

const LIST_STEP = 100;
const SEARCH_LIMIT = 1000;

/** Nom officiel, à défaut le premier nom enregistré. */
const getName = (patient) => patient?.name?.find(n => n.use === 'official') || patient?.name?.[0] || {};
const getFullName = (patient) => {
  const name = getName(patient);
  return [...(name.given || []), name.family].filter(Boolean).join(' ') || 'Patient sans nom';
};
const getNISS = (patient) => patient?.identifier?.find(id => /ssin/i.test(id.system || ''))?.value || '';
const getAge = (patient) => {
  const birthDate = patient?.birthDate ? new Date(patient.birthDate) : null;
  return birthDate && !isNaN(birthDate.getTime()) ? differenceInYears(new Date(), birthDate) : null;
};
/** Noms d'onglets utilisés par les liens des notifications. */
const TAB_ALIASES = { prescriptions: 'medicaments', vaccinations: 'history' };
const GENDER_LABELS = { male: 'Homme', female: 'Femme', other: 'Autre' };
const normalize = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function Patients() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  
  const urlParams = new URLSearchParams(location.search);
  const patientId = urlParams.get('patient');
  const requestedTab = urlParams.get('tab');
  
  const [currentUser, setCurrentUser] = React.useState(null);
  const permissions = usePermissions(currentUser);
  
  React.useEffect(() => {
    base44.auth.me().then(setCurrentUser).catch(() => {
      // Offline: use cached user info if available
      try {
        const cachedUser = JSON.parse(localStorage.getItem('fluxmed_cached_user') || 'null');
        if (cachedUser) setCurrentUser(cachedUser);
      } catch {}
    });
  }, []);
  
  const [activeTab, setActiveTab] = useState('consultation');
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [showPrescriptionModal, setShowPrescriptionModal] = useState(false);
  const [showQuickBilling, setShowQuickBilling] = useState(false);
  const [showQuickPrescription, setShowQuickPrescription] = useState(false);
  const [showQuickVaccination, setShowQuickVaccination] = useState(false);
  const [showSumehrEditor, setShowSumehrEditor] = useState(false);
  const [showDocumentGenerator, setShowDocumentGenerator] = useState(false);
  const [showNewPatientDialog, setShowNewPatientDialog] = useState(false);
  
  const [search, setSearch] = useState(() => urlParams.get('search') || '');
  const [listLimit, setListLimit] = useState(LIST_STEP);

  const { readEID } = useEIDReader();

  // Chaque dossier s'ouvre sur l'onglet demandé ou le premier, sans fenêtre du précédent.
  useEffect(() => {
    setActiveTab(TAB_ALIASES[requestedTab] || requestedTab || 'consultation');
    setShowQuickBilling(false);
    setShowQuickPrescription(false);
    setShowQuickVaccination(false);
    setShowBillingModal(false);
    setShowDocumentGenerator(false);
    setShowSumehrEditor(false);
  }, [patientId, requestedTab]);

  const canBill = permissions.hasPermission(PERMISSIONS.CREATE_INVOICES);
  const canPrescribe = permissions.hasPermission(PERMISSIONS.CREATE_PRESCRIPTIONS);
  const canVaccinate = permissions.hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  const canCreatePatient = permissions.hasPermission(PERMISSIONS.CREATE_PATIENTS);

  const { data: patient, isLoading } = useOfflinePatient(patientId);

  useEffect(() => {
    const handleKeyDown = (e) => {
      // AltGr (Ctrl+Alt sous Windows) sert à taper €, @… : ce n'est pas un raccourci.
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        switch(e.key.toLowerCase()) {
          case 'e':
            e.preventDefault();
            handleReadEID();
            break;
          case 'f':
            if (!patientId || !canBill) return;
            e.preventDefault();
            setShowQuickBilling(true);
            break;
          case 'p':
            if (!patientId || !canPrescribe) return;
            e.preventDefault();
            setShowQuickPrescription(true);
            break;
          case 'v':
            if (!patientId || !canVaccinate) return;
            e.preventDefault();
            setShowQuickVaccination(true);
            break;
          default:
            break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleReadEID = async () => {
    const result = await readEID();
    if (result && (result.status === 'MATCH' || result.status === 'CREATED')) {
      navigate(createPageUrl(`Patients?patient=${result.patient.id}`));
    }
    // NO_MIDDLEWARE and ERROR are handled gracefully by useEIDReader with toasts
  };

  const openPatient = (p) => navigate(createPageUrl(`Patients?patient=${p.id}`));

  // Les plus récents d'abord ; une recherche élargit le chargement.
  const effectiveLimit = search.trim() ? Math.max(SEARCH_LIMIT, listLimit) : listLimit;
  const { data: allPatientsRaw = [], isLoading: isLoadingList, isError: isListError, refetch } =
    useOfflinePatients('-created_date', effectiveLimit);
  const mayHaveMore = allPatientsRaw.length >= effectiveLimit;

  const allPatients = React.useMemo(() => {
    return [...allPatientsRaw].sort((a, b) => {
      const nameA = getName(a);
      const nameB = getName(b);
      const familyA = (nameA.family || '').toLowerCase();
      const familyB = (nameB.family || '').toLowerCase();
      if (familyA !== familyB) return familyA.localeCompare(familyB, 'fr');
      const givenA = (nameA.given?.[0] || '').toLowerCase();
      const givenB = (nameB.given?.[0] || '').toLowerCase();
      return givenA.localeCompare(givenB, 'fr');
    });
  }, [allPatientsRaw]);

  const visiblePatients = React.useMemo(() => {
    const words = normalize(search).split(/\s+/).filter(Boolean);
    if (words.length === 0) return allPatients;
    const digits = search.replace(/[\s.-]/g, '');
    return allPatients.filter(p => {
      const haystack = normalize(`${getFullName(p)} ${p.birthDate || ''}`);
      return words.every(w => haystack.includes(w))
        || (/^\d{4,}$/.test(digits) && getNISS(p).replace(/\D/g, '').includes(digits));
    });
  }, [allPatients, search]);

  if (!patientId) {
    return (
      <div className="mx-auto max-w-7xl space-y-5 px-4 pb-6 pt-2 lg:px-8">
        <OfflineBanner />
        <PageHeader
          title={t('patient.allPatients')}
          description={isLoadingList || isListError ? undefined
            : `${visiblePatients.length}${mayHaveMore ? '+' : ''} dossier${visiblePatients.length > 1 ? 's' : ''}${search.trim() ? ' pour cette recherche' : ''}`}
        >
          {canCreatePatient && (
            <>
              <Button variant="outline" onClick={() => setShowNewPatientDialog(true)}>
                <UserPlus /> {t('patient.newPatient')}
              </Button>
              <EIDReaderButton onPatientFound={openPatient} onPatientCreated={openPatient} />
            </>
          )}
        </PageHeader>

        <div className="relative max-w-xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, date de naissance ou NISS"
            aria-label="Rechercher un patient"
            className="h-12 rounded-full border-0 bg-secondary pl-12"
          />
        </div>

        {isListError ? (
          <div className="text-center py-16 space-y-3">
            <p className="text-sm text-muted-foreground">La liste des patients n&apos;a pas pu être chargée.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : isLoadingList ? (
          <div className="flex items-center justify-center h-64">
            <div className="w-5 h-5 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin" />
          </div>
        ) : (
          <>
          {visiblePatients.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-16">
              {search.trim() ? `Aucun patient ne correspond à « ${search.trim()} »` : 'Aucun patient enregistré'}
            </p>
          )}
          {visiblePatients.length > 0 && (
            <div className="overflow-hidden rounded-3xl border bg-card">
              <Table className="text-base">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-5">Patient</TableHead>
                    <TableHead>Naissance</TableHead>
                    <TableHead className="hidden sm:table-cell">Sexe</TableHead>
                    <TableHead className="hidden md:table-cell">NISS</TableHead>
                    <TableHead className="hidden lg:table-cell">Localité</TableHead>
                    <TableHead className="pr-5">Allergies</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiblePatients.map((p) => {
                    const name = getName(p);
                    const age = getAge(p);
                    const niss = getNISS(p);
                    return (
                      <TableRow key={p.id} onClick={() => openPatient(p)} className="cursor-pointer hover:bg-accent">
                        <TableCell className="py-3 pl-5">
                          <Link
                            to={createPageUrl(`Patients?patient=${p.id}`)}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {name.family || name.given?.length
                              ? <><span className="font-semibold">{name.family}</span> {name.given?.join(' ')}</>
                              : 'Patient sans nom'}
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {p.birthDate ? p.birthDate.slice(0, 10).split('-').reverse().join('/') : 'Inconnue'}
                          {age !== null && <span className="text-muted-foreground"> ({age} ans)</span>}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">{GENDER_LABELS[p.gender]}</TableCell>
                        <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{niss && nissValidator.format(niss, true)}</TableCell>
                        <TableCell className="hidden lg:table-cell">{p.address?.[0]?.city}</TableCell>
                        <TableCell className="max-w-[16rem] break-words pr-5 font-semibold text-red-700">{p.allergies}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {mayHaveMore && (
            <div className="text-center">
              <Button variant="outline" size="sm" onClick={() => setListLimit(effectiveLimit + (search.trim() ? SEARCH_LIMIT : LIST_STEP))}>
                Charger plus de patients
              </Button>
            </div>
          )}
          </>
        )}

        <NewPatientDialog
          isOpen={showNewPatientDialog}
          onClose={() => setShowNewPatientDialog(false)}
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">{t('patient.loading')}</p>
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">{t('patient.notFound')}</p>
      </div>
    );
  }

  const fullName = getFullName(patient);
  const age = getAge(patient);

  const navItems = [
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'consultation', label: t('patient.consultation'), icon: Stethoscope },
    { key: 'history', label: t('patient.history'), icon: History },
    { key: 'documents', label: t('patient.documents'), icon: FolderOpen },
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'secure-files', label: t('patient.secureFiles'), icon: Lock },
    { key: 'billing', label: t('patient.billing'), icon: Receipt },
    { key: 'protocoles', label: t('patient.protocols'), icon: ClipboardList },
    { key: 'chapter4', label: t('patient.chapter4'), icon: Shield },
    { key: 'hubs', label: t('patient.hubs'), icon: Network },
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'labo', label: 'Laboratoire', icon: FlaskConical },
    permissions.hasPermission(PERMISSIONS.VIEW_PRESCRIPTIONS) && { key: 'medicaments', label: 'Médicaments', icon: Tablets },
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'suivi', label: 'Suivi', icon: RefreshCw },
    { key: 'admin', label: t('patient.admin'), icon: User },
  ].filter(Boolean);

  // Onglet non autorisé pour ce rôle : on affiche le premier disponible.
  const currentTab = navItems.some(item => item.key === activeTab) ? activeTab : navItems[0].key;

  const renderContent = () => {
    switch (currentTab) {
      case 'consultation': return <ConsultationTab patient={patient} />;
      case 'history': return <MedicalHistory patient={patient} />;
      case 'documents': return <DocumentsTab patient={patient} />;
      case 'secure-files': return <SecureDocuments patient={patient} />;
      case 'billing': return <FacturationTab patient={patient} onNewBilling={canBill ? () => setShowBillingModal(true) : undefined} />;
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

  const niss = getNISS(patient);
  const identity = [
    age !== null && `${age} ans`,
    { male: 'homme', female: 'femme' }[patient.gender],
    patient.birthDate && `né${patient.gender === 'female' ? 'e' : patient.gender === 'male' ? '' : '(e)'} le ${patient.birthDate.slice(0, 10).split('-').reverse().join('/')}`,
    niss && `NISS ${nissValidator.format(niss, true)}`,
  ].filter(Boolean).join(', ');

  return (
    <div className="flex flex-col md:h-full">
      <header className="shrink-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 pb-4 pt-1 lg:px-6">
          <Button variant="ghost" size="icon" asChild className="text-muted-foreground">
            <Link to={createPageUrl('Patients')} aria-label="Retour à la liste des patients"><ArrowLeft /></Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold leading-tight md:text-3xl">{fullName}</h1>
            <p className="tabular text-muted-foreground">{identity}</p>
          </div>
          <div className="flex w-full gap-2 lg:w-auto [&>button]:flex-1 [&>button]:px-3 lg:[&>button]:px-5">
            <Button onClick={() => setShowDocumentGenerator(true)} variant="outline"><FileText /> Document</Button>
            {canBill && <Button onClick={() => setShowQuickBilling(true)} variant="outline"><CreditCard /> {t('actions.bill')}</Button>}
            {canPrescribe && <Button onClick={() => setShowQuickPrescription(true)} variant="outline"><Pill /> {t('actions.prescribe')}</Button>}
          </div>
        </div>
        {patient.allergies && (
          <p className="mx-4 mb-4 flex items-center gap-3 rounded-lg bg-red-600 px-4 py-2.5 text-white lg:mx-6">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span><strong>Allergies :</strong> {patient.allergies}</span>
          </p>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <nav aria-label="Dossier du patient" className="no-scrollbar shrink-0 px-4 pb-4 lg:w-[13rem] lg:overflow-y-auto lg:pl-6 lg:pr-0 xl:w-64">
          {/* Toutes les rubriques restent visibles : grille sur téléphone et tablette, colonne sur grand écran. */}
          <ul className="grid grid-cols-4 gap-1.5 md:grid-cols-6 lg:min-h-full lg:auto-rows-fr lg:grid-cols-2 xl:auto-rows-auto xl:grid-cols-1 xl:gap-1">
            {navItems.map(({ key, label, icon: Icon }) => {
              const isActive = currentTab === key;
              return (
                <li key={key} className="flex">
                  <button
                    type="button"
                    onClick={() => setActiveTab(key)}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'flex min-h-[4.75rem] w-full flex-col items-center justify-center gap-1 rounded-lg bg-secondary px-1 text-center text-[0.8rem] font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:max-h-20 xl:min-h-11 xl:flex-row xl:justify-start xl:gap-3 xl:px-4 xl:text-left xl:text-base',
                      isActive ? 'bg-primary font-bold text-primary-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent'
                    )}
                  >
                    <Icon className="h-6 w-6 shrink-0" />
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0 flex-1 px-4 pb-6 md:min-h-0 md:overflow-y-auto lg:px-6">
          {renderContent()}
        </div>
      </div>

      {/* Modals */}
      {showBillingModal && (
        <BillingModal
          patient={patient}
          isOpen={showBillingModal}
          onClose={() => setShowBillingModal(false)}
        />
      )}

      {showPrescriptionModal && (
        <PrescriptionModal
          patient={patient}
          isOpen={showPrescriptionModal}
          onClose={() => setShowPrescriptionModal(false)}
        />
      )}

      {showQuickBilling && (
        <QuickBilling
          patient={patient}
          isOpen={showQuickBilling}
          onClose={() => setShowQuickBilling(false)}
        />
      )}

      {showQuickPrescription && (
        <QuickPrescription
          patient={patient}
          isOpen={showQuickPrescription}
          onClose={() => setShowQuickPrescription(false)}
        />
      )}

      {showQuickVaccination && (
        <QuickVaccination
          patient={patient}
          isOpen={showQuickVaccination}
          onClose={() => setShowQuickVaccination(false)}
        />
      )}

      {showSumehrEditor && (
        <SumehrEditor
          patient={patient}
          onClose={() => setShowSumehrEditor(false)}
        />
      )}

      {showDocumentGenerator && (
        <MedicalDocumentGenerator
          isOpen={showDocumentGenerator}
          onClose={() => setShowDocumentGenerator(false)}
          patient={patient}
        />
      )}

      <NewPatientDialog
        isOpen={showNewPatientDialog}
        onClose={() => setShowNewPatientDialog(false)}
      />
    </div>
  );
}