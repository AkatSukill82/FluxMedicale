import React, { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { recordPatientAccess } from '@/lib/auditLog';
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
  Search,
  HeartPulse,
  Plus,
  Syringe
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
import MedicalHistoryPanel from '../components/patients/MedicalHistoryPanel';
import MedicationManager from '../components/patients/MedicationManager';
import VaccinationsPanel from '../components/vaccinations/VaccinationsPanel';
import { usePatientSafetyData } from '../components/prescriptions/usePatientSafetyData';
import { describeAllergies, mergeAllergies } from '../components/prescriptions/drugSafety';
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
const ALLERGY_LIMIT = 2000;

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
const TAB_ALIASES = { prescriptions: 'history', vaccinations: 'antecedents' };
const GENDER_LABELS = { male: 'Homme', female: 'Femme', other: 'Autre' };
const normalize = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Allergies encodées hors de la fiche, par patient, pour la liste des dossiers. */
const loadAllergyRecords = async () => {
  const [allergies, histories] = await Promise.all([
    base44.entities.Allergy.list('-created_date', ALLERGY_LIMIT),
    base44.entities.MedicalHistory.filter({ type: 'allergie' }, '-created_date', ALLERGY_LIMIT),
  ]);
  const byPatient = {};
  const add = (kind) => (record) => {
    byPatient[record.patient_id] ??= { allergies: [], histories: [] };
    byPatient[record.patient_id][kind].push(record);
  };
  allergies.forEach(add('allergies'));
  histories.forEach(add('histories'));
  // Une lecture tronquée ne permet pas de dire qu'un patient n'a rien d'encodé.
  return { byPatient, complete: Math.max(allergies.length, histories.length) < ALLERGY_LIMIT };
};

/** Colonne « Allergies » de la liste : ne jamais laisser croire qu'il n'y en a pas. */
function AllergyCell({ patient, records, isLoading }) {
  const { status, label } = describeAllergies({
    allergies: mergeAllergies({ freeText: patient.allergies, ...records?.byPatient[patient.id] }),
    freeText: patient.allergies,
    isLoading,
    dataUnavailable: !records?.complete,
  });
  if (status === 'known') return <span className="font-semibold text-red-700">{label}</span>;
  const text = { none: 'Aucune (noté)', unknown: 'Non renseignées', error: 'À vérifier dans le dossier' }[status];
  return <span className="text-muted-foreground">{text}</span>;
}

/** Bandeau du dossier : allergies connues en rouge, information manquante en orange. */
function AllergyBanner({ info, canEdit, onAdd, onConfirmNone, isSaving }) {
  if (info.status === 'loading') return <p className="mx-4 mb-4 text-muted-foreground lg:mx-6">{info.label}</p>;
  const isKnown = info.status === 'known';
  return (
    <div className={cn(
      'mx-4 mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-2 lg:mx-6',
      isKnown ? 'bg-red-600 text-white' : info.status === 'none' ? 'bg-secondary' : 'bg-orange-100 text-orange-900'
    )}>
      {info.status !== 'none' && <AlertTriangle className="h-6 w-6 shrink-0" />}
      <p className="min-w-0 flex-1 break-words">
        {isKnown ? <><strong>Allergies :</strong> {info.label}</> : <strong>{info.label}</strong>}
      </p>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          {info.status === 'unknown' && (
            <Button variant="outline" onClick={onConfirmNone} disabled={isSaving}>Aucune allergie connue</Button>
          )}
          <Button variant={isKnown ? 'secondary' : 'outline'} onClick={onAdd}><Plus /> Allergie</Button>
        </div>
      )}
    </div>
  );
}

export default function Patients() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  
  const urlParams = new URLSearchParams(location.search);
  const patientId = urlParams.get('patient');
  const requestedTab = urlParams.get('tab');
  // Lien de l'agenda : ouvrir le dossier et commencer aussitôt la consultation.
  const startConsultation = urlParams.get('action') === 'consultation';
  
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
  const [addAllergy, setAddAllergy] = useState(false);
  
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
    setAddAllergy(false);
  }, [patientId, requestedTab]);

  const canBill = permissions.hasPermission(PERMISSIONS.CREATE_INVOICES);
  const canPrescribe = permissions.hasPermission(PERMISSIONS.CREATE_PRESCRIPTIONS);
  const canEditMedical = permissions.hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  const canCreatePatient = permissions.hasPermission(PERMISSIONS.CREATE_PATIENTS);

  const { data: patient, isLoading } = useOfflinePatient(patientId);

  // Une trace par ouverture du dossier, quel que soit le nombre d'onglets consultés.
  const openedId = patient?.id;
  useEffect(() => {
    if (openedId) recordPatientAccess({ patientId: openedId, action: 'VIEW', resourceType: 'Patient' });
  }, [openedId]);

  const safetyData = usePatientSafetyData(patient);
  const allergyInfo = describeAllergies({ ...safetyData, freeText: patient?.allergies });
  const { data: allergyRecords, isLoading: isLoadingAllergies } = useQuery({
    queryKey: ['allergy-records'],
    queryFn: loadAllergyRecords,
    enabled: !patientId,
  });

  const noAllergyMutation = useMutation({
    // L'identifiant est fixé au moment du geste, pas à celui de l'envoi.
    mutationFn: (id) => base44.entities.Patient.update(id, { allergies: 'Aucune allergie connue' }),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['patient', id] });
      queryClient.invalidateQueries({ queryKey: ['allPatients'] });
      toast.success('Noté au dossier : aucune allergie connue');
    },
    onError: () => toast.error("L'information n'a pas pu être enregistrée"),
  });
  const handleConfirmNoAllergy = () => {
    if (window.confirm('Noter au dossier que le patient ne signale aucune allergie ?')) noAllergyMutation.mutate(patient.id);
  };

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
            if (!patientId || !canEditMedical) return;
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
                        <TableCell className="max-w-[16rem] break-words pr-5">
                          <AllergyCell patient={p} records={allergyRecords} isLoading={isLoadingAllergies} />
                        </TableCell>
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
      <div className="flex flex-col items-center gap-4 px-4 py-16 text-center">
        <p className="max-w-md text-lg">{t('patient.notFound')}</p>
        <Button size="lg" onClick={() => navigate(createPageUrl('Patients'))}>{t('patient.list')}</Button>
      </div>
    );
  }

  const fullName = getFullName(patient);
  const age = getAge(patient);

  const navItems = [
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'consultation', label: t('patient.consultation'), icon: Stethoscope },
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'antecedents', label: 'Antécédents', icon: HeartPulse },
    { key: 'history', label: t('patient.history'), icon: History },
    { key: 'documents', label: t('patient.documents'), icon: FolderOpen },
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'secure-files', label: t('patient.secureFiles'), icon: Lock },
    { key: 'billing', label: t('patient.billing'), icon: Receipt },
    { key: 'protocoles', label: t('patient.protocols'), icon: ClipboardList },
    { key: 'chapter4', label: t('patient.chapter4'), icon: Shield },
    { key: 'hubs', label: t('patient.hubs'), icon: Network },
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'labo', label: 'Laboratoire', icon: FlaskConical },
    permissions.hasPermission(PERMISSIONS.VIEW_PRESCRIPTIONS) && { key: 'medicaments', label: 'Base médicaments', icon: Tablets },
    permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA) && { key: 'suivi', label: 'Suivi', icon: RefreshCw },
    { key: 'admin', label: t('patient.admin'), icon: User },
  ].filter(Boolean);

  // Onglet non autorisé pour ce rôle : on affiche le premier disponible.
  const currentTab = navItems.some(item => item.key === activeTab) ? activeTab : navItems[0].key;

  const renderContent = () => {
    switch (currentTab) {
      case 'consultation': return (
        <ConsultationTab
          patient={patient}
          safetyData={safetyData}
          onOpenTab={setActiveTab}
          autoStart={startConsultation}
          onAutoStarted={() => navigate(createPageUrl(`Patients?patient=${patient.id}`), { replace: true })}
        />
      );
      case 'antecedents': return (
        <div className="space-y-8">
          <MedicalHistoryPanel patientId={patient.id} recordHolder={patient.created_by} addAllergy={addAllergy} onAddAllergyDone={() => setAddAllergy(false)} />
          <MedicationManager patient={patient} />
          <VaccinationsPanel patient={patient} onAdd={canEditMedical ? () => setShowQuickVaccination(true) : undefined} />
        </div>
      );
      case 'history': return <MedicalHistory patient={patient} onOpenConsultations={() => setActiveTab('consultation')} />;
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
            <p className="tabular text-muted-foreground">
              {identity}{identity && niss && ', '}
              {niss && <span className="whitespace-nowrap">NISS {nissValidator.format(niss, true)}</span>}
            </p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex lg:w-auto [&>button]:flex-1 [&>button]:px-3 lg:[&>button]:px-5">
            <Button onClick={() => setShowDocumentGenerator(true)} variant="outline"><FileText /> Document</Button>
            {canBill && <Button onClick={() => setShowQuickBilling(true)} variant="outline"><CreditCard /> {t('actions.bill')}</Button>}
            {canPrescribe && <Button onClick={() => setShowQuickPrescription(true)} variant="outline"><Pill /> {t('actions.prescribe')}</Button>}
            {canEditMedical && <Button onClick={() => setShowQuickVaccination(true)} variant="outline"><Syringe /> Vacciner</Button>}
          </div>
        </div>
        <AllergyBanner
          info={allergyInfo}
          canEdit={canEditMedical}
          onAdd={() => { setActiveTab('antecedents'); setAddAllergy(true); }}
          onConfirmNone={handleConfirmNoAllergy}
          isSaving={noAllergyMutation.isPending}
        />
        {patient.processing_restricted && (
          <p role="status" className="mx-4 mb-4 rounded-2xl bg-orange-100 px-4 py-3 font-semibold text-orange-900 lg:mx-6">
            Traitement limité à la demande du patient : ce dossier sert aux soins uniquement. Aucun e-mail, aucune IA, aucune statistique.
          </p>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <nav aria-label="Dossier du patient" className="no-scrollbar shrink-0 px-4 pb-4 lg:w-[13rem] lg:overflow-y-auto lg:pl-6 lg:pr-0 xl:w-64">
          {/* Toutes les rubriques restent visibles : grille sur téléphone et tablette, colonne sur grand écran. */}
          <ul className="grid grid-cols-4 gap-1.5 md:grid-cols-7 lg:min-h-full lg:auto-rows-fr lg:grid-cols-2 xl:auto-rows-auto xl:grid-cols-1 xl:gap-1">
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
          {/* Tout l'état d'un dossier disparaît avec lui : une consultation ouverte ne doit
              jamais se retrouver sous le nom du patient suivant. */}
          <React.Fragment key={patient.id}>{renderContent()}</React.Fragment>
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