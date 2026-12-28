import React, { useCallback, useState, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { isMember, isPrivatePatient } from '@/lib/practice';
import { base44 } from '@/api/base44Client';
import { recordPatientAccess } from '@/lib/auditLog';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { isNurse } from '@/lib/staff';
import { cn } from '@/lib/utils';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ask } from '@/components/ask';
import {
  AlertTriangle, ArrowLeft, Bandage, CalendarPlus, ChevronDown, ClipboardList, Combine, CreditCard, Ellipsis, FileText, FlaskConical, FolderOpen, IdCard, Pencil, Pill, Plus, Search, Stethoscope, Syringe, UserPlus, UserSearch, UsersRound, FileInput, FolderInput, FolderOutput } from 'lucide-react';
import { differenceInYears, format } from 'date-fns';
import { useI18n } from '../components/i18n/i18nContext';
import { createPageUrl } from '@/utils';
import { useEIDReader } from '../components/eid/useEIDReader';
import { usePermissions, PERMISSIONS } from '../components/auth/RBACGuard';
import { useOfflinePatients, useOfflinePatient } from '../components/offline/useOfflineData';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import { ToolPage } from '../components/TaskList';
import EmptyState from '../components/EmptyState';
import { LoadingRecord, LoadingRows } from '../components/Loading';
import PageLoader from '../components/PageLoader';
import { lazyPage } from '@/lib/lazyPage';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { openPanel } from '@/lib/panels';
import { askToLeave, useLeaveGuard } from '@/hooks/useLeaveGuard';
import { useMinWidth } from '@/hooks/useMinWidth';
import { nissValidator } from '../components/eid/nissValidator';
import OfflineBanner from '../components/offline/OfflineBanner';

// Import tabs
import ConsultationWorkflow from '../components/consultation/ConsultationWorkflow';
import PatientRecord from '../components/patients/record/PatientRecord';
import VisitDates from '../components/patients/record/VisitDates';
import { LookIcon } from '../components/patients/record/look';
import FicheAdministrativeTab from '../components/patients/tabs/FicheAdministrativeTab';
import HubsTab from '../components/patients/tabs/HubsTab';
import FacturationTab from '../components/patients/tabs/FacturationTab';
import MedicalHistory from '../components/patients/MedicalHistory';
import MedicalHistoryPanel from '../components/patients/MedicalHistoryPanel';
import MedicationsTab from '../components/patients/tabs/MedicationsTab';
import AllergyPill from '../components/patients/AllergyPill';
import DuplicateNotice from '../components/patients/DuplicateNotice';
import DuplicateReview, { DuplicateBanner } from '../components/patients/DuplicateReview';
import { ageText } from '../components/patients/family';
import MeasuresPanel from '../components/measures/MeasuresPanel';
import CareGoalsPanel from '../components/clinical/CareGoalsPanel';
import PediatricGrowthCharts from '../components/clinical/PediatricGrowthCharts';
import TherapeuticGoalsPanel from '../components/clinical/TherapeuticGoalsPanel';
import VaccinationsPanel from '../components/vaccinations/VaccinationsPanel';
import { usePatientSafetyData } from '../components/prescriptions/usePatientSafetyData';
import { describeAllergies, mergeAllergies } from '../components/prescriptions/drugSafety';
import SecureDocuments from '../components/patients/SecureDocuments';
import ProtocolesTab from '../components/patients/tabs/ProtocolesTab';

// Import modals
import QuickBilling from '../components/facturation/QuickBilling';
import AskPrescription from '../components/secretariat/AskPrescription';
import { usePractice } from '../components/cabinet/usePractice';
import AllergyForm from '../components/nursing/AllergyForm';
import CaresTab from '../components/nursing/CaresTab';
import PreparedVisits from '../components/secretariat/PreparedVisits';
import { isSecretariat } from '../components/secretariat/secretariat';
import QuickPrescription from '../components/prescriptions/QuickPrescription';
import QuickVaccination from '../components/vaccinations/QuickVaccination';
import SumehrEditor from '../components/sumehr/SumehrEditor';
import EIDReaderButton from '../components/patients/EIDReaderButton';
import RecallList from '../components/recalls/RecallList';
import { useRecalls } from '../components/recalls/useRecalls';
import MedicalDocumentGenerator from '../components/documents/MedicalDocumentGenerator';
import NewPatientDialog from '../components/patients/NewPatientDialog';
import QuestionnaireDialog from '../components/questionnaire/QuestionnaireDialog';
import FollowUpDashboard from '@/components/followup/FollowUpDashboard';
import PatientChatPanel from '@/components/patientChat/PatientChatPanel';

const ImportPanel = lazyPage(() => import('../components/import/ImportPanel'));
const ReceiveDialog = lazyPage(() => import('../components/dossier/ReceiveDialog'));
const ExportDialog = lazyPage(() => import('../components/dossier/ExportDialog'));

const LIST_STEP = 100;
const SEARCH_LIMIT = 1000;
const ALLERGY_LIMIT = 2000;
/** Sur téléphone, un onglet est un dessin et un mot dessous : tous tiennent sur une ligne. */
const PHONE_TAB = 'max-sm:relative max-sm:h-auto max-sm:min-h-[3.25rem] max-sm:flex-auto max-sm:flex-col max-sm:gap-1 max-sm:rounded-xl max-sm:px-1 max-sm:py-1.5 max-sm:text-[0.75rem] max-sm:leading-none max-sm:[&_svg]:size-5';
/** Même place réservée des deux côtés, avec ou sans barre de défilement. */
const EVEN_GUTTER = 'md:[scrollbar-gutter:stable_both-edges]';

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
/** Anciens noms d'onglets, encore utilisés par des notifications et des liens gardés. */
const TAB_ALIASES = {
  prescriptions: 'ordonnances', chapter4: 'ordonnances', medicaments: 'ordonnances', vaccinations: 'antecedents', consultation: 'dossier', visite: 'dossier',
};
/** Onglets de la page du dossier : gauche, milieu et droite restent en place de l'un à l'autre. */
const RECORD_TABS = { dossier: 'read', visite: 'write', labo: 'labo', documents: 'docs' };
/** Ceux-là aussi remplissent la hauteur de l'écran, avec leurs propres colonnes. */
const FULL_TABS = ['ordonnances', 'billing', 'visite', 'soins'];

/** La consultation que le secrétariat a préparée : celle de ce rendez-vous, sinon celle d'aujourd'hui. */
const preparedDraft = (consultations, doctorEmail, appointmentId) => {
  const waiting = (consultations || []).filter((c) => c.statut === 'Brouillon' && c.encode_par && c.medecin_email === doctorEmail);
  const today = format(new Date(), 'yyyy-MM-dd');
  const found = waiting.find((c) => appointmentId && c.rendez_vous_id === appointmentId) || waiting.find((c) => format(new Date(c.date_consultation), 'yyyy-MM-dd') === today);
  // Pas encore ouverte par le médecin : la visite commence maintenant, pas à l'heure prévue.
  return found && !found.draft_data ? { ...found, date_consultation: new Date().toISOString() } : found;
};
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

/** Allergies d'une ligne de téléphone, où aucun titre de colonne ne dit de quoi l'on parle. */
function AllergyMark({ patient, records, isLoading }) {
  const { status, label } = describeAllergies({
    allergies: mergeAllergies({ freeText: patient.allergies, ...records?.byPatient[patient.id] }),
    freeText: patient.allergies,
    isLoading,
    dataUnavailable: !records?.complete,
  });
  if (status === 'known') return <span className="flex items-start gap-1.5 font-semibold text-red-700"><AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><span className="sr-only">Allergies :</span> <span className="line-clamp-2 break-words">{label}</span></span>;
  return <span className="text-muted-foreground">{{ none: "Pas d'allergie", unknown: 'Allergies à demander', error: 'Allergies à vérifier' }[status]}</span>;
}

/** Sur téléphone, une ligne par patient : le nom, l'âge et l'allergie. Toute la ligne se touche. */
const PatientRows = ({ patients, children }) => (
  <ul className="divide-y overflow-hidden rounded-3xl border bg-card">
    {patients.map((p) => {
      const { family, given = [] } = getName(p);
      return (
        <li key={p.id}>
          <Link to={createPageUrl(`Patients?patient=${p.id}`)} className="flex min-h-[3.75rem] items-center gap-3 px-4 py-2 transition-colors active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <span className="min-w-0 flex-1">
              <span className="block break-words leading-snug">{family || given.length ? <><span className="font-semibold">{family}</span> {given.join(' ')}</> : 'Patient sans nom'}</span>
              <span className="tabular block text-sm text-muted-foreground">{p.birthDate ? `${ageText(p.birthDate)}, ${p.birthDate.slice(0, 10).split('-').reverse().join('/')}` : 'Naissance inconnue'}</span>
            </span>
            <span className="max-w-[42%] shrink-0 text-sm leading-snug">{children(p)}</span>
          </Link>
        </li>
      );
    })}
  </ul>
);

/** À la place d'une saisie qui ferait double emploi avec la consultation commencée. */
const DuringVisit = ({ look, text, onOpen }) => (
  <div className="flex flex-col items-center justify-center gap-3 p-6 text-center lg:h-full">
    <LookIcon look={look} className="h-12 w-12 rounded-lg" />
    <p>{text}</p>
    <Button onClick={onOpen}>Revenir à la consultation</Button>
  </div>
);

export default function Patients() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  
  const isTablet = useMinWidth(768);
  const urlParams = new URLSearchParams(location.search);
  const patientId = urlParams.get('patient');
  const requestedTab = urlParams.get('tab');
  // Lien de l'agenda : ouvrir le dossier et commencer aussitôt la consultation.
  const showRecalls = urlParams.get('vue') === 'rappels';
  const startConsultation = urlParams.get('action') === 'consultation';
  // Lien de l'agenda pour le secrétariat : facturer la visite, au nom du médecin du rendez-vous.
  const startBilling = urlParams.get('action') === 'attestation';
  const [billingDoctor, setBillingDoctor] = useState(undefined);
  // Lien de « À régler » : reprendre une consultation restée en brouillon.
  const draftToResume = urlParams.get('reprise');
  // Rendez-vous touché dans l'agenda : la consultation préparée pour lui.
  const appointmentId = urlParams.get('rdv');
  const [visitFor, setVisitFor] = useState(null);
  // Visite touchée dans « À facturer ».
  const [billedVisit, setBilledVisit] = useState(null);
  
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
  
  const [activeTab, setActiveTab] = useState('dossier');
  const [showAskPrescription, setShowAskPrescription] = useState(false);
  // Ordonnance de l'onglet Médicaments : ce qu'elle contient déjà (renouvellement), et un numéro pour repartir à zéro.
  const [prescription, setPrescription] = useState({ id: 0, medications: [] });
  const [showQuickVaccination, setShowQuickVaccination] = useState(false);
  const [showSumehrEditor, setShowSumehrEditor] = useState(false);
  const [showDocumentGenerator, setShowDocumentGenerator] = useState(false);
  const [showNewPatientDialog, setShowNewPatientDialog] = useState(false);
  const [showQuestionnaire, setShowQuestionnaire] = useState(false);
  const [showReceive, setShowReceive] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showMerge, setShowMerge] = useState(false);
  const [addAllergy, setAddAllergy] = useState(false);
  const [editIdentity, setEditIdentity] = useState(false);
  const endEditRequest = useCallback(() => setEditIdentity(false), []);
  // L'onglet ouvert contient une saisie pas encore enregistrée : fiche d'identité, ordonnance, résultat de labo.
  const hasUnsaved = useRef(false);
  const unsaved = useRef(new Set()); // deux saisies peuvent être ouvertes ensemble : enregistrer l'une n'oublie pas l'autre
  const noteFrom = (name) => (isDirty) => { unsaved.current[isDirty ? 'add' : 'delete'](name); hasUnsaved.current = unsaved.current.size > 0; };
  const noteUnsaved = useCallback(noteFrom('saisie'), []);
  const noteMedication = useCallback(noteFrom('medicament'), []);
  const forgetUnsaved = () => { unsaved.current.clear(); hasUnsaved.current = false; };
  useLeaveGuard(hasUnsaved);
  // Consultation en cours : { patientId, resume } — jamais reportée sur un autre patient.
  const [consultation, setConsultation] = useState(null);
  const [isVisitBusy, setIsVisitBusy] = useState(false);
  const visit = useRef(null); // ce que la consultation permet de l'extérieur : voir ConsultationWorkflow
  const { features } = useCabinetFeatures();
  
  const [search, setSearch] = useState(() => urlParams.get('search') || '');
  const [listLimit, setListLimit] = useState(LIST_STEP);

  const { readEID } = useEIDReader();

  // Chaque dossier s'ouvre sur l'onglet demandé ou le premier, sans fenêtre du précédent.
  useEffect(() => {
    setActiveTab(TAB_ALIASES[requestedTab] || requestedTab || 'dossier');
    setShowAskPrescription(false);
    setBillingDoctor(undefined);
    setBilledVisit(null);
    setVisitFor(null);
    setPrescription(({ id }) => ({ id: id + 1, medications: [] }));
    setShowQuickVaccination(false);
    setShowDocumentGenerator(false);
    setShowSumehrEditor(false);
    setShowQuestionnaire(false);
    setShowMerge(false);
    setAddAllergy(false);
    setEditIdentity(false);
    forgetUnsaved();
    setConsultation(null);
  }, [patientId, requestedTab]);

  const canBill = permissions.hasPermission(PERMISSIONS.CREATE_INVOICES);
  const canPrescribe = permissions.hasPermission(PERMISSIONS.CREATE_PRESCRIPTIONS);
  const canEditMedical = permissions.hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  const canConsult = permissions.hasPermission(PERMISSIONS.CREATE_CONSULTATIONS);
  const canPrepareVisit = permissions.hasPermission(PERMISSIONS.CREATE_APPOINTMENTS);
  const canCreatePatient = permissions.hasPermission(PERMISSIONS.CREATE_PATIENTS);
  const canEditPatient = permissions.hasPermission(PERMISSIONS.EDIT_PATIENTS);
  const canSeeMedical = permissions.hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA);
  // Un dossier repris est complet : allergies, traitements, consultations.
  const canImport = canCreatePatient && canSeeMedical;
  const canExportRecord = canSeeMedical && permissions.hasPermission(PERMISSIONS.EXPORT_DATA);
  const isOffice = isSecretariat(currentUser);
  const isNursing = isNurse(currentUser);
  const { members } = usePractice();
  const canSeeInvoices = permissions.hasPermission(PERMISSIONS.VIEW_INVOICES);

  const { data: patient, isLoading } = useOfflinePatient(patientId);
  // Le secrétariat prépare consultations et demandes d'ordonnance dans un dossier partagé ; le médecin les termine.
  const isShared = isMember(currentUser) && !!patient && !isPrivatePatient(patient);
  const canPrepareConsultation = isOffice && isShared;

  // Réuni avec un autre dossier : un ancien lien mène à celui qui est gardé.
  const mergedInto = patient?.fusionne_dans;
  useEffect(() => { if (mergedInto) navigate(createPageUrl(`Patients?patient=${mergedInto}`), { replace: true }); }, [mergedInto, navigate]);

  // Une trace par ouverture du dossier, quel que soit le nombre d'onglets consultés.
  const openedId = patient?.id;
  const doctorEmail = currentUser?.email;
  useEffect(() => {
    if (openedId) recordPatientAccess({ patientId: openedId, action: 'VIEW', resourceType: 'Patient' });
  }, [openedId]);

  // Les droits et le dossier arrivent après le premier affichage : l'ouverture les attend.
  useEffect(() => {
    if (startConsultation && isOffice && openedId) {
      setVisitFor(appointmentId);
      setActiveTab('visite');
      navigate(createPageUrl(`Patients?patient=${openedId}`), { replace: true });
    }
    if (!startConsultation || !canConsult || !openedId) return undefined;
    let isCurrent = true;
    const start = async () => {
      // On ne reprend que son propre brouillon.
      const found = draftToResume && await base44.entities.Consultation.filter({
        id: draftToResume, patient_id: openedId, statut: 'Brouillon', medecin_email: doctorEmail,
      });
      if (!isCurrent) return;
      if (found && !found.length) toast.info('Cette consultation n\'est plus à terminer');
      else {
        // Si le secrétariat l'a préparée, elle s'ouvre déjà remplie. Illisible : le médecin commence sans attendre.
        const waiting = !found && await base44.entities.Consultation.filter({ patient_id: openedId, statut: 'Brouillon', medecin_email: doctorEmail }, '-date_consultation', 20).catch(() => []);
        if (!isCurrent) return;
        setConsultation({ patientId: openedId, resume: found?.[0] || (waiting && preparedDraft(waiting, doctorEmail, appointmentId)) || undefined });
        setActiveTab('visite');
      }
    };
    start()
      .catch((error) => { if (isCurrent) toast.error('La consultation n\'a pas pu être reprise', { description: plainError(error) }); })
      // Retiré de l'adresse : recharger la page ne doit pas commencer une autre consultation.
      .finally(() => { if (isCurrent) navigate(createPageUrl(`Patients?patient=${openedId}`), { replace: true }); });
    return () => { isCurrent = false; };
  }, [startConsultation, draftToResume, appointmentId, canConsult, isOffice, openedId, doctorEmail, navigate]);

  // Dans l'état de la navigation, pas dans l'adresse : un e-mail ne s'écrit pas dans l'historique du navigateur.
  const appointmentDoctor = location.state?.billFor;
  const visitToBill = location.state?.visit;
  useEffect(() => {
    if (!startBilling || !canBill || !openedId) return;
    setBillingDoctor(appointmentDoctor || undefined);
    setBilledVisit(visitToBill || null);
    setActiveTab('billing');
    navigate(createPageUrl(`Patients?patient=${openedId}`), { replace: true });
  }, [startBilling, appointmentDoctor, visitToBill, canBill, openedId, navigate]);

  const safetyData = usePatientSafetyData(canSeeMedical ? patient : null);
  const allergyInfo = describeAllergies({ ...safetyData, freeText: patient?.allergies });
  const { data: allergyRecords, isLoading: isLoadingAllergies } = useQuery({
    queryKey: ['allergy-records'],
    queryFn: loadAllergyRecords,
    enabled: !patientId && canSeeMedical,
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
  const handleConfirmNoAllergy = async () => {
    if (await ask({ title: 'Noter que le patient ne signale aucune allergie ?', confirm: 'Noter au dossier' })) noAllergyMutation.mutate(patient.id);
  };

  /** Change d'onglet, après avoir demandé si une saisie serait perdue. Rend `false` si la personne reste. */
  const openTab = async (key) => {
    if (key === activeTab) return true;
    if (hasUnsaved.current && !await askToLeave()) return false;
    forgetUnsaved();
    if (key === 'visite' && canConsult) {
      const read = queryClient.getQueryData(['consultations', patient.id, 'online']);
      setConsultation((current) => current || { patientId: patient.id, resume: preparedDraft(read, doctorEmail) });
    }
    // Rien d'écrit, ou tout est terminé : l'onglet quitté ne laisse pas une consultation vide derrière lui.
    else if (activeTab === 'visite' && !isVisitBusy) setConsultation(null);
    setActiveTab(key);
    return true;
  };
  const resumeConsultation = (resume) => {
    if (isVisitBusy && visit.current?.consultationId() !== resume.id) {
      toast.info('Une autre consultation est en cours', { description: 'Terminez-la, ou gardez-la en brouillon avec « ⋯ ».' });
    } else if (!isVisitBusy) setConsultation({ patientId: patient.id, resume });
    setActiveTab('visite');
  };
  /** Visite préparée : ouvre la consultation, ou complète celle qui est ouverte, avec ce qui est coché. */
  const [prepared, setPrepared] = useState(null);
  const prepareVisit = async (chosen) => { if (await openTab('visite')) setPrepared(chosen); };
  useEffect(() => {
    if (!prepared || !visit.current) return;
    visit.current.prepare(prepared);
    setPrepared(null);
  }, [prepared, consultation]);
  /** Le traitement de fond va dans la consultation si elle est ouverte, sinon dans une nouvelle ordonnance. */
  const renew = async (medications) => {
    if (consultation && (isVisitBusy || activeTab === 'visite')) {
      if (await openTab('visite')) visit.current?.renew(medications);
    } else if (await openTab('ordonnances')) setPrescription(({ id }) => ({ id: id + 1, medications }));
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      // AltGr (Ctrl+Alt sous Windows) sert à taper €, @… : ce n'est pas un raccourci.
      // Tant qu'une question attend sa réponse, un raccourci ouvrirait une fenêtre par-dessus.
      if (e.altKey && !e.ctrlKey && !e.metaKey && !document.querySelector('[role="alertdialog"]')) {
        switch(e.key.toLowerCase()) {
          case 'e':
            e.preventDefault();
            handleReadEID();
            break;
          case 'f':
            if (!patient || !canBill) return;
            e.preventDefault();
            openTab('billing');
            break;
          case 'p':
            if (!patient || !canPrescribe) return;
            e.preventDefault();
            openTab('ordonnances');
            break;
          case 'n':
            if (!patient || !(canConsult || canPrepareConsultation)) return;
            e.preventDefault();
            openTab('visite');
            break;
          case 'v':
            if (!patientId || !(canEditMedical || isNursing)) return;
            e.preventDefault();
            if (isNursing) openTab('soins');
            else setShowQuickVaccination(true);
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

  const recalls = useRecalls({ enabled: !patientId && canSeeMedical });

  if (!patientId && canImport && urlParams.get('vue') === 'reprise') {
    return (
      <ToolPage title="Reprendre des patients" backLabel="Retour aux patients" onBack={() => navigate(createPageUrl('Patients'))}>
        <React.Suspense fallback={<PageLoader />}><ImportPanel /></React.Suspense>
      </ToolPage>
    );
  }

  if (!patientId && canEditMedical && urlParams.get('vue') === 'doublons') {
    return (
      <ToolPage title="Dossiers en double" backLabel="Retour aux patients" onBack={() => navigate(createPageUrl('Patients'))}>
        <DuplicateReview />
      </ToolPage>
    );
  }

  if (!patientId) {
    return (
      <Page className="space-y-5">
        <OfflineBanner />
        <PageHeader
          title={showRecalls ? 'Patients à rappeler' : t('patient.allPatients')}
          description={showRecalls || isLoadingList || isListError ? undefined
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
          {canImport && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Autres actions"><Ellipsis /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setShowReceive(true)}><FolderInput /> Ajouter un dossier reçu</DropdownMenuItem>
                <DropdownMenuItem asChild><Link to={createPageUrl('Patients?vue=reprise')}><FileInput /> Reprendre les patients d'un autre logiciel</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </PageHeader>

        {canSeeMedical && (
          <nav aria-label="Liste affichée" className="flex w-fit rounded-full bg-secondary p-1">
            {[['Patients', 'Tous les patients', false], ['Patients?vue=rappels', 'À rappeler', true]].map(([path, label, isRecalls]) => (
              <Link
                key={path} to={createPageUrl(path)} aria-current={showRecalls === isRecalls ? 'page' : undefined}
                className={cn('flex min-h-9 items-center gap-2 rounded-full px-4 font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11', showRecalls === isRecalls && 'bg-card text-foreground shadow-md')}
              >
                {label}
                {isRecalls && recalls.followUps.length > 0 && <span className="tabular rounded-full bg-blush px-2 text-sm text-foreground">{recalls.followUps.length}</span>}
              </Link>
            ))}
          </nav>
        )}

        {showRecalls && canSeeMedical ? <RecallList recalls={recalls} /> : <>
        {canEditMedical && <DuplicateBanner />}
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
          <LoadingRows rows={8} hasTile={false} label="Chargement des patients" className="rounded-3xl border p-3" />
        ) : (
          <>
          {visiblePatients.length === 0 && (
            <EmptyState
              icon={search.trim() ? UserSearch : UsersRound} title={search.trim() ? `Aucun patient ne correspond à « ${search.trim()} »` : 'Aucun patient enregistré'}
              text={search.trim() ? "Essayez la date de naissance, ou créez son dossier." : canImport ? 'Créez un premier dossier, ou reprenez ceux de votre ancien logiciel.' : undefined}
            >
              {canCreatePatient && <Button onClick={() => setShowNewPatientDialog(true)}><UserPlus /> Créer un dossier</Button>}
              {canImport && !search.trim() && <Button asChild variant="outline"><Link to={createPageUrl('Patients?vue=reprise')}><FileInput /> Reprendre mes patients</Link></Button>}
            </EmptyState>
          )}
          {visiblePatients.length > 0 && !isTablet && (
            <PatientRows patients={visiblePatients}>
              {(p) => (canSeeMedical ? <AllergyMark patient={p} records={allergyRecords} isLoading={isLoadingAllergies} /> : <span className="tabular text-muted-foreground">{p.telecom?.find((c) => c.system === 'phone')?.value}</span>)}
            </PatientRows>
          )}
          {visiblePatients.length > 0 && isTablet && (
            <div className="overflow-hidden rounded-3xl border bg-card">
              <Table className="text-base">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-5">Patient</TableHead>
                    <TableHead>Naissance</TableHead>
                    <TableHead className="hidden sm:table-cell">Sexe</TableHead>
                    <TableHead className="hidden md:table-cell">NISS</TableHead>
                    <TableHead className="hidden lg:table-cell">Localité</TableHead>
                    {canSeeMedical ? <TableHead className="pr-5">Allergies</TableHead> : <TableHead className="pr-5">Téléphone</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiblePatients.map((p) => {
                    const name = getName(p);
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
                          {p.birthDate && <span className="text-muted-foreground"> ({ageText(p.birthDate)})</span>}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">{GENDER_LABELS[p.gender]}</TableCell>
                        <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{niss && nissValidator.format(niss, true)}</TableCell>
                        <TableCell className="hidden lg:table-cell">{p.address?.[0]?.city}</TableCell>
                        <TableCell className="max-w-[16rem] break-words pr-5">
                          {canSeeMedical
                            ? <AllergyCell patient={p} records={allergyRecords} isLoading={isLoadingAllergies} />
                            : p.telecom?.find((c) => c.system === 'phone')?.value}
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
        </>}

        <NewPatientDialog
          isOpen={showNewPatientDialog}
          onClose={() => setShowNewPatientDialog(false)}
        />
        {showReceive && <React.Suspense fallback={null}><ReceiveDialog onClose={() => setShowReceive(false)} /></React.Suspense>}
      </Page>
    );
  }

  if (isLoading || mergedInto) {
    return (
      <div key="chargement" className="h-full"><LoadingRecord label={t('patient.loading')} /></div>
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
  const { given = [], family = '' } = getName(patient);
  const initials = [given[0], family].map((word) => word?.trim().charAt(0).toUpperCase()).join('');
  const age = getAge(patient);

  const mainTabs = [
    canSeeMedical && { key: 'dossier', label: t('patient.file'), icon: FolderOpen },
    isNursing && { key: 'soins', label: t('nav.care'), icon: Bandage },
    canSeeMedical && canConsult && { key: 'visite', label: t('patient.visit'), icon: Stethoscope },
    permissions.hasPermission(PERMISSIONS.VIEW_PRESCRIPTIONS) && { key: 'ordonnances', label: t('patient.medications'), icon: Pill },
    canSeeMedical && { key: 'labo', label: t('patient.lab'), icon: FlaskConical, className: isNursing ? 'max-sm:hidden' : undefined },
    canSeeMedical && { key: 'documents', label: t('patient.documents'), icon: FileText, className: 'max-sm:hidden' },
    !canSeeMedical && { key: 'admin', label: t('patient.identity'), icon: IdCard },
    canPrepareConsultation && { key: 'visite', label: t('patient.visit'), icon: Stethoscope },
    canSeeInvoices && { key: 'billing', label: t('nav.billing'), icon: CreditCard, className: cn(canSeeMedical && 'max-sm:hidden') },
  ].filter(Boolean);
  // Ce dont on se sert de temps en temps, et sur téléphone ce qui n'a pas la place.
  const moreTabs = canSeeMedical ? [
    isNursing && { key: 'labo', label: t('patient.lab'), className: 'sm:hidden' },
    { key: 'documents', label: t('patient.documents'), className: 'sm:hidden' },
    canSeeInvoices && { key: 'billing', label: t('nav.billing'), className: 'sm:hidden' },
    !isNursing && (members.some(isNurse) || activeTab === 'soins') && { key: 'soins', label: t('patient.care') },
    { key: 'admin', label: t('patient.identity') },
    { key: 'antecedents', label: t('patient.background') },
    { key: 'suivi', label: t('patient.goals') },
    canEditMedical && { key: 'messages', label: t('patient.messages') },
    { key: 'history', label: t('patient.history') },
    canEditMedical && { key: 'secure-files', label: t('patient.secureFiles') },
    canEditMedical && { key: 'protocoles', label: t('patient.protocols') },
    canEditMedical && { key: 'hubs', label: t('patient.hubs') },
  ].filter(Boolean) : [];

  // Onglet non autorisé pour ce rôle : on affiche le premier disponible.
  const currentTab = [...mainTabs, ...moreTabs].some((tab) => tab.key === activeTab) ? activeTab : mainTabs[0].key;
  const isMain = mainTabs.some((tab) => tab.key === currentTab);
  const openMore = !isMain && moreTabs.find((tab) => tab.key === currentTab);
  // Sur téléphone, Documents et Facturation se trouvent dans ce menu.
  const isInPhoneMenu = isMain && moreTabs.some((tab) => tab.key === currentTab);
  const recordMode = canSeeMedical ? RECORD_TABS[currentTab] : undefined;

  const renderContent = () => {
    switch (currentTab) {
      case 'visite': return <PreparedVisits patient={patient} currentUser={currentUser} appointmentId={visitFor} onDirtyChange={noteUnsaved} />;
      case 'soins': return <CaresTab patient={patient} user={currentUser} isShared={isShared} onDirtyChange={noteUnsaved} />;
      case 'antecedents': return (
        <div className="space-y-8">
          {isNursing && addAllergy && <AllergyForm patient={patient} onClose={() => setAddAllergy(false)} />}
          <MedicalHistoryPanel patientId={patient.id} recordHolder={patient.created_by} addAllergy={canEditMedical && addAllergy} onAddAllergyDone={() => setAddAllergy(false)} />
          <VaccinationsPanel patient={patient} onAdd={isNursing ? () => openTab('soins') : canEditMedical ? () => setShowQuickVaccination(true) : undefined} />
        </div>
      );
      case 'ordonnances': return (
        <MedicationsTab
          patient={patient} safetyData={safetyData} canSeeMedical={canSeeMedical} canPrescribe={canPrescribe} onDirtyChange={noteMedication}
          writing={canPrescribe && (isVisitBusy ? <DuringVisit look="ordonnance" text="L'ordonnance se fait dans la consultation en cours." onOpen={() => openTab('visite')} /> : (
            <QuickPrescription
              key={prescription.id} isInPage patient={patient} initialMedications={prescription.medications} onDirtyChange={noteUnsaved}
              onClose={() => setPrescription(({ id }) => ({ id: id + 1, medications: [] }))}
            />
          ))}
        />
      );
      case 'history': return <MedicalHistory patient={patient} onOpenConsultations={() => openTab('dossier')} />;
      case 'secure-files': return <SecureDocuments patient={patient} />;
      case 'billing': return (
        <FacturationTab
          patient={patient}
          writing={canBill && (isVisitBusy ? <DuringVisit look="facture" text="L'attestation de la visite se prépare dans la consultation en cours." onOpen={() => openTab('visite')} />
            : <QuickBilling key={billedVisit?.id || billingDoctor} patient={patient} doctorEmail={billingDoctor} visit={billedVisit} onDirtyChange={noteUnsaved} />)}
        />
      );
      case 'messages': return <PatientChatPanel patient={patient} currentUser={currentUser} canWrite={canConsult} onDirtyChange={noteUnsaved} />;
      case 'protocoles': return <ProtocolesTab patient={patient} />;
      case 'hubs': return <HubsTab patient={patient} onOpenSumehr={() => setShowSumehrEditor(true)} />;
      case 'suivi': return (
        <div className="space-y-6">
          <MeasuresPanel patient={patient} />
          {age !== null && age < 18 && <PediatricGrowthCharts patient={patient} />}
          <TherapeuticGoalsPanel patient={patient} />
          <CareGoalsPanel patientId={patient.id} />
          <FollowUpDashboard patient={patient} />
        </div>
      );
      case 'admin': return <FicheAdministrativeTab patient={patient} startEditing={editIdentity} onStarted={endEditRequest} onDirtyChange={noteUnsaved} />;
      default: return null;
    }
  };

  const hasActions = canSeeMedical || canPrepareVisit;
  const canAskPrescription = canPrepareConsultation || (isNursing && isShared);
  const changeIdentity = async () => { if (await openTab('admin')) setEditIdentity(true); };
  const niss = getNISS(patient);
  const identity = [
    ageText(patient.birthDate),
    { male: 'homme', female: 'femme' }[patient.gender],
    patient.birthDate && `né${patient.gender === 'female' ? 'e' : patient.gender === 'male' ? '' : '(e)'} le ${patient.birthDate.slice(0, 10).split('-').reverse().join('/')}`,
  ].filter(Boolean).join(', ');

  return (
    <div key="dossier" data-full className="flex flex-col duration-200 animate-in fade-in md:h-full">
      {/* L'en-tête et le dossier réservent la même place à la barre de défilement : leurs bords restent alignés. */}
      <header className={cn('shrink-0 md:overflow-hidden', EVEN_GUTTER)}><Page className="pb-3"><div className="space-y-3 rounded-3xl bg-gradient-to-r from-purple-100 via-accent to-yellow-50 p-3 max-sm:space-y-2 max-sm:p-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:gap-y-1">
          <Button variant="ghost" size="icon" asChild className="-mr-2 text-muted-foreground hover:bg-card/70">
            <Link to={createPageUrl('Patients')} aria-label="Retour à la liste des patients"><ArrowLeft /></Link>
          </Button>
          <span aria-hidden="true" translate="no" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-card text-lg font-semibold max-sm:hidden">{initials}</span>
          <div className="min-w-0 max-sm:flex-1 max-sm:pl-1">
            <h1 className="min-w-0 text-2xl font-semibold leading-tight [overflow-wrap:anywhere] max-sm:text-xl max-sm:leading-tight">{fullName}</h1>
            <p className="tabular text-sm text-muted-foreground">
              {identity}
              {/* Sur téléphone, le numéro se lit dans l'onglet Identité. */}
              {niss && <span className="max-sm:hidden">{identity && ', '}<span className="whitespace-nowrap">NISS {nissValidator.format(niss, true)}</span></span>}
            </p>
          </div>
          {canEditPatient && currentTab !== 'admin' && (
            <Button variant="ghost" size="icon" className={cn('-ml-1 text-muted-foreground hover:bg-card/70 [&_svg]:size-5', hasActions && 'max-sm:hidden')} aria-label="Modifier la fiche" onClick={changeIdentity}>
              <Pencil />
            </Button>
          )}
          {canSeeMedical && <AllergyPill info={allergyInfo} className={cn('w-fit max-sm:order-last max-sm:w-full max-sm:rounded-xl', allergyInfo.status === 'known' && 'max-sm:flex-nowrap max-sm:justify-between max-sm:py-0.5 max-sm:[&>p]:flex-1')}>
            {canEditMedical && allergyInfo.status === 'unknown' && (
              <Button size="sm" variant="outline" onClick={handleConfirmNoAllergy} disabled={noAllergyMutation.isPending}>Aucune allergie connue</Button>
            )}
            {(canEditMedical || (isNursing && isShared)) && allergyInfo.status !== 'loading' && (
              <Button
                size="sm" variant={allergyInfo.status === 'known' ? 'ghost' : 'outline'}
                className={cn(allergyInfo.status === 'known' && '-my-1 -mr-2 text-white hover:bg-papier/15 hover:text-white')}
                onClick={async () => { if (await openTab('antecedents')) setAddAllergy(true); }}
              >
                <Plus /> <span className={cn(allergyInfo.status === 'known' && 'max-sm:sr-only')}>Allergie</span>
              </Button>
            )}
          </AllergyPill>}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <VisitDates patientId={patient.id} hasVisits={canSeeMedical} className="mr-3 flex gap-6 text-sm max-xl:hidden" />
            {canAskPrescription && (
              <Button variant="outline" className={cn(hasActions && 'max-sm:hidden')} onClick={() => setShowAskPrescription(true)}><Pill /> Demande d&apos;ordonnance</Button>
            )}
            {hasActions && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="Autres actions"><Ellipsis /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canAskPrescription && <DropdownMenuItem className="sm:hidden" onSelect={() => setShowAskPrescription(true)}><Pill /> Demande d&apos;ordonnance</DropdownMenuItem>}
                  {canEditPatient && currentTab !== 'admin' && <DropdownMenuItem className="sm:hidden" onSelect={changeIdentity}><Pencil /> Modifier la fiche</DropdownMenuItem>}
                  {canPrepareVisit && <DropdownMenuItem asChild><Link to={createPageUrl(`Agenda?patient=${patient.id}`)}><CalendarPlus /> Rendez-vous</Link></DropdownMenuItem>}
                  {canEditMedical && <DropdownMenuItem onSelect={() => setShowQuickVaccination(true)}><Syringe /> Vaccin</DropdownMenuItem>}
                  {canEditMedical && <DropdownMenuItem onSelect={() => setShowDocumentGenerator(true)}><FileText /> Certificat ou document</DropdownMenuItem>}
                  {canPrepareVisit && <DropdownMenuItem onSelect={() => setShowQuestionnaire(true)}><ClipboardList /> Questionnaire avant la visite</DropdownMenuItem>}
                  {canEditMedical && <DropdownMenuItem onSelect={() => setShowReceive(true)}><FolderInput /> Ajouter un dossier reçu</DropdownMenuItem>}
                  {canExportRecord && <DropdownMenuItem onSelect={() => setShowExport(true)}><FolderOutput /> Exporter le dossier</DropdownMenuItem>}
                  {canEditMedical && <DropdownMenuItem onSelect={() => setShowMerge(true)}><Combine /> Fusionner avec un autre dossier</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {patient.processing_restricted && (
          <p role="status" className="rounded-2xl bg-orange-100 px-4 py-2.5 font-medium text-orange-900">
            Traitement limité à la demande du patient : ce dossier sert aux soins uniquement. Aucun e-mail, aucune IA, aucune statistique.
          </p>
        )}

        {canEditMedical && <DuplicateNotice key={patient.id} patient={patient} isChoosing={showMerge} onClose={() => setShowMerge(false)} />}

        {mainTabs.length + moreTabs.length > 1 && <nav aria-label="Dossier du patient" className="flex flex-wrap gap-1.5 max-sm:gap-0.5">
          {mainTabs.map(({ key, label, icon: Icon, className }) => (
            <Button
              key={key} variant={currentTab === key ? 'default' : 'secondary'} className={cn('px-4', PHONE_TAB, currentTab !== key && 'bg-card/80 hover:bg-card', className)}
              aria-current={currentTab === key ? 'page' : undefined} onClick={() => openTab(key)}
            >
              <Icon className="sm:max-lg:hidden" /> {label}
              {key === 'visite' && isVisitBusy && currentTab !== 'visite' && <span className="h-2.5 w-2.5 rounded-full bg-primary max-sm:absolute max-sm:right-1.5 max-sm:top-1.5"><span className="sr-only">en cours</span></span>}
            </Button>
          ))}
          {moreTabs.length > 0 && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant={openMore ? 'default' : 'secondary'} className={cn(PHONE_TAB, !openMore && 'bg-card/80 hover:bg-card', isInPhoneMenu && 'max-sm:bg-primary max-sm:text-primary-foreground max-sm:hover:bg-primary/90')}>
                <Ellipsis className="sm:hidden" /> {openMore ? openMore.label : t('nav.more')} <ChevronDown className="max-sm:hidden" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {moreTabs.map(({ key, label, className }) => <DropdownMenuItem key={key} className={className} onSelect={() => openTab(key)}>{label}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>}
        </nav>}
      </div></Page></header>

      {/* Sur téléphone, une fiche arrive de la droite : elle ne doit pas élargir la page. */}
      <div className={cn('min-w-0 flex-1 max-md:overflow-x-clip md:min-h-0 md:overflow-y-auto', EVEN_GUTTER)}><Page className={cn((recordMode || FULL_TABS.includes(currentTab)) && 'pb-4 pt-0', recordMode && 'md:h-full', FULL_TABS.includes(currentTab) && 'lg:h-full')}>
        {/* Tout l'état d'un dossier disparaît avec lui : une consultation ouverte ne doit
            jamais se retrouver sous le nom du patient suivant. */}
        <React.Fragment key={patient.id}>
          {canSeeMedical && (
            <PatientRecord
              onPrepare={canConsult ? prepareVisit : undefined}
              patient={patient} mode={recordMode || 'read'} isHidden={!recordMode} safetyData={safetyData} allergyInfo={allergyInfo} currentUser={currentUser} canEdit={canEditMedical}
              onOpenTab={openTab} onUnsaved={noteUnsaved} onRenew={canPrescribe ? renew : undefined} onResume={canConsult ? resumeConsultation : undefined}
              onAskAi={features.ai_text_enabled ? () => openPanel('assistant') : undefined}
              writing={consultation?.patientId === patient.id && (
                <ConsultationWorkflow
                  patient={patient} resume={consultation.resume} onBusyChange={setIsVisitBusy} controls={visit}
                  onClose={() => { setConsultation(null); setActiveTab('dossier'); }}
                />
              )}
            />
          )}
          {!recordMode && <div key={currentTab} className={cn('duration-200 animate-in fade-in slide-in-from-bottom-1', FULL_TABS.includes(currentTab) && 'lg:h-full')}>{renderContent()}</div>}
        </React.Fragment>
      </Page></div>

      {/* Modals */}
      {showAskPrescription && <AskPrescription patient={patient} onClose={() => setShowAskPrescription(false)} />}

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

      {(showReceive || showExport) && (
        <React.Suspense fallback={null}>
          {showReceive && <ReceiveDialog patient={patient} onClose={() => setShowReceive(false)} />}
          {showExport && <ExportDialog patient={patient} onClose={() => setShowExport(false)} />}
        </React.Suspense>
      )}

      {showQuestionnaire && <QuestionnaireDialog patient={{ id: patient.id, name: fullName }} onClose={() => setShowQuestionnaire(false)} />}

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