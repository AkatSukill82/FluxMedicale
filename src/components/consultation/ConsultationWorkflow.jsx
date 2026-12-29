import React, { useState, useEffect, useRef } from 'react';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ask } from '@/components/ask';
import {
  BookOpen, CalendarPlus, Camera, Check, ClipboardList, Ellipsis, FileText, LogOut, Loader2, Pencil, PenLine, Pill, Receipt,
  Send, Shield, Sparkles, Syringe, TestTubes, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import ActionTile from '../ActionTile';
import { generateStructuredComm } from '../facturation/PayconiqQR';
import VitalSignsInput from './VitalSignsInput';
import VoicePanel from './VoicePanel';
import DrawingsSection from '../drawings/DrawingsSection';
import { drawingsToKeep, withoutLegends } from '../drawings/drawing';
import ImageAttachments from './ImageAttachments';
import ConsultationTemplates from './ConsultationTemplates';
import ConsultationReportGenerator from './ConsultationReportGenerator';
import AIConsultationAssistant from './AIConsultationAssistant';
import ProtocolSelector from '../protocols/ProtocolSelector';
import ProtocolViewer from '../protocols/ProtocolViewer';
import ChapterIVRequestForm from '../chapterIV/ChapterIVRequestForm';
import QuickVaccination from '../vaccinations/QuickVaccination';
import QuestionnaireCard from '../questionnaire/QuestionnaireCard';
import { PERMISSIONS, usePermissions } from '../auth/RBACGuard';
import BillingSection, { PAYMENT_METHODS } from './BillingSection';
import CarePlanSection, { PLAN_FIELDS } from './CarePlanSections';
import { addDrug, addDrugs } from '../medications/medicationList';
import CodingFields from './CodingFields';
import useConsultationDraft from './useConsultationDraft';
import DraftRecoveryBanner from './DraftRecoveryBanner';
import ConsultationSaved from './ConsultationSaved';
import { BilledAs, billedFields, useBilledAs } from '../internship/billedAs';
import { useUsualBilling } from './usualBilling';
import { aiMention } from '@/components/ai/AiGate';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { isSimulated } from '@/lib/integrationStatus';
import { withPictures } from '@/lib/paperPictures';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { isSessionOver } from '@/lib/sessionPurge';
import { formatDate } from '../prescriptions/drugSafety';
import { followRenewals } from '../prescriptions/prescriptionService';
import { confirmPrescriptionSafety, usePrescriptionSafety } from '../prescriptions/usePatientSafetyData';
import { defaultInvoiceType, formatCents as formatAmount, generateInvoiceNumber } from '../facturation/invoiceUtils';
import { buildCertificatePdf, CERTIFICATE_LABELS } from './certificatePdf';
import { followAppointment } from './appointmentStatus';
import { reasonOf } from './appointments';
import { nextGap, templateGaps } from './templateGaps';
import { keepRecord } from './keepRecord';
import {
  addText,
  consultationPayload,
  followUpTasks,
  invoiceTotals,
  lineAmount,
  prescriptionMedications,
  vitalSignsPayload,
  vitalsText,
} from './consultationPayload';

/**
 * Ce que le médecin peut ajouter à la note, dans l'ordre où cela s'affiche. Rien n'est
 * ouvert d'office. `action` ouvre une fenêtre au lieu d'une partie de la page. Les constantes
 * sont déjà dans la note.
 */
const ADDITIONS = [
  { id: 'medications', label: 'Ordonnance', icon: Pill },
  { id: 'chapter4', label: 'Chapitre IV', icon: Shield, action: true },
  { id: 'certificates', label: 'Certificat', icon: FileText },
  { id: 'lab_orders', label: 'Examens', icon: TestTubes },
  { id: 'referral', label: 'Renvoi', icon: Send },
  { id: 'followup', label: 'Suivi', icon: CalendarPlus },
  { id: 'photos', label: 'Photo', icon: Camera },
  { id: 'drawings', label: 'Dessin', icon: PenLine },
  { id: 'vaccine', label: 'Vaccin', icon: Syringe, action: true },
];

/** Champ, titre, exemple et hauteur de départ. */
const NOTE_FIELDS = [
  ['motif', 'Motif', 'Ce qui amène le patient', 1],
  ['anamnese', 'Anamnèse', 'Histoire de la maladie, antécédents utiles', 3],
  ['examen_clinique', 'Examen clinique', 'Ce que vous avez constaté', 2],
  ['diagnostic', 'Diagnostic', 'Diagnostic posé', 1],
  ['traitement', 'Traitement et conseils', 'Conduite à tenir, conseils remis au patient', 2],
];

/** Copie du brouillon dans le dossier : celle du poste disparaît à la déconnexion. */
const SERVER_DRAFT_DELAY_MS = 15_000;
/** Sans pause dans la saisie, la copie se fait quand même. */
const SERVER_DRAFT_MAX_MS = 60_000;

/** Saisie complète d'un brouillon du dossier ; null si elle manque (anciens brouillons) ou est illisible. */
const fullDraftOf = (consultation) => {
  if (consultation?.statut !== 'Brouillon' || !consultation.draft_data) return null;
  try {
    return JSON.parse(consultation.draft_data);
  } catch {
    return null;
  }
};

/** Marque d'une copie du brouillon, pour reconnaître une copie faite ailleurs. */
const newRevision = () => crypto.randomUUID();

const writtenText = (consultation) => JSON.stringify(
  ['motif', 'anamnese', 'examen_clinique', 'diagnostic', 'prescriptions'].map((field) => consultation[field] || ''),
);

const INCOMPLETE_TOAST = 'consultation-incomplete';

const CONFLICTS = {
  terminee: 'Cette consultation a été terminée sur un autre appareil.',
  modifiee: 'Ce brouillon a été modifié ailleurs entre-temps.',
  changee: 'Cette consultation a été modifiée sur un autre appareil.',
};

/** Constantes toujours visibles dans la note ; les autres s'ajoutent d'un geste. */
const MAIN_VITALS = ['systolic', 'diastolic', 'heart_rate', 'weight'];
const hasOtherVitals = (vitals) => Object.entries(vitals).some(([key, value]) => !['own', 'own_values'].includes(key) && !MAIN_VITALS.includes(key)
  && (value && typeof value === 'object' ? Object.values(value).some(Boolean) : value !== '' && value !== undefined && value !== null));

/** Jour de la visite (AAAA-MM-JJ) : aujourd'hui tant que rien n'est enregistré. */
const visitDayOf = ({ at }) => format(at ? new Date(at) : new Date(), 'yyyy-MM-dd');

/**
 * La consultation, écrite dans la page du patient, à côté de son dossier. Une autre consultation
 * repart d'une saisie vide : elle est remontée, jamais remplie avec les données de la précédente.
 *
 * @param {object} [resume]  consultation du dossier à reprendre (brouillon, ou du jour)
 * @param {(isBusy: boolean) => void} onBusyChange  quelque chose est écrit et pas encore terminé
 * @param {{ current: object }} controls  reçoit `renew(médicaments)`, `prepare({ medications })` et `consultationId()`
 */
export default function ConsultationWorkflow(props) {
  return <ConsultationPane key={`${props.patient?.id}-${props.resume?.id}`} {...props} />;
}

function ConsultationPane({ patient, onClose, resume, onBusyChange, controls }) {
  const queryClient = useQueryClient();
  const [openSections, setOpenSections] = useState([]); // parties ouvertes, même encore vides
  const [goTo, setGoTo] = useState(null); // partie à montrer : { id }, un nouvel objet à chaque demande
  const [isBillingOpen, setIsBillingOpen] = useState(false);
  const [chapterIV, setChapterIV] = useState(null); // { medication } : demande en cours
  const [showVaccine, setShowVaccine] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [finished, setFinished] = useState(null); // ce qui a été créé, une fois tout enregistré
  const [keptAt, setKeptAt] = useState(null); // heure de la dernière copie dans le dossier
  const [conflict, setConflict] = useState(null); // clé de CONFLICTS
  const [isAddingPhoto, setIsAddingPhoto] = useState(false);
  // Brouillon du dossier, peut-être commencé sur un autre appareil.
  const [fullDraft] = useState(() => fullDraftOf(resume));
  
  // Données de la consultation
  // Format SOAP (Subjectif / Objectif / Assessment / Plan)
  // Standard international de documentation médicale
  const [consultationData, setConsultationData] = useState({
    // S — Subjectif : ce que dit le patient
    motif: resume?.motif || '',
    icpc2_code: '',
    icpc2_label: '',
    anamnese: resume?.anamnese || '', // Histoire de la maladie actuelle
    antecedents_pertinents: '', // Antécédents pertinents pour cette consultation
    // O — Objectif : ce que le médecin observe/mesure
    // La légende des dessins y est écrite à l'enregistrement : elle revient avec eux.
    examen_clinique: withoutLegends(resume?.examen_clinique, resume?.dessins),
    // A — Assessment : évaluation diagnostique
    diagnostic: resume?.diagnostic || '', // Diagnostic principal (CIM-10 ou texte libre)
    diagnostic_differentiel: '', // Diagnostics alternatifs envisagés
    // P — Plan : ce que le médecin décide
    traitement: resume?.prescriptions || '', // Traitement et conseils
    non_drug_treatment: '', // Traitements non médicamenteux
    suivi: '',              // Consignes de suivi / retour si aggravation
    arrêt_travail_jours: 0, // 0 = pas d'arrêt de travail
    notes: '',
  });

  const [vitalSigns, setVitalSigns] = useState({});
  const [diagnosisCodes, setDiagnosisCodes] = useState([]);
  const [attachedImages, setAttachedImages] = useState(
    () => (resume?.fichiers_joints || []).map((url, i) => ({ id: url, url, name: `Photo ${i + 1}` })),
  );
  const [drawings, setDrawings] = useState(() => resume?.dessins || []);
  const [showTemplates, setShowTemplates] = useState(false);
  const [isVoiceBusy, setIsVoiceBusy] = useState(false); // voix, ou texte entendu pas encore ajouté
  const [showReportGenerator, setShowReportGenerator] = useState(false);
  const [showAIAssistant, setShowAIAssistant] = useState(false);
  const [showProtocols, setShowProtocols] = useState(false);
  const [activeProtocol, setActiveProtocol] = useState(null);
  
  const [selectedMedications, setSelectedMedications] = useState([]);
  const [carePlanData, setCarePlanData] = useState({
    non_drug_treatment: '',
    lab_orders: '',
    lab_clinical_info: '',
    lab_check_date: '',
    certificate_type: '',
    cert_start_date: '',
    cert_end_date: '',
    cert_outings: '',
    certificate_notes: '',
    followup_delay: '',
    followup_notes: '',
    referral_specialty: '',
    referral_notes: '',
    referral_check_date: ''
  });
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [isConventionne, setIsConventionne] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [invoiceType, setInvoiceType] = useState(() => defaultInvoiceType());
  const [paymentReference, setPaymentReference] = useState(() => Date.now().toString().slice(-10));

  const { features } = useCabinetFeatures();
  const prescriptionSafety = usePrescriptionSafety(patient, selectedMedications);

  // Enregistrements déjà créés. Si une étape échoue, le nouvel essai reprend où
  // il s'est arrêté au lieu de créer une seconde consultation.
  const saved = useRef({
    ref: newRevision(), // retrouve une création dont la réponse s'est perdue
    records: {}, // tenus par keepRecord
    // Textes que le dossier peut contenir de notre fait : un autre vient d'ailleurs.
    known: resume && resume.statut !== 'Brouillon' ? [writtenText(resume)] : [],
    // Copies du brouillon faites ou relues ici ; la dernière servira à la prochaine copie.
    revisions: [fullDraft?.revision, newRevision()].filter(Boolean),
    ...(resume && {
      consultationId: resume.id,
      at: resume.date_consultation,
      complete: resume.statut !== 'Brouillon',
    }),
  });

  const { hasDraft, draftData, saveDraft, flushDraft, linkDraft, clearDraft, acceptDraft } = useConsultationDraft(patient?.id);

  const applySnapshot = (kept) => {
    if (kept.consultationData) setConsultationData(kept.consultationData);
    if (kept.vitalSigns) setVitalSigns(kept.vitalSigns);
    if (kept.diagnosisCodes) setDiagnosisCodes(kept.diagnosisCodes);
    if (kept.selectedMedications) setSelectedMedications(kept.selectedMedications);
    if (kept.carePlanData) {
      // L'ancienne rubrique « traitement non médicamenteux » a rejoint le texte libre.
      const advice = kept.carePlanData.non_drug_treatment;
      setCarePlanData({ ...kept.carePlanData, non_drug_treatment: '' });
      if (advice) setConsultationData((prev) => ({ ...prev, traitement: addText(prev.traitement, advice) }));
    }
    if (kept.selectedCodes) setSelectedCodes(kept.selectedCodes);
    if (kept.attachedImages) setAttachedImages(kept.attachedImages);
    if (kept.drawings) setDrawings(kept.drawings);
    if (typeof kept.isConventionne === 'boolean') setIsConventionne(kept.isConventionne);
    if (kept.paymentMethod) setPaymentMethod(kept.paymentMethod);
    if (kept.invoiceType) setInvoiceType(kept.invoiceType);
    if (kept.paymentReference) setPaymentReference(kept.paymentReference);
    if (kept.openSections) setOpenSections(kept.openSections);
  };

  /**
   * La consultation a-t-elle changé dans le dossier depuis notre dernière copie ? Sans
   * ce contrôle, une fenêtre restée ouverte ailleurs remplaçait la version terminée ou complétée.
   */
  const findConflict = async () => {
    const done = saved.current;
    if (!done.consultationId && done.tried) {
      const [earlier] = await base44.entities.Consultation.filter({ creation_ref: done.ref });
      if (earlier) done.consultationId = earlier.id;
    }
    if (!done.consultationId) return null;
    const [current] = await base44.entities.Consultation.filter({ id: done.consultationId });
    if (!current) {
      if (done.complete) return 'changee';
      // Brouillon effacé du dossier : la prochaine copie en crée un autre.
      delete done.consultationId;
      return null;
    }
    if (current.statut !== 'Brouillon') {
      // Un texte connu : notre propre fin de consultation est arrivée, même si sa réponse s'est perdue.
      if (!done.known.includes(writtenText(current))) return done.complete ? 'changee' : 'terminee';
      done.complete = true;
      return null;
    }
    const revision = fullDraftOf(current)?.revision;
    // Préparée par le secrétariat, qui vient de la corriger pendant que cet écran la montrait.
    if (!revision && resume?.id === current.id && writtenText(current) !== writtenText(resume)) return 'modifiee';
    return revision && !done.revisions.includes(revision) ? 'modifiee' : null;
  };

  const restoreDraft = () => {
    applySnapshot(draftData);
    // Celui du brouillon seul : mêlé à celui de la consultation ouverte dans cette fenêtre,
    // le texte de l'une remplaçait l'autre dans le dossier.
    saved.current = {
      ref: newRevision(), records: {}, known: [], revisions: [newRevision()], ...draftData.saved, tried: true,
    };
    restored.current = true;
    acceptDraft();
    toast.success('Consultation reprise');
    findConflict().then(setConflict).catch((error) => console.warn('Dossier non relu :', error));
  };

  const [proposedReason, setProposedReason] = useState('');
  // Le patient noté arrivé quitte la salle d'attente dès que sa consultation s'ouvre, et le motif
  // de son rendez-vous est déjà écrit.
  useEffect(() => {
    if (resume || !patient?.id) return;
    const day = format(new Date(), 'yyyy-MM-dd');
    const start = async () => {
      const doctor = await base44.auth.me();
      const found = await base44.entities.RendezVous.filter({ patient_id: patient.id, date: day }, 'heure_debut', 20);
      const reason = reasonOf(found, doctor.email);
      setProposedReason(reason);
      setConsultationData((prev) => ({ ...prev, motif: prev.motif || reason }));
      const moved = await followAppointment({ patientId: patient.id, day, doctorEmail: doctor.email, statut: 'En cours', found });
      if (moved) queryClient.invalidateQueries({ queryKey: ['agendaData'] });
    };
    start().catch(() => {}); // hors ligne : le statut se corrige depuis l'agenda
  }, [patient?.id]);

  // La fenêtre précédente finissait encore sa copie : le brouillon repris s'y rattache,
  // sinon il créerait une seconde consultation.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current && draftData?.saved?.consultationId && !saved.current.consultationId) {
      saved.current = { ...saved.current, ...draftData.saved };
    }
  }, [draftData]);

  const [proposedBilling, setProposedBilling] = useState(null);
  const written = JSON.stringify([
    consultationData, vitalSigns, diagnosisCodes, selectedMedications, carePlanData, selectedCodes, attachedImages, drawingsToKeep(drawings),
  ]);
  const [opened, setOpened] = useState(written);
  // Un brouillon rouvert sert de point de départ : sans changement, il n'est pas réécrit.
  const isReopening = useRef(false);
  useEffect(() => {
    if (!isReopening.current) return;
    isReopening.current = false;
    setOpened(written);
  });
  useEffect(() => {
    if (!fullDraft) return;
    isReopening.current = true;
    applySnapshot(fullDraft);
  }, [fullDraft]);
  // La prestation proposée d'office n'est pas une saisie : seule, elle ne fait pas un brouillon.
  const isBillingProposed = proposedBilling !== null && JSON.stringify(selectedCodes) === proposedBilling;
  // Une consultation ouverte puis refermée telle quelle ne laisse pas de brouillon.
  // Le motif repris du rendez-vous non plus.
  const typed = { ...consultationData, motif: consultationData.motif === proposedReason ? '' : consultationData.motif };
  const hasContent = written !== opened && ([...Object.values(typed), ...Object.values(carePlanData), ...Object.values(vitalSigns), ...Object.values(vitalSigns.own || {})]
    .some((value) => (typeof value === 'string' ? value.trim() !== '' : typeof value === 'number' && value > 0))
    || [diagnosisCodes, selectedMedications, isBillingProposed ? [] : selectedCodes, attachedImages, drawingsToKeep(drawings)].some((list) => list.length > 0));

  const snapshot = () => ({
    consultationData,
    vitalSigns,
    diagnosisCodes,
    selectedMedications,
    carePlanData,
    selectedCodes,
    attachedImages,
    drawings,
    isConventionne,
    paymentMethod,
    invoiceType,
    paymentReference,
    openSections,
    saved: saved.current,
  });

  // Une écriture à la fois : deux créations en parallèle donneraient deux consultations.
  const writing = useRef(Promise.resolve());
  const writeConsultation = (draft) => {
    const write = async () => {
      const done = saved.current;
      const found = await findConflict();
      if (found) {
        setConflict(found);
        queryClient.invalidateQueries({ queryKey: ['consultations'] });
        throw new Error(CONFLICTS[found]);
      }
      const doctor = await base44.auth.me();
      // Une consultation terminée ne redevient pas un brouillon.
      if (draft && done.complete) return doctor;
      done.at ??= new Date().toISOString();
      const consultation = consultationPayload({
        data: consultationData,
        diagnosisCodes,
        images: attachedImages,
        drawings,
        medications: selectedMedications,
        carePlan: { ...carePlanData, cert_start_date: carePlanData.cert_start_date || visitDayOf(done) },
        vitals: vitalSigns,
        billingCodes: selectedCodes,
        patientId: patient.id,
        doctorEmail: doctor.email,
        at: done.at,
        draft,
      });
      // Le texte suffit à relire ; ceci permet de reprendre la saisie, ordonnance comprise.
      consultation.draft_data = draft ? JSON.stringify({ ...snapshot(), revision: done.revisions.at(-1) }) : '';
      if (!draft) done.known = [...done.known.slice(-3), writtenText(consultation)];
      const isNew = !done.consultationId;
      done.tried = true;
      // Noté sur le poste avant l'écriture : la page peut se fermer sans recevoir la réponse.
      linkDraft(done);
      if (isNew) {
        done.consultationId = (await base44.entities.Consultation.create({ ...consultation, creation_ref: done.ref })).id;
      } else {
        // Le patient et l'auteur sont verrouillés dès la création.
        const { patient_id: _patient, medecin_email: _author, ...changes } = consultation;
        await base44.entities.Consultation.update(done.consultationId, changes);
      }
      if (draft) done.revisions = [...done.revisions.slice(-3), newRevision()];
      return doctor;
    };
    writing.current = writing.current.catch(() => {}).then(write);
    return writing.current;
  };

  const unsavedSince = useRef(null); // première saisie qui n'est pas encore dans le dossier

  /** Copie la saisie dans le dossier, en brouillon. Renvoie false si elle n'existe que sur ce poste. */
  const keepInRecord = async () => {
    // Une consultation déjà terminée ne redevient pas un brouillon.
    if (saved.current.complete) return false;
    unsavedSince.current = null;
    try {
      await writeConsultation(true);
      if (saved.current.complete) return false;
      linkDraft(saved.current, unsavedSince.current === null);
      setKeptAt(new Date());
      return true;
    } catch (error) {
      console.warn('Brouillon non copié dans le dossier :', error);
      unsavedSince.current = Date.now();
      return false;
    }
  };

  // Chaque saisie est gardée sur le poste, puis dans le dossier après une courte pause.
  useEffect(() => {
    if (finished || isSaving || hasDraft || conflict || !hasContent) return undefined;
    saveDraft(snapshot());
    unsavedSince.current ??= Date.now();
    const wait = Math.min(SERVER_DRAFT_DELAY_MS, unsavedSince.current + SERVER_DRAFT_MAX_MS - Date.now());
    const timer = setTimeout(keepInRecord, Math.max(0, wait));
    return () => clearTimeout(timer);
  }, [consultationData, vitalSigns, diagnosisCodes, selectedMedications, carePlanData, selectedCodes, attachedImages, drawings,
    isConventionne, paymentMethod, invoiceType, openSections, finished, isSaving, hasDraft, conflict, hasContent, saveDraft]);

  /** Met tout de suite la saisie à l'abri. Renvoie null s'il n'y a rien de nouveau à garder. */
  const keepNow = () => {
    if (finished || isSaving || hasDraft || conflict || !hasContent || !unsavedSince.current || isSessionOver()) return null;
    saveDraft(snapshot());
    flushDraft();
    return keepInRecord();
  };

  const announceKept = (kept) => {
    if (kept) {
      queryClient.invalidateQueries({ queryKey: ['consultations'] });
      toast.success('Brouillon gardé dans le dossier');
    } else {
      toast.warning('Saisie gardée sur cet appareil seulement', {
        description: 'Rouvrez la consultation pour l\'enregistrer. Elle s\'efface à la déconnexion.',
      });
    }
  };

  // Autre patient, autre page, tablette mise en veille : la saisie disparaît sans passer par handleClose.
  const leave = useRef(null);
  const closed = useRef(false);
  useEffect(() => {
    leave.current = keepNow;
  });
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') leave.current();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      if (!closed.current) leave.current()?.then(announceKept);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = async () => {
    if (conflict) {
      if (hasContent && !await ask({
        title: 'Fermer sans garder cette saisie ?',
        text: "Ce qui est écrit ici ne sera pas gardé. Copiez d'abord ce qui manque dans le dossier.",
        confirm: 'Fermer',
        danger: true,
      })) return;
      closed.current = true;
      clearDraft();
      queryClient.invalidateQueries({ queryKey: ['consultations'] });
      onClose();
      return;
    }
    closed.current = true;
    onClose();
    if (finished || hasDraft || !hasContent) return;
    // Rien de nouveau depuis la dernière copie : elle est déjà dans le dossier.
    Promise.resolve(keepNow() ?? true).then(announceKept);
  };

  // Pendant la question, la photo peut arriver ou un conflit apparaître : la fermeture
  // part toujours de la saisie la plus récente.
  const latestClose = useRef(null);
  useEffect(() => {
    latestClose.current = close;
  });
  /** Une voix en cours, ou un texte pas encore relu, se perd en quittant la consultation. */
  const canLeaveVoice = async () => !isVoiceBusy || ask({
    title: 'Continuer sans la voix ?',
    text: "L'enregistrement, ou le texte pas encore ajouté, sera jeté.",
    confirm: 'Continuer sans',
    danger: true,
  });
  const handleClose = async () => {
    if (!await canLeaveVoice()) return;
    if (isAddingPhoto && !await ask({
      title: 'Fermer sans la photo ?',
      text: "Elle est encore en cours d'ajout.",
      confirm: 'Fermer sans elle',
    })) return;
    latestClose.current();
  };

  // Charger les infos du médecin pour savoir s'il est conventionné
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  // Mettre à jour le statut conventionné basé sur le profil du médecin
  const billedAs = useBilledAs(currentUser);
  const biller = billedAs.doctor;
  useEffect(() => {
    if (biller?.is_conventionne === false || biller?.conventionnement === 'non_conventionne') {
      setIsConventionne(false);
    }
  }, [biller]);

  // Consultation neuve : la prestation habituelle du médecin est déjà là.
  const usual = useUsualBilling(biller, patient);
  useEffect(() => {
    if (resume || hasDraft || restored.current || proposedBilling !== null || !usual) return;
    setSelectedCodes((current) => (current.length ? current : usual.codes));
    setProposedBilling(JSON.stringify(usual.codes));
    if (usual.payment) setPaymentMethod(usual.payment);
  }, [usual, resume, hasDraft, proposedBilling]);

  // Récupérer NISS du patient
  const getNISS = (patient) => {
    return patient?.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
  };

  const officialName = patient?.name?.find(n => n.use === 'official') || patient?.name?.[0];
  const patientName = [...(officialName?.given || []), officialName?.family].filter(Boolean).join(' ') || 'Patient';

  // Jour de la visite : un brouillon peut être terminé un autre jour.
  const visitDay = visitDayOf(saved.current);

  /** Renvoie la partie à corriger et le message, ou null si tout est complet. */
  const findProblem = () => {
    if (!consultationData.motif.trim()) return { id: 'note', message: 'Le motif de consultation est requis' };
    const incomplete = selectedMedications.find(m => !m.frequency?.trim());
    if (incomplete) return { id: 'medications', message: `Indiquez la posologie de ${incomplete.product_name}` };
    if (carePlanData.certificate_type === 'arret_travail') {
      const start = carePlanData.cert_start_date || visitDay;
      if (!carePlanData.cert_end_date) return { id: 'certificates', message: 'Indiquez la date de fin de l\'arrêt de travail' };
      if (carePlanData.cert_end_date < start) return { id: 'certificates', message: 'L\'arrêt de travail se termine avant de commencer' };
    }
    if (carePlanData.certificate_type === 'personnalise' && !carePlanData.certificate_notes?.trim()) {
      return { id: 'certificates', message: 'Rédigez le contenu du certificat personnalisé' };
    }
    return null;
  };

  const showSection = (id) => {
    if (id !== 'note') setOpenSections((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setGoTo({ id });
  };
  useEffect(() => {
    if (!goTo) return;
    const section = document.getElementById(`consultation-${goTo.id}`);
    section?.scrollIntoView({ block: goTo.id === 'note' ? 'start' : 'nearest' });
    section?.querySelector('input:not([type=file]), textarea')?.focus({ preventScroll: true });
  }, [goTo]);

  const handleSave = async () => {
    if (!await canLeaveVoice()) return;
    const problem = findProblem();
    if (problem) {
      toast.error(problem.message);
      showSection(problem.id);
      return;
    }
    const gaps = templateGaps({ ...consultationData, ...carePlanData });
    if (gaps.length > 0 && !await ask({
      title: 'Enregistrer quand même ?',
      text: 'Des champs du modèle ne sont pas remplis :',
      items: gaps.slice(0, 6),
      confirm: 'Enregistrer quand même',
    })) return;
    // Après une panne, la même ordonnance n'est pas confirmée deux fois ; corrigée, elle l'est à nouveau.
    const prescribed = JSON.stringify(selectedMedications);
    if (selectedMedications.length > 0 && saved.current.confirmed !== prescribed
      && !await confirmPrescriptionSafety(prescriptionSafety.safety, prescriptionSafety)) return;
    saved.current.confirmed = prescribed;
    setIsSaving(true);
    // Sur le poste d'abord : si la page se ferme en plein enregistrement, on reprend où il s'est arrêté.
    saveDraft(snapshot());
    flushDraft();
    saveMutation.mutate();
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const now = new Date();
      const today = format(now, 'yyyy-MM-dd');

      // 1. Consultation. Un nouvel essai met à jour celle déjà créée, pour ne pas
      //    perdre une correction faite entre-temps.
      const doctor = await writeConsultation(false);
      const done = saved.current;
      done.complete = true;
      linkDraft(done);
      const { records } = done;
      const keep = (entity, name, values, cancelled) => keepRecord(entity, records, name, values, {
        ref: `${done.ref}/${name}`,
        cancelled,
        onChange: () => linkDraft(done),
      });
      const visitDay = visitDayOf(done);

      // 2. Constantes vitales
      const vitals = vitalSignsPayload(vitalSigns, {
        patientId: patient.id,
        consultationId: done.consultationId,
        measuredBy: doctor.email,
        at: done.at,
      });
      if (vitals) await keep(base44.entities.VitalSigns, 'vitals', vitals);

      // 3. Certificat : un vrai PDF à imprimer et signer, classé dans le dossier
      const certificate = carePlanData.certificate_type ? {
        type: carePlanData.certificate_type,
        startDate: carePlanData.cert_start_date || visitDay,
        examDate: visitDay,
        endDate: carePlanData.cert_end_date,
        outings: carePlanData.cert_outings,
        notes: carePlanData.certificate_notes,
        patientName,
        birthDate: patient.birthDate,
        doctor,
      } : null;
      // Le fichier n'est refait que si le certificat a changé depuis l'essai précédent.
      const certificateKey = certificate && JSON.stringify({ ...certificate, doctor: doctor.email, today });
      if (records.certificate?.source !== certificateKey) {
        const file = certificate && buildCertificatePdf({ ...certificate, doctor: await withPictures(doctor) });
        await keep(base44.entities.PatientDocument, 'certificate', certificate && {
          patient_id: patient.id,
          consultation_id: done.consultationId,
          file_uri: await uploadPrivateFile(file),
          file_name: file.name,
          file_type: file.type,
          file_size: file.size,
          document_type: 'certificat',
          title: CERTIFICATE_LABELS[certificate.type] || 'Certificat médical',
          description: carePlanData.certificate_notes || '',
          document_date: today,
          medecin_email: doctor.email,
        }, {
          deleted_at: now.toISOString(),
          deleted_by: doctor.email,
          deletion_reason: 'Retiré avant la fin de la consultation',
        });
        if (certificate) records.certificate.source = certificateKey;
      }

      // 4. Prescription. Quand Recip-e sera connecté, la fonction serveur enverra ET
      //    enregistrera l'ordonnance.
      const medicaments = prescriptionMedications(selectedMedications);
      let prescription = medicaments.length > 0 ? {
        patient_id: patient.id,
        medecin_email: doctor.email,
        dossier_medecin: patient.created_by,
        date_prescription: now.toISOString(),
        medicaments,
      } : null;
      const niss = getNISS(patient);
      if (niss && !isSimulated('recipE')) {
        if (prescription && !done.prescriptionSent) {
          await base44.functions.invoke('recipE', {
            action: 'create_prescription',
            patient_id: patient.id,
            patient_niss: niss,
            medications: medicaments.map((m) => ({
              product_name: m.nom_produit,
              cnk: m.cnk,
              posology: m.posologie,
              duration: m.duree_traitement,
              quantity: m.quantite,
              instructions: m.instructions,
            })),
          });
          done.prescriptionSent = true;
        }
      } else {
        prescription = await keep(base44.entities.Prescription, 'prescription',
          prescription && { ...prescription, statut_recip_e: 'Brouillon' },
          { statut_recip_e: 'Annulé', tracking_status: 'DISCONTINUED' });
      }
      await followRenewals(selectedMedications);

      // 5. Facture et lignes
      let invoice = null;
      if (selectedCodes.length > 0) {
        const totals = invoiceTotals(selectedCodes, { conventioned: isConventionne, type: invoiceType });
        const [insurance] = await base44.entities.Assurabilite
          .filter({ patient_id: patient.id }, '-last_checked_at', 1)
          .catch(() => []);
        done.invoiceNumber ??= generateInvoiceNumber('FA');
        invoice = {
          invoice_number: done.invoiceNumber,
          patient_id: patient.id,
          patient_name: patientName,
          provider_id: biller?.email || doctor.email,
          ...billedFields(doctor, biller),
          type: invoiceType,
          payment_method: paymentMethod,
          status: invoiceType === 'EFACT' ? 'PENDING' : 'NOT_SENT',
          // numero_mutuelle est le numéro d'affiliation, pas le code de l'organisme.
          oa_code: insurance?.oa_code || '',
          oa_name: insurance?.oa_name || patient?.mutuelle || '',
          total_amount: totals.total,
          amount_paid: 0,
          amount_due: totals.total,
          patient_contribution: totals.patient,
          insurance_contribution: totals.insurance,
          invoice_date: today,
          // La même communication que sur le QR scanné par le patient.
          ...(paymentMethod === 'PAYCONIQ' && { payconiq_reference: generateStructuredComm(paymentReference) }),
          invoice_lines: selectedCodes.map((code, i) => ({
            id: `line-${i}`,
            description: code.title_fr,
            nomenclature_code: code.code,
            quantity: 1,
            unit_price: lineAmount(code, isConventionne),
            amount: lineAmount(code, isConventionne),
            vat_rate: code.is_memo ? (code.vat_rate || 0) : 0,
            consultation_id: done.consultationId,
          })),
        };
      }
      invoice = await keep(base44.entities.Invoice, 'invoice', invoice);

      const lines = Object.fromEntries(selectedCodes.map((code) => [`line:${code.id}`, {
        invoice_id: invoice?.id,
        nomenclature_code: code.code,
        nomenclature_label: code.title_fr,
        quantity: 1,
        unit_price: lineAmount(code, isConventionne),
        amount: lineAmount(code, isConventionne),
        date_prestation: visitDay,
        ...(invoice?.medecin_id && { medecin_id: invoice.medecin_id }),
      }]));
      const removedLines = Object.keys(records).filter((name) => name.startsWith('line:') && !lines[name]);
      for (const name of [...Object.keys(lines), ...removedLines]) {
        await keep(base44.entities.InvoiceLine, name, lines[name] || null);
      }

      // 6. Tâches de suivi : elles apparaissent dans le dossier et dans les notifications
      const tasks = followUpTasks(carePlanData, {
        patientId: patient.id,
        consultationId: done.consultationId,
        doctorEmail: doctor.email,
        now,
      });
      const removedTasks = Object.keys(records)
        .filter((name) => name.startsWith('task:') && !tasks.some((task) => name === `task:${task.task_type}`));
      for (const task of tasks) await keep(base44.entities.FollowUpTask, `task:${task.task_type}`, task);
      for (const name of removedTasks) await keep(base44.entities.FollowUpTask, name, null);

      // 7. Dernier contact, dont dépend la durée de conservation du dossier. Un échec
      //    ici ne doit pas faire croire que la consultation est perdue.
      if (!(patient.last_contact_at >= visitDay)) {
        await base44.entities.Patient.update(patient.id, { last_contact_at: visitDay })
          .catch((error) => console.warn('Dernier contact non mis à jour :', error));
      }
      if (visitDay === format(new Date(), 'yyyy-MM-dd')) {
        await followAppointment({ patientId: patient.id, day: visitDay, doctorEmail: doctor.email, statut: 'Terminé' });
      }

      return {
        consultationId: done.consultationId,
        doctor,
        prescription,
        certificate,
        invoice,
        tasks,
        receipt: { codes: selectedCodes, conventioned: isConventionne, doctor: biller || doctor, patientName, niss },
      };
    },
    onSuccess: (result) => {
      setFinished(result);
      toast.dismiss(INCOMPLETE_TOAST);
      clearDraft();
      // La consultation touche presque toutes les listes du dossier et de la
      // facturation : tout est rafraîchi.
      queryClient.invalidateQueries();
    },
    onError: (error) => {
      // Un conflit s'affiche au-dessus de la note, avec la marche à suivre.
      if (!Object.values(CONFLICTS).includes(error.message)) {
        toast.error('L\'enregistrement n\'est pas complet', {
          id: INCOMPLETE_TOAST,
          description: saved.current.complete
            ? 'La consultation est enregistrée, mais pas toute la suite. Touchez à nouveau Terminer : rien ne sera créé en double.'
            : 'Votre saisie est conservée. Réessayez.',
        });
      }
      console.error(error);
    },
    onSettled: () => {
      setIsSaving(false);
    }
  });

  const totals = invoiceTotals(selectedCodes, { conventioned: isConventionne, type: invoiceType });
  const payment = PAYMENT_METHODS.find(({ value }) => value === paymentMethod);

  const isFilled = {
    medications: selectedMedications.length > 0,
    photos: attachedImages.length > 0,
    drawings: drawings.length > 0,
    chapter4: selectedMedications.some((m) => m.chapter_iv_request_id),
    ...Object.fromEntries(Object.entries(PLAN_FIELDS).map(([id, fields]) => [id, fields.some((field) => carePlanData[field])])),
  };
  const clearSection = async (id) => {
    if (isFilled[id] && !await ask({ title: 'Retirer cette partie et ce qui y est écrit ?', confirm: 'Retirer', danger: true })) return;
    if (id === 'medications') setSelectedMedications([]);
    else if (id === 'photos') setAttachedImages([]);
    else if (id === 'drawings') setDrawings([]);
    else setCarePlanData((prev) => ({ ...prev, ...Object.fromEntries(PLAN_FIELDS[id].map((field) => [field, ''])) }));
    setOpenSections((prev) => prev.filter((open) => open !== id));
  };
  const openAddition = ({ id }) => {
    if (id === 'vaccine') setShowVaccine(true);
    else if (id === 'chapter4') {
      // Un seul médicament sans demande : c'est de lui qu'il s'agit.
      const waiting = selectedMedications.filter((m) => !m.chapter_iv_request_id);
      setChapterIV({ medication: waiting.length === 1 ? waiting[0] : null });
    } else showSection(id);
  };
  const canVaccinate = usePermissions(currentUser).hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  const additions = ADDITIONS.filter(({ id }) => id !== 'vaccine' || canVaccinate);
  const visibleSections = ADDITIONS.filter(({ id, action }) => !action && (isFilled[id] || openSections.includes(id)));

  const planProps = {
    patient, consultationData, selectedMedications, setSelectedMedications, carePlanData, setCarePlanData, prescriptionSafety, visitDay,
    onChapterIV: (medication) => setChapterIV({ medication }),
  };
  const sectionContent = (id) => {
    if (id === 'photos') {
      return (
        <ImageAttachments images={attachedImages} onChange={setAttachedImages} isUploading={isAddingPhoto} onUploadingChange={setIsAddingPhoto} patient={patient} />
      );
    }
    if (id === 'drawings') return <DrawingsSection drawings={drawings} onChange={setDrawings} specialty={currentUser?.specialite} />;
    return <CarePlanSection id={id} {...planProps} />;
  };
  const setField = (field) => (event) => setConsultationData((prev) => ({ ...prev, [field]: event.target.value }));

  /** Tab va au prochain champ [à remplir] du modèle ; sans lui, Tab garde son rôle habituel. */
  const goToNextGap = (event) => {
    if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey) return;
    const gap = nextGap(event.target.value, event.target.selectionEnd);
    if (!gap) return;
    event.preventDefault();
    event.target.setSelectionRange(gap.start, gap.end);
  };

  /** Texte dicté ou proposé : toujours à la suite de la saisie, jamais à sa place. */
  const appendTo = (field, text) => setConsultationData((prev) => ({ ...prev, [field]: addText(prev[field], text) }));

  const applyTemplate = (template) => {
    const content = template.content || {};
    setConsultationData(prev => ({
      ...prev,
      // Un modèle choisi passe avant le motif repris du rendez-vous, jamais avant ce qui est écrit.
      motif: (prev.motif !== proposedReason && prev.motif) || content.motif || prev.motif,
      anamnese: addText(prev.anamnese, content.anamnese),
      examen_clinique: addText(prev.examen_clinique, content.examen_clinique),
      diagnostic: addText(prev.diagnostic, content.diagnostic),
      traitement: addText(prev.traitement, content.prescriptions)
    }));
    toast.info('Modèle ajouté à la suite de vos notes', {
      description: 'La touche Tab va d\'un champ [à remplir] au suivant. Gardez seulement ce que vous avez constaté.',
    });
  };

  const isBusy = (hasContent && !finished) || isSaving || isAddingPhoto || isVoiceBusy;
  const noteBusy = useRef(onBusyChange);
  noteBusy.current = onBusyChange;
  useEffect(() => { noteBusy.current(isBusy); }, [isBusy]);
  useEffect(() => () => noteBusy.current(false), []);
  useEffect(() => {
    controls.current = {
      renew: (drugs) => { setSelectedMedications((prev) => addDrugs(prev, drugs)); showSection('medications'); },
      /** Ce que le médecin a coché dans la visite préparée. */
      prepare: setToPrepare,
      consultationId: () => saved.current.consultationId,
    };
    return () => { controls.current = null; };
  });
  // Un brouillon attend d'être repris ou effacé : ce qui est coché s'y ajoute après, sans être remplacé.
  const [toPrepare, setToPrepare] = useState(null);
  useEffect(() => {
    if (!toPrepare || hasDraft) return;
    const { medications } = toPrepare;
    setToPrepare(null);
    if (medications.length) { setSelectedMedications((prev) => addDrugs(prev, medications)); showSection('medications'); }
  }, [toPrepare, hasDraft]);

  const canWrite = !finished && !hasDraft;
  const showAllVitals = openSections.includes('vitals') || hasOtherVitals(vitalSigns);

  return (
    <section
      aria-labelledby="consultation-titre"
      className="flex flex-col rounded-3xl bg-purple-50 pane:h-full pane:overflow-hidden"
      // Une fenêtre ouverte par-dessus garde ses propres touches.
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || !e.currentTarget.contains(e.target)) return;
        e.preventDefault();
        if (canWrite && !conflict && !isSaving && !isAddingPhoto && !showTemplates) handleSave();
      }}
    >
        <header className="flex shrink-0 items-center gap-x-3 px-4 pb-2 pt-3 xl:px-5">
          <div className="min-w-0 flex-1">
            <h2 id="consultation-titre" className="text-xl font-semibold leading-snug">{resume ? `Consultation du ${formatDate(resume.date_consultation)}` : 'Nouvelle consultation'}</h2>
            {keptAt && !finished && <p className="text-sm text-muted-foreground">{`Brouillon gardé dans le dossier à ${format(keptAt, 'HH:mm')}`}</p>}
          </div>
          {canWrite && !showTemplates && (
            <div className="flex shrink-0 items-center gap-1">
              <Button variant="outline" onClick={() => setShowTemplates(true)} aria-label="Utiliser un modèle"><ClipboardList /> Modèle</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Autres outils"><Ellipsis /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setShowProtocols(true)}><BookOpen /> Protocole de soins</DropdownMenuItem>
                  {features.ai_text_enabled && (
                    <DropdownMenuItem onSelect={() => setShowAIAssistant(true)}><Sparkles /> Relire mes notes avec l&apos;IA</DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => setShowReportGenerator(true)}><FileText /> Rapport PDF</DropdownMenuItem>
                  <DropdownMenuItem onSelect={handleClose}><LogOut /> {isBusy ? 'Arrêter et garder en brouillon' : 'Fermer la consultation'}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </header>

        {finished ? (
          <ConsultationSaved patient={patient} result={finished} onClose={onClose} />
        ) : hasDraft ? (
          <DraftRecoveryBanner
            draftData={draftData}
            onRestore={restoreDraft}
            onDiscard={clearDraft}
            discardLabel={resume ? 'Ouvrir la version du dossier' : undefined}
          />
        ) : (
        <>
        {conflict && (
          <div role="alert" className="mx-4 mb-3 shrink-0 rounded-2xl bg-orange-50 p-4 text-orange-950 xl:mx-5">
            <p className="font-bold">{CONFLICTS[conflict]}</p>
            <p>
              Plus rien n&apos;est enregistré ici. Copiez ce qui manque, fermez cette consultation, puis
              rouvrez-la dans le dossier.
            </p>
          </div>
        )}
        {showTemplates && <ConsultationTemplates onClose={() => setShowTemplates(false)} onSelectTemplate={applyTemplate} />}
        <div className={cn('min-h-0 flex-1 space-y-4 px-4 pb-5 pt-1 pane:overflow-y-auto xl:px-5', showTemplates && 'hidden')}>
            {resume?.statut === 'Brouillon' && !fullDraft && (
              <p className="rounded-2xl bg-orange-50 p-4 text-sm text-orange-900">
                {resume.encode_par
                  ? <><strong className="font-semibold">{`Préparée par ${resume.encode_par}.`}</strong> <span>Relisez et complétez avant de terminer.</span></>
                  : 'Brouillon repris en texte. Si des médicaments, un certificat ou des prestations étaient prévus, ajoutez-les à nouveau ci-dessous pour les créer, puis effacez-les du texte « Traitement et conseils ».'}
              </p>
            )}

            <QuestionnaireCard patientId={patient.id} day={visitDay} anamnesis={consultationData.anamnese} onReuse={(text) => appendTo('anamnese', text)} />

            <section id="consultation-note" className="scroll-mt-2 space-y-3">
              {NOTE_FIELDS.map(([field, label, placeholder, rows]) => (
                <React.Fragment key={field}>
                  {field === 'examen_clinique' && (
                    <div id="consultation-vitals" className="scroll-mt-2">
                      <VitalSignsInput
                        data={vitalSigns} onChange={setVitalSigns} patientBirthDate={patient?.birthDate} patientGender={patient?.gender}
                        only={showAllVitals ? undefined : MAIN_VITALS} onShowAll={() => showSection('vitals')}
                      />
                    </div>
                  )}
                  <div className="grid gap-1">
                    <Label htmlFor={`consultation-${field}`}>{label}</Label>
                    <Textarea
                      id={`consultation-${field}`}
                      value={consultationData[field]}
                      onChange={setField(field)}
                      onKeyDown={goToNextGap}
                      placeholder={placeholder}
                      rows={rows}
                      autoFocus={field === 'motif'}
                      className="min-h-0 resize-none py-2.5 [field-sizing:content]"
                    />
                  </div>
                </React.Fragment>
              ))}
              <CodingFields
                reason={consultationData}
                onReason={(item) => setConsultationData((prev) => ({
                  ...prev, icpc2_code: item.code, icpc2_label: item.label, motif: prev.motif || item.label,
                }))}
                diagnosisCodes={diagnosisCodes}
                onDiagnosisCodes={setDiagnosisCodes}
              />
              {features.ai_media_enabled && <VoicePanel patient={patient} onAdd={appendTo} onBusyChange={setIsVoiceBusy} />}
            </section>

            <section aria-label="Ajouter à la consultation" className="grid grid-cols-[repeat(auto-fit,minmax(5.75rem,1fr))] gap-2">
              {additions.map((addition) => (
                <ActionTile
                  key={addition.id} compact icon={isFilled[addition.id] ? Check : addition.icon} label={addition.label}
                  ready={!!isFilled[addition.id]} onClick={() => openAddition(addition)}
                />
              ))}
            </section>

            {visibleSections.map(({ id, label }) => (
              <section key={id} id={`consultation-${id}`} aria-label={label} className="scroll-mt-2 rounded-2xl border bg-card p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold">{label}</h3>
                  <Button variant="ghost" size="icon" aria-label={`Retirer : ${label}`} onClick={() => clearSection(id)}><X /></Button>
                </div>
                {sectionContent(id)}
              </section>
            ))}
        </div>

        {/* L'attestation est prête d'avance : un seul bouton pour finir. */}
        <div className={cn('shrink-0 border-t border-purple-200 bg-purple-100 flow:sticky flow:bottom-0 flow:rounded-b-3xl', showTemplates && 'hidden')}>
          {isBillingOpen && (
            <section id="consultation-billing" aria-label="Attestation" className="max-h-[55dvh] space-y-4 overflow-y-auto border-b bg-card px-4 py-4 xl:px-5">
              {/* Déjà enregistrée par un essai précédent, elle garde son médecin. */}
              <BilledAs user={currentUser} billedAs={billedAs} disabled={!!saved.current.records.invoice} onChange={(chosen) => setIsConventionne(chosen.is_conventionne !== false)} />
              <BillingSection
                patient={patient} patientName={patientName} user={biller} isForDoctor={!!biller && biller.id !== currentUser?.id}
                codes={selectedCodes} setCodes={setSelectedCodes}
                conventioned={isConventionne} setConventioned={setIsConventionne}
                type={invoiceType} setType={setInvoiceType}
                payment={paymentMethod} setPayment={setPaymentMethod} paymentReference={paymentReference} date={visitDay}
              />
            </section>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 xl:px-5">
            <button
              type="button"
              aria-expanded={isBillingOpen}
              onClick={() => setIsBillingOpen(!isBillingOpen)}
              className="-ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-0.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary', isBillingOpen && 'bg-blush')}><Receipt className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {selectedCodes.length === 0 ? 'Sans attestation'
                    : selectedCodes.length === 1 ? selectedCodes[0].title_fr : `${selectedCodes.length} prestations`}
                </span>
                <span className="tabular block text-sm text-muted-foreground">
                  {selectedCodes.length === 0 ? 'Ajouter' : biller && biller.id !== currentUser?.id ? `${formatAmount(totals.patient)}, au nom de Dr ${biller.full_name}` : `${formatAmount(totals.patient)}, ${payment?.label || ''}`}
                </span>
              </span>
              <Pencil className="h-4 w-4 shrink-0 text-muted-foreground max-sm:hidden" />
            </button>
            <Button size="lg" onClick={handleSave} disabled={isSaving || isAddingPhoto || !!conflict}>
              {isSaving || isAddingPhoto ? <Loader2 className="animate-spin" /> : <Check />}
              {isSaving ? 'Enregistrement' : isAddingPhoto ? 'Ajout de la photo' : selectedCodes.length > 0 ? 'Terminer et facturer' : 'Terminer'}
            </Button>
          </div>
        </div>
        </>
        )}
      {chapterIV && (
        <ChapterIVRequestForm
          isOpen
          onClose={() => setChapterIV(null)}
          patient={patient}
          medication={chapterIV.medication}
          // La demande et l'ordonnance vont ensemble : le médicament s'y ajoute s'il n'y est pas.
          onSuccess={(request) => {
            const link = (list) => list.map((m) => ((chapterIV.medication?.id ? m.id === chapterIV.medication.id : m.product_name === request.medication_name)
              ? { ...m, chapter_iv_request_id: request.id } : m));
            setSelectedMedications((prev) => link(chapterIV.medication?.id
              ? prev : addDrug(prev, { product_name: request.medication_name, cnk: request.medication_cnk })));
            showSection('medications');
          }}
        />
      )}

      {showVaccine && <QuickVaccination patient={patient} isOpen onClose={() => setShowVaccine(false)} />}

      {/* Modal Générateur de rapport */}
      {showReportGenerator && (
        <ConsultationReportGenerator
          isOpen={showReportGenerator}
          onClose={() => setShowReportGenerator(false)}
          consultation={{ ...consultationData, date_consultation: saved.current.at }}
          patient={patient}
          vitalSigns={vitalSigns}
          diagnosisCodes={diagnosisCodes}
          prescriptions={selectedMedications}
          drawings={drawingsToKeep(drawings)}
        />
      )}

      {/* Modal Assistant IA */}
      {showAIAssistant && (
        <AIConsultationAssistant
          isOpen={showAIAssistant}
          onClose={() => setShowAIAssistant(false)}
          patient={patient}
          doctor={currentUser}
          currentData={consultationData}
          vitals={vitalsText(vitalSigns)}
          safetyData={prescriptionSafety}
          onApply={(field, value) => appendTo(field, `${value}\n${aiMention()}`)}
        />
      )}

      {/* Modal Protocoles */}
      {showProtocols && (
        <ProtocolSelector
          isOpen={showProtocols}
          onClose={() => setShowProtocols(false)}
          onSelect={(protocol) => {
            setActiveProtocol(protocol);
            setShowProtocols(false);
          }}
        />
      )}

      {/* Viewer Protocole actif */}
      {activeProtocol && (
        <ProtocolViewer
          protocol={activeProtocol}
          isOpen={!!activeProtocol}
          onClose={() => setActiveProtocol(null)}
          onApplyToConsultation={(prefill) => {
            setConsultationData(prev => ({
              ...prev,
              motif: addText(prev.motif, prefill?.motif),
              diagnostic: addText(prev.diagnostic, prefill?.diagnostic)
            }));
            setActiveProtocol(null);
          }}
        />
      )}
    </section>
      );
      }