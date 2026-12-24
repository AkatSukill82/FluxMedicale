import React, { useState, useEffect, useRef } from 'react';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { 
  Stethoscope, 
  FileText, 
  Euro, 
  ArrowRight, 
  ArrowLeft,
  Banknote,
  CreditCard,
  Landmark,
  QrCode,
  Save,
  X,
  Pencil,
  Sparkles,
  Check,
  Loader2
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import NomenSearch from '../nomenclature/NomenSearch';
import ETarification from '../facturation/ETarification';
import PayconiqQR, { generateStructuredComm } from '../facturation/PayconiqQR';
import MemoCodeSelector from '../facturation/MemoCodeSelector';
import BillingTypeSelector from '../facturation/BillingTypeSelector';
import VitalSignsInput from './VitalSignsInput';
import DiagnosisCodeSearch from './DiagnosisCodeSearch';
import VoiceDictation from './VoiceDictation';
import ImageAttachments from './ImageAttachments';
import ConsultationTemplates from './ConsultationTemplates';
import ConsultationReportGenerator from './ConsultationReportGenerator';
import AIConsultationAssistant from './AIConsultationAssistant';
import ProtocolSelector from '../protocols/ProtocolSelector';
import ProtocolViewer from '../protocols/ProtocolViewer';
import CarePlanStep from './CarePlanStep';
import useConsultationDraft from './useConsultationDraft';
import DraftRecoveryBanner from './DraftRecoveryBanner';
import ConsultationSaved from './ConsultationSaved';
import { aiMention } from '@/components/ai/AiGate';
import { searchICPC2, ICPC2_CHAPTERS } from '@/lib/icpc2Data';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { isSimulated } from '@/lib/integrationStatus';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { isSessionOver } from '@/lib/sessionPurge';
import { confirmPrescriptionSafety, formatDate } from '../prescriptions/drugSafety';
import { usePrescriptionSafety } from '../prescriptions/usePatientSafetyData';
import { defaultInvoiceType, formatCents as formatAmount, generateInvoiceNumber } from '../facturation/invoiceUtils';
import { buildCertificatePdf, CERTIFICATE_LABELS } from './certificatePdf';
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

// Étapes du workflow
const STEPS = [
  { id: 'motif', label: 'Motif' },
  { id: 'examen', label: 'Examen' },
  { id: 'plan', label: 'Plan de soins' },
  { id: 'facturation', label: 'Facturation' },
  { id: 'resume', label: 'Résumé' }
];

const PAYMENT_METHODS = [
  { value: 'CARD', label: 'Bancontact', icon: CreditCard },
  { value: 'CASH', label: 'Espèces', icon: Banknote },
  { value: 'BANK', label: 'Virement', icon: Landmark },
  { value: 'PAYCONIQ', label: 'QR de virement', icon: QrCode },
];

/** Copie du brouillon dans le dossier : celle du poste disparaît à la déconnexion. */
const SERVER_DRAFT_DELAY_MS = 15_000;
/** Sans pause dans la saisie, la copie se fait quand même. */
const SERVER_DRAFT_MAX_MS = 60_000;

/** Champs d'un modèle laissés à remplir, comme [temp]. La mention d'IA et [inaudible] n'en sont pas. */
const templateGaps = (data) => [...new Set(
  Object.values(data).join('\n').match(/\[(?!Proposé par une IA|inaudible)[^\]\n]{1,60}\]/g) || [],
)];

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
  modifiee: 'Ce brouillon a été modifié sur un autre appareil.',
  changee: 'Cette consultation a été modifiée sur un autre appareil.',
};

/**
 * L'assistant est démonté à la fermeture : la consultation suivante repart d'une
 * saisie vide. Il restait auparavant monté avec les données de la précédente,
 * qu'un second « Enregistrer » dupliquait.
 *
 * @param {object} [resume]  consultation du dossier à reprendre (brouillon, ou du jour)
 */
/** Jour de la visite (AAAA-MM-JJ) : aujourd'hui tant que rien n'est enregistré. */
const visitDayOf = ({ at }) => format(at ? new Date(at) : new Date(), 'yyyy-MM-dd');

export default function ConsultationWorkflow({ isOpen, ...props }) {
  if (!isOpen) return null;
  return <ConsultationDialog key={`${props.patient?.id}-${props.resume?.id}`} isOpen {...props} />;
}

function ConsultationDialog({ patient, isOpen, onClose, resume }) {
  const queryClient = useQueryClient();
  const [currentStep, setCurrentStep] = useState(0);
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
    examen_clinique: resume?.examen_clinique || '',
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

  // Recherche ICPC-2
  const [icpc2Query, setIcpc2Query] = useState('');
  const [icpc2Results, setIcpc2Results] = useState([]);

  const handleIcpc2Search = (q) => {
    setIcpc2Query(q);
    setIcpc2Results(q.length >= 2 ? searchICPC2(q) : []);
  };

  const selectIcpc2 = (item) => {
    setConsultationData((prev) => ({
      ...prev,
      icpc2_code: item.code,
      icpc2_label: item.label,
      motif: prev.motif || item.label,
    }));
    setIcpc2Query(`${item.code} – ${item.label}`);
    setIcpc2Results([]);
  };
  
  const [vitalSigns, setVitalSigns] = useState({});
  const [diagnosisCodes, setDiagnosisCodes] = useState([]);
  const [attachedImages, setAttachedImages] = useState(
    () => (resume?.fichiers_joints || []).map((url, i) => ({ id: url, url, name: `Photo ${i + 1}` })),
  );
  const [showTemplates, setShowTemplates] = useState(false);
  const [voiceField, setVoiceField] = useState('anamnese');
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
    certificate_notes: '',
    followup_delay: '',
    followup_notes: '',
    referral_specialty: '',
    referral_notes: '',
    referral_check_date: ''
  });
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [isConventionne, setIsConventionne] = useState(true);
  const [editingCodeId, setEditingCodeId] = useState(null);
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
    if (kept.carePlanData) setCarePlanData(kept.carePlanData);
    if (kept.selectedCodes) setSelectedCodes(kept.selectedCodes);
    if (kept.attachedImages) setAttachedImages(kept.attachedImages);
    if (typeof kept.isConventionne === 'boolean') setIsConventionne(kept.isConventionne);
    if (kept.paymentMethod) setPaymentMethod(kept.paymentMethod);
    if (kept.invoiceType) setInvoiceType(kept.invoiceType);
    if (kept.paymentReference) setPaymentReference(kept.paymentReference);
    if (typeof kept.currentStep === 'number') setCurrentStep(kept.currentStep);
  };

  useEffect(() => {
    if (fullDraft) applySnapshot(fullDraft);
  }, [fullDraft]);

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

  // La fenêtre précédente finissait encore sa copie : le brouillon repris s'y rattache,
  // sinon il créerait une seconde consultation.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current && draftData?.saved?.consultationId && !saved.current.consultationId) {
      saved.current = { ...saved.current, ...draftData.saved };
    }
  }, [draftData]);

  const written = JSON.stringify([
    consultationData, vitalSigns, diagnosisCodes, selectedMedications, carePlanData, selectedCodes, attachedImages,
  ]);
  const [opened] = useState(written);
  // Une consultation ouverte puis refermée telle quelle ne laisse pas de brouillon.
  const hasContent = written !== opened && ([...Object.values(consultationData), ...Object.values(carePlanData), ...Object.values(vitalSigns)]
    .some((value) => (typeof value === 'string' ? value.trim() !== '' : typeof value === 'number' && value > 0))
    || [diagnosisCodes, selectedMedications, selectedCodes, attachedImages].some((list) => list.length > 0));

  const snapshot = () => ({
    consultationData,
    vitalSigns,
    diagnosisCodes,
    selectedMedications,
    carePlanData,
    selectedCodes,
    attachedImages,
    isConventionne,
    paymentMethod,
    invoiceType,
    paymentReference,
    currentStep,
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
        await base44.entities.Consultation.update(done.consultationId, consultation);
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
      linkDraft(saved.current);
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
  }, [consultationData, vitalSigns, diagnosisCodes, selectedMedications, carePlanData, selectedCodes, attachedImages,
    isConventionne, paymentMethod, invoiceType, currentStep, finished, isSaving, hasDraft, conflict, hasContent, saveDraft]);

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

  // Retour du navigateur, tablette mise en veille, autre page ouverte : la fenêtre
  // disparaît sans passer par handleClose.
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

  const handleClose = () => {
    if (isAddingPhoto && !window.confirm("Une photo est encore en cours d'ajout. Fermer sans elle ?")) return;
    closed.current = true;
    if (conflict) {
      if (hasContent && !window.confirm("Fermer ? Ce qui est écrit ici ne sera pas gardé. Copiez d'abord ce qui manque dans le dossier.")) {
        closed.current = false;
        return;
      }
      clearDraft();
      queryClient.invalidateQueries({ queryKey: ['consultations'] });
      onClose();
      return;
    }
    onClose();
    if (finished || hasDraft || !hasContent) return;
    // Rien de nouveau depuis la dernière copie : elle est déjà dans le dossier.
    Promise.resolve(keepNow() ?? true).then(announceKept);
  };

  // Charger les infos du médecin pour savoir s'il est conventionné
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  // Mettre à jour le statut conventionné basé sur le profil du médecin
  useEffect(() => {
    if (currentUser?.is_conventionne === false || currentUser?.conventionnement === 'non_conventionne') {
      setIsConventionne(false);
    }
  }, [currentUser]);

  // Récupérer NISS du patient
  const getNISS = (patient) => {
    return patient?.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
  };

  const officialName = patient?.name?.find(n => n.use === 'official') || patient?.name?.[0];
  const patientName = [...(officialName?.given || []), officialName?.family].filter(Boolean).join(' ') || 'Patient';

  // Jour de la visite : un brouillon peut être terminé un autre jour.
  const visitDay = visitDayOf(saved.current);

  /** Renvoie l'étape à corriger et le message, ou null si tout est complet. */
  const findProblem = () => {
    if (!consultationData.motif.trim()) return { step: 0, message: 'Le motif de consultation est requis' };
    const incomplete = selectedMedications.find(m => !m.frequency?.trim());
    if (incomplete) return { step: 2, message: `Indiquez la posologie de ${incomplete.product_name}` };
    if (carePlanData.certificate_type === 'arret_travail') {
      const start = carePlanData.cert_start_date || visitDay;
      if (!carePlanData.cert_end_date) return { step: 2, message: 'Indiquez la date de fin de l\'arrêt de travail' };
      if (carePlanData.cert_end_date < start) return { step: 2, message: 'L\'arrêt de travail se termine avant de commencer' };
    }
    if (carePlanData.certificate_type === 'personnalise' && !carePlanData.certificate_notes?.trim()) {
      return { step: 2, message: 'Rédigez le contenu du certificat personnalisé' };
    }
    return null;
  };

  const handleSave = () => {
    const problem = findProblem();
    if (problem) {
      toast.error(problem.message);
      setCurrentStep(problem.step);
      return;
    }
    const gaps = templateGaps({ ...consultationData, ...carePlanData });
    if (gaps.length > 0 && !window.confirm(
      `Des champs du modèle ne sont pas remplis : ${gaps.slice(0, 6).join(', ')}.\n\nEnregistrer quand même ?`)) return;
    // Après une panne, la même ordonnance n'est pas confirmée deux fois ; corrigée, elle l'est à nouveau.
    const prescribed = JSON.stringify(selectedMedications);
    if (selectedMedications.length > 0 && saved.current.confirmed !== prescribed
      && !confirmPrescriptionSafety(prescriptionSafety.safety, prescriptionSafety)) return;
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
        notes: carePlanData.certificate_notes,
        patientName,
        birthDate: patient.birthDate,
        doctor,
      } : null;
      // Le fichier n'est refait que si le certificat a changé depuis l'essai précédent.
      const certificateKey = certificate && JSON.stringify({ ...certificate, doctor: doctor.email, today });
      if (records.certificate?.source !== certificateKey) {
        const file = certificate && buildCertificatePdf(certificate);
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
          provider_id: doctor.email,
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
      }]));
      const removedLines = Object.keys(records).filter((name) => name.startsWith('line:') && !lines[name]);
      for (const name of [...Object.keys(lines), ...removedLines]) {
        await keep(base44.entities.InvoiceLine, name, lines[name] || null);
      }

      // 6. Tâches de suivi : elles apparaissent dans le dossier et au tableau de bord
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

      return {
        doctor,
        prescription,
        certificate,
        invoice,
        tasks,
        receipt: { codes: selectedCodes, conventioned: isConventionne, doctor, patientName, niss },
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
      // Un conflit s'affiche dans la fenêtre, avec la marche à suivre.
      if (!Object.values(CONFLICTS).includes(error.message)) {
        toast.error('L\'enregistrement n\'est pas complet', {
          id: INCOMPLETE_TOAST,
          description: saved.current.complete
            ? 'La consultation est enregistrée, mais pas toute la suite. Touchez à nouveau Enregistrer : rien ne sera créé en double.'
            : 'Votre saisie est conservée. Réessayez.',
        });
      }
      console.error(error);
    },
    onSettled: () => {
      setIsSaving(false);
    }
  });

  const goNext = () => {
    if (currentStep < STEPS.length - 1) {
      setCurrentStep(currentStep + 1);
    }
  };

  const goBack = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const totals = invoiceTotals(selectedCodes, { conventioned: isConventionne, type: invoiceType });
  const totalFacturation = totals.total;
  const isLastStep = currentStep === STEPS.length - 1;

  /** Texte dicté ou proposé : toujours à la suite de la saisie, jamais à sa place. */
  const appendTo = (field, text) => setConsultationData((prev) => ({ ...prev, [field]: addText(prev[field], text) }));

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isSaving) handleClose(); }}>
      <DialogContent
        className="flex h-[min(94dvh,900px)] max-w-6xl flex-col gap-0 overflow-hidden p-0"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="shrink-0 space-y-0.5 px-6 pb-3 pt-5">
          <DialogTitle className="text-xl">
            {resume ? `Consultation du ${formatDate(resume.date_consultation)}` : 'Nouvelle consultation'}
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            {patientName}
            {keptAt && !finished && `, brouillon gardé dans le dossier à ${format(keptAt, 'HH:mm')}`}
          </p>
        </DialogHeader>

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
          <div role="alert" className="mx-4 mb-3 shrink-0 rounded-2xl bg-orange-50 p-4 text-orange-950 sm:mx-6">
            <p className="font-bold">{CONFLICTS[conflict]}</p>
            <p>
              Plus rien n&apos;est enregistré ici. Copiez ce qui manque, fermez cette fenêtre, puis ouvrez la
              consultation dans le dossier.
            </p>
          </div>
        )}
        {/* Étapes */}
        <ol className="grid shrink-0 grid-cols-5 gap-1.5 px-3 pb-3 sm:px-4">
          {STEPS.map((step, index) => {
            const isActive = index === currentStep;
            const isCompleted = index < currentStep;
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => setCurrentStep(index)}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={step.label}
                  className={cn(
                    'flex h-full min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-secondary px-1 py-2 text-center text-base font-semibold leading-tight text-sidebar-foreground transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isActive && 'bg-primary text-primary-foreground hover:bg-primary'
                  )}
                >
                  <span className={cn(
                    'grid h-7 w-7 shrink-0 place-items-center rounded-full bg-card text-sm font-bold text-primary',
                    isCompleted && 'bg-green-100 text-green-800'
                  )}>
                    {isCompleted ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
                  </span>
                  {/* Cinq libellés ne tiennent pas sur un téléphone : l'étape en cours est nommée dessous. */}
                  <span className="hidden sm:inline">{step.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="px-4 pb-2 text-base font-bold sm:hidden">{STEPS[currentStep].label}</p>

        {/* Contenu */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {resume?.statut === 'Brouillon' && !fullDraft && currentStep !== 1 && (
            <p className="mx-auto mb-5 max-w-3xl rounded-2xl bg-orange-50 p-4 text-orange-900">
              Brouillon repris en texte. Si des médicaments, un certificat ou des prestations étaient prévus, encodez-les à
              nouveau à leur étape pour les créer, puis effacez-les du texte « Traitement et conseils ».
            </p>
          )}
          {/* Étape 1: Motif */}
          {currentStep === 0 && (
            <div className="space-y-6 max-w-3xl mx-auto">
              <div>
                <Label htmlFor="consultation-motif" className="text-lg font-semibold mb-3 block">Motif de consultation</Label>
                <Textarea
                  id="consultation-motif"
                  value={consultationData.motif}
                  onChange={(e) => setConsultationData({...consultationData, motif: e.target.value})}
                  placeholder="Ce qui amène le patient"
                  className="text-lg h-24 resize-none"
                  autoFocus
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setShowTemplates(true)}>
                  <FileText />
                  Utiliser un modèle
                </Button>
                <Button variant="outline" onClick={() => setShowProtocols(true)}>
                  <Stethoscope />
                  Protocole de soins
                </Button>
              </div>

              {/* Code ICPC-2 */}
              <div>
                <Label htmlFor="consultation-icpc2" className="text-base font-semibold mb-2 block">
                  Code ICPC-2 (facultatif)
                </Label>
                <div className="relative">
                  <Input
                    id="consultation-icpc2"
                    value={icpc2Query}
                    onChange={(e) => handleIcpc2Search(e.target.value)}
                    placeholder="Rechercher par code ou libellé (ex: R05, toux…)"
                    className="w-full"
                  />
                  {icpc2Results.length > 0 && (
                    <div className="absolute z-50 w-full mt-1 bg-white border rounded-lg shadow-lg max-h-56 overflow-y-auto">
                      {icpc2Results.map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b last:border-0 flex items-center gap-3"
                          onClick={() => selectIcpc2(item)}
                        >
                          <span className="font-mono text-sm font-bold text-blue-600 w-10 shrink-0">
                            {item.code}
                          </span>
                          <div>
                            <p>{item.label}</p>
                            <p className="text-sm text-muted-foreground">{ICPC2_CHAPTERS[item.chapter]}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {consultationData.icpc2_code && (
                  <p className="text-sm text-blue-700 mt-1">
                    Code retenu : <strong>{consultationData.icpc2_code}</strong>, {consultationData.icpc2_label}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Étape 2: Examen */}
          {currentStep === 1 && (
            <div className="space-y-6 max-w-3xl mx-auto">
              {/* Constantes vitales */}
              <VitalSignsInput
                data={vitalSigns}
                onChange={setVitalSigns}
                patientBirthDate={patient?.birthDate}
              />

              <div>
                <Label htmlFor="consultation-anamnese" className="text-lg font-semibold mb-3 block">Anamnèse</Label>
                <Textarea
                  id="consultation-anamnese"
                  value={consultationData.anamnese}
                  onChange={(e) => setConsultationData({...consultationData, anamnese: e.target.value})}
                  placeholder="Histoire de la maladie actuelle, antécédents pertinents"
                  className="text-base h-32"
                />
              </div>
              <div>
                <Label htmlFor="consultation-examen" className="text-lg font-semibold mb-3 block">Examen clinique</Label>
                <Textarea
                  id="consultation-examen"
                  value={consultationData.examen_clinique}
                  onChange={(e) => setConsultationData({...consultationData, examen_clinique: e.target.value})}
                  placeholder="Ce que vous avez constaté"
                  className="text-base h-32"
                />
              </div>

              {/* Dictée vocale */}
              <div className="space-y-3">
                {features.ai_media_enabled && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">Dicter dans :</span>
                    {[['anamnese', 'Anamnèse'], ['examen_clinique', 'Examen clinique']].map(([field, label]) => (
                      <Button
                        key={field}
                        variant={voiceField === field ? 'default' : 'outline'}
                        aria-pressed={voiceField === field}
                        onClick={() => setVoiceField(field)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                )}
                <VoiceDictation
                  patient={patient}
                  targetField={voiceField === 'anamnese' ? 'Anamnèse' : 'Examen clinique'}
                  // La transcription arrive après coup : on complète le texte actuel,
                  // pas celui du début de l'enregistrement.
                  onTranscript={(text) => appendTo(voiceField, text)}
                />
              </div>

              <Button variant="outline" onClick={() => setShowAIAssistant(true)}>
                <Sparkles />
                Relire mes notes avec l&apos;IA
              </Button>

              {/* Images / Photos */}
              <div>
                <Label className="text-lg font-semibold mb-3 block">Photos / Images cliniques</Label>
                <ImageAttachments
                  images={attachedImages}
                  onChange={setAttachedImages}
                  isUploading={isAddingPhoto}
                  onUploadingChange={setIsAddingPhoto}
                  patient={patient}
                />
              </div>

              {/* Diagnostic avec codes */}
              <div>
                <Label htmlFor="consultation-diagnostic" className="text-lg font-semibold mb-3 block">Diagnostic</Label>
                <Textarea
                  id="consultation-diagnostic"
                  value={consultationData.diagnostic}
                  onChange={(e) => setConsultationData({...consultationData, diagnostic: e.target.value})}
                  placeholder="Diagnostic posé"
                  className="text-base mb-3"
                  rows={2}
                />
                <Label className="text-sm font-medium mb-2 block text-slate-600">Codes CISP-2 / ICD-10</Label>
                <DiagnosisCodeSearch
                  value={diagnosisCodes}
                  onChange={setDiagnosisCodes}
                  codeSystem="both"
                />
              </div>
            </div>
          )}

          {/* Étape 3: Plan de soins */}
          {currentStep === 2 && (
            <div className="space-y-6">
            <div className="max-w-4xl mx-auto">
              <Label htmlFor="consultation-traitement" className="text-sm font-semibold mb-2 block">
                Traitement et conseils (texte libre)
              </Label>
              <Textarea
                id="consultation-traitement"
                value={consultationData.traitement}
                onChange={(e) => setConsultationData(prev => ({ ...prev, traitement: e.target.value }))}
                placeholder="Conduite à tenir, conseils remis au patient…"
                className="h-24"
              />
            </div>
            <CarePlanStep
              patient={patient}
              consultationData={consultationData}
              selectedMedications={selectedMedications}
              setSelectedMedications={setSelectedMedications}
              carePlanData={carePlanData}
              setCarePlanData={setCarePlanData}
              prescriptionSafety={prescriptionSafety}
              visitDay={visitDay}
            />
            </div>
          )}

          {/* Étape 4: Facturation */}
          {currentStep === 3 && (
            <div className="space-y-6 max-w-4xl mx-auto">
              {/* Choix tarif conventionné/non-conventionné */}
              <Card className="p-4 bg-slate-50">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="conventionne"
                        checked={isConventionne}
                        onCheckedChange={(checked) => setIsConventionne(checked)}
                      />
                      <label
                        htmlFor="conventionne"
                        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                      >
                        Prix conventionné
                      </label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="non-conventionne"
                        checked={!isConventionne}
                        onCheckedChange={(checked) => setIsConventionne(!checked)}
                      />
                      <label
                        htmlFor="non-conventionne"
                        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                      >
                        Prix personnel (non-conventionné)
                      </label>
                    </div>
                  </div>
                  {!isConventionne && (
                    <Badge variant="outline" className="bg-orange-100 text-orange-800 border-orange-300">
                      Tarif libre
                    </Badge>
                  )}
                </div>
                {currentUser?.is_conventionne === false && (
                  <p className="text-xs text-slate-500 mt-2">
                    Votre profil indique que vous êtes non-conventionné. Le tarif personnel est activé par défaut.
                  </p>
                )}
              </Card>

              {/* Sélecteur type de facturation eAttest / eFact */}
              <BillingTypeSelector invoiceType={invoiceType} onTypeChange={setInvoiceType} />

              <div>
                <Label className="text-lg font-semibold mb-3 block">Codes INAMI</Label>
                <NomenSearch 
                  onSelect={(code) => {
                    if (!selectedCodes.find(c => c.id === code.id)) {
                      // Ajouter avec les prix originaux et personnalisés
                      const honorarium = code.honorarium || 0;
                      setSelectedCodes([...selectedCodes, {
                        ...code,
                        honorarium: honorarium,
                        original_honorarium: honorarium,
                        custom_honorarium: honorarium,
                        is_custom_price: false
                      }]);
                    }
                  }} 
                  selectedCodes={selectedCodes}
                />
              </div>

              {/* Codes mémo / frais fixes non-INAMI */}
              <MemoCodeSelector
                selectedMemoCodes={selectedCodes.filter(c => c.is_memo)}
                onSelect={(memoItem) => {
                  if (!selectedCodes.find(c => c.id === memoItem.id)) {
                    setSelectedCodes([...selectedCodes, memoItem]);
                  }
                }}
                onRemove={(id) => setSelectedCodes(selectedCodes.filter(c => c.id !== id))}
              />

              {/* eTarification */}
              {selectedCodes.filter(c => !c.is_memo).length > 0 && (
                <ETarification
                  patient={patient}
                  // Toujours calculé depuis le tarif de départ : relancer le calcul
                  // cumulait les suppléments.
                  codes={selectedCodes.filter(c => !c.is_memo).map(c => ({ ...c, ...c.etar_base }))}
                  isConventionne={isConventionne}
                  onTariffResult={(results) => {
                    setSelectedCodes(prev => prev.map(code => {
                      if (code.is_memo) return code;
                      const tariff = results.find(r => r.code_id === code.id);
                      if (tariff && (tariff.changed || code.etar_base)) {
                        return {
                          ...code,
                          etar_base: code.etar_base || {
                            honorarium: code.honorarium,
                            original_honorarium: code.original_honorarium,
                            reimbursed: code.reimbursed,
                          },
                          honorarium: tariff.tarif_honoraire,
                          original_honorarium: tariff.tarif_honoraire,
                          reimbursed: tariff.tarif_remboursement,
                          etar_adjusted: true,
                        };
                      }
                      return code;
                    }));
                  }}
                />
              )}

              {selectedCodes.length > 0 && (
                <div className="space-y-3">
                  <Label className="text-lg font-semibold block">Prestations</Label>
                  {selectedCodes.map(code => {
                    const displayHonorarium = code.is_custom_price ? code.custom_honorarium : code.honorarium;
                    const isEditing = editingCodeId === code.id;
                    
                    return (
                      <Card key={code.id} className={`p-4 ${code.is_memo ? 'border-amber-300 bg-amber-50/50' : code.is_custom_price ? 'border-orange-300 bg-orange-50/50' : ''}`}>
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                              <Badge variant="outline" className={`font-mono text-base ${code.is_memo ? 'border-amber-400 text-amber-700' : ''}`}>
                                {code.code}
                              </Badge>
                              {code.is_memo ? (
                                <Badge className="bg-amber-100 text-amber-700 text-xs">Frais fixe</Badge>
                              ) : (
                                <Badge variant="secondary">{code.category}</Badge>
                              )}
                              {code.is_custom_price && (
                                <Badge variant="outline" className="bg-orange-100 text-orange-700 border-orange-300 text-xs">
                                  Prix modifié
                                </Badge>
                              )}
                            </div>
                            <p className="font-medium text-base">{code.title_fr}</p>
                            
                            {code.is_memo ? (
                              <div className="flex items-center gap-6 mt-2 text-sm">
                                <span className="text-slate-600">
                                  Montant: <strong>{formatAmount(code.honorarium)}</strong>
                                </span>
                                <span className="text-amber-600">
                                  Patient: <strong>{formatAmount(code.honorarium)}</strong> (non remboursable)
                                </span>
                              </div>
                            ) : isEditing && !isConventionne ? (
                              <div className="mt-3 p-3 bg-white rounded-lg border">
                                <Label htmlFor={`honoraire-${code.id}`} className="text-sm mb-2 block">Honoraire en euros</Label>
                                <div className="flex flex-wrap items-center gap-2">
                                  <Input
                                    id={`honoraire-${code.id}`}
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    step="0.01"
                                    autoFocus
                                    defaultValue={((code.custom_honorarium || 0) / 100).toFixed(2)}
                                    onChange={(e) => {
                                      const newValue = Math.max(0, Math.round((Number.parseFloat(e.target.value) || 0) * 100));
                                      setSelectedCodes(selectedCodes.map(c => 
                                        c.id === code.id 
                                          ? { ...c, custom_honorarium: newValue, is_custom_price: newValue !== c.original_honorarium }
                                          : c
                                      ));
                                    }}
                                    className="w-32"
                                  />
                                  <Button
                                    variant="outline"
                                    onClick={() => {
                                      setSelectedCodes(selectedCodes.map(c => 
                                        c.id === code.id 
                                          ? { ...c, custom_honorarium: c.original_honorarium, is_custom_price: false }
                                          : c
                                      ));
                                      setEditingCodeId(null);
                                    }}
                                  >
                                    Réinitialiser
                                  </Button>
                                  <Button onClick={() => setEditingCodeId(null)}>
                                    OK
                                  </Button>
                                </div>
                                <p className="text-sm text-slate-600 mt-2">
                                  Prix conventionné : {formatAmount(code.original_honorarium)}
                                </p>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 mt-2 text-sm">
                                <span className="text-slate-600">
                                  Honoraire : <strong className={!isConventionne && code.is_custom_price ? 'text-orange-600' : ''}>{formatAmount(isConventionne ? code.original_honorarium : displayHonorarium)}</strong>
                                </span>
                                <span className="text-green-600">
                                  Remboursé : <strong>{formatAmount(code.reimbursed)}</strong>
                                </span>
                                <span className="text-orange-600">
                                  Patient : <strong>{formatAmount(Math.max(0, (isConventionne ? code.original_honorarium : displayHonorarium) - (code.reimbursed || 0)))}</strong>
                                </span>
                                {!isConventionne && (
                                  <Button variant="ghost" onClick={() => setEditingCodeId(code.id)}>
                                    <Pencil />
                                    Modifier
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Retirer ${code.code}`}
                            onClick={() => setSelectedCodes(selectedCodes.filter(c => c.id !== code.id))}
                            className="text-red-500 hover:bg-red-50"
                          >
                            <X className="w-5 h-5" />
                          </Button>
                        </div>
                      </Card>
                    );
                  })}
                  <Card className="p-4 bg-blue-50 border-blue-200">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-lg font-semibold text-blue-900">Total des honoraires</span>
                        {!isConventionne && (
                          <p className="text-xs text-blue-700">Tarif personnel appliqué</p>
                        )}
                      </div>
                      <span className="text-2xl font-bold text-blue-900">{formatAmount(totalFacturation)}</span>
                    </div>
                    <p className="text-sm text-blue-800 mt-2">
                      À charge du patient : <strong>{formatAmount(totals.patient)}</strong>
                      {totals.insurance > 0 && <>, mutuelle : <strong>{formatAmount(totals.insurance)}</strong></>}
                    </p>
                  </Card>
                </div>
              )}

              {/* Mode de paiement */}
              {(selectedCodes.length > 0) && (
                <div className="space-y-3">
                  <Label className="text-lg font-semibold block">Mode de paiement</Label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {PAYMENT_METHODS.map(({ value, label, icon: Icon }) => (
                      <Button
                        key={value}
                        variant={paymentMethod === value ? 'default' : 'outline'}
                        aria-pressed={paymentMethod === value}
                        onClick={() => setPaymentMethod(value)}
                        className="h-auto min-h-16 flex-col gap-1 whitespace-normal py-2 [&_svg]:size-6"
                      >
                        <Icon />
                        {label}
                      </Button>
                    ))}
                  </div>

                  {paymentMethod === 'PAYCONIQ' && (
                    <PayconiqQR
                      amount={totals.patient}
                      patientName={patientName}
                      invoiceRef={paymentReference}
                      doctorIBAN={currentUser?.iban || ''}
                      doctorName={currentUser?.full_name || 'Dr.'}
                      onPaymentConfirmed={() => {
                        setPaymentMethod('PAYCONIQ');
                      }}
                    />
                  )}
                </div>
              )}

              {selectedCodes.length === 0 && (
                <p className="rounded-2xl bg-secondary p-5 text-center text-muted-foreground">
                  Aucune prestation encodée : aucune facture ne sera créée.
                </p>
              )}
            </div>
          )}

          {/* Étape 5: Résumé */}
          {currentStep === 4 && (
            <div className="space-y-6 max-w-4xl mx-auto">
              <Card className="p-5">
                <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                  <FileText className="w-6 h-6 text-primary" />
                  À vérifier avant d&apos;enregistrer
                </h2>
                <div className="space-y-3 text-base">
                  {[
                    ['Motif', consultationData.motif || 'À compléter'],
                    ['Anamnèse', consultationData.anamnese],
                    ['Constantes', vitalsText(vitalSigns)],
                    ['Examen clinique', consultationData.examen_clinique],
                    ['Photos', attachedImages.length > 0 && String(attachedImages.length)],
                    ['Diagnostic', [consultationData.diagnostic, ...diagnosisCodes.map((c) => [c.code, c.label || c.description].filter(Boolean).join(' '))].filter(Boolean).join(', ')],
                  ].filter(([, value]) => value).map(([label, value]) => (
                    <div key={label}>
                      <span className="font-semibold text-slate-700">{label}</span>
                      <p className="whitespace-pre-wrap break-words">{value}</p>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Plan de soins */}
              {(selectedMedications.length > 0 || consultationData.traitement || carePlanData.non_drug_treatment || carePlanData.lab_orders || carePlanData.certificate_type || carePlanData.followup_notes || carePlanData.followup_delay || carePlanData.referral_specialty || carePlanData.referral_notes) && (
                <Card className="p-5">
                  <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <FileText className="w-5 h-5" />
                    Plan de soins
                  </h3>
                  <div className="space-y-4">
                    {selectedMedications.length > 0 && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-2">Prescriptions ({selectedMedications.length})</p>
                        {selectedMedications.map(med => (
                          <div key={med.id} className="p-3 bg-slate-50 rounded-lg mb-1">
                            <p className="font-semibold">{med.product_name}</p>
                            <p className="text-sm text-slate-600">
                              {[med.dosage_prescribed, med.frequency || 'posologie à compléter', med.duration].filter(Boolean).join(', ')}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                    {consultationData.traitement && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">Traitement et conseils</p>
                        <p className="text-sm whitespace-pre-wrap bg-slate-50 p-3 rounded-lg">{consultationData.traitement}</p>
                      </div>
                    )}
                    {carePlanData.non_drug_treatment && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">Traitement non-médicamenteux</p>
                        <p className="text-sm whitespace-pre-wrap bg-slate-50 p-3 rounded-lg">{carePlanData.non_drug_treatment}</p>
                      </div>
                    )}
                    {carePlanData.lab_orders && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">Examens complémentaires</p>
                        <p className="text-sm whitespace-pre-wrap bg-slate-50 p-3 rounded-lg">{carePlanData.lab_orders}</p>
                      </div>
                    )}
                    {carePlanData.certificate_type && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">
                          {CERTIFICATE_LABELS[carePlanData.certificate_type]}
                          {carePlanData.certificate_type === 'arret_travail' && carePlanData.cert_end_date && `, jusqu'au ${formatDate(carePlanData.cert_end_date)} inclus`}
                        </p>
                        {carePlanData.certificate_notes && <p className="text-sm bg-slate-50 p-3 rounded-lg">{carePlanData.certificate_notes}</p>}
                      </div>
                    )}
                    {(carePlanData.followup_delay || carePlanData.followup_notes) && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">Suivi : {carePlanData.followup_delay || 'consignes'}</p>
                        {carePlanData.followup_notes && <p className="text-sm bg-slate-50 p-3 rounded-lg">{carePlanData.followup_notes}</p>}
                      </div>
                    )}
                    {(carePlanData.referral_specialty || carePlanData.referral_notes) && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">Renvoi : {carePlanData.referral_specialty || 'spécialiste'}</p>
                        {carePlanData.referral_notes && <p className="text-sm bg-slate-50 p-3 rounded-lg">{carePlanData.referral_notes}</p>}
                      </div>
                    )}
                  </div>
                </Card>
              )}

              {selectedCodes.length > 0 && (
                <Card className="p-5">
                  <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <Euro className="w-5 h-5" />
                    Facturation ({selectedCodes.length} {selectedCodes.length > 1 ? 'prestations' : 'prestation'})
                  </h3>
                  <div className="space-y-2">
                    {selectedCodes.map(code => (
                      <div key={code.id} className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                        <div>
                          <Badge variant="outline" className="mr-2">{code.code}</Badge>
                          <span className="font-medium">{code.title_fr}</span>
                        </div>
                        <span className="font-bold">{formatAmount(lineAmount(code, isConventionne))}</span>
                      </div>
                    ))}
                    <div className="flex justify-between items-center p-4 bg-blue-100 rounded-lg border-2 border-blue-300">
                      <span className="text-lg font-bold text-blue-900">Total</span>
                      <span className="text-2xl font-bold text-blue-900">{formatAmount(totalFacturation)}</span>
                    </div>
                  </div>
                </Card>
              )}
            </div>
          )}
        </div>

        {/* Footer avec navigation */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-3 sm:px-6">
          <Button variant="outline" size="lg" onClick={goBack} disabled={currentStep === 0} aria-label="Précédent">
            <ArrowLeft />
            <span className="hidden sm:inline">Précédent</span>
          </Button>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isLastStep && (
              <Button variant="outline" size="lg" onClick={() => setShowReportGenerator(true)}>
                <FileText /> Rapport PDF
              </Button>
            )}
            {/* À chaque étape : une visite simple n'oblige pas à passer par les cinq. */}
            <Button variant={isLastStep ? 'default' : 'outline'} size="lg" onClick={handleSave} disabled={isSaving || isAddingPhoto || !!conflict}>
              {isSaving || isAddingPhoto ? <Loader2 className="animate-spin" /> : <Save />}
              {isSaving ? 'Enregistrement' : isAddingPhoto ? 'Ajout de la photo' : 'Enregistrer'}
            </Button>
            {!isLastStep && (
              <Button size="lg" onClick={goNext} disabled={isSaving}>
                Suivant
                <ArrowRight />
              </Button>
            )}
          </div>
        </div>
        </>
        )}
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
        />
      )}

      {/* Modal Assistant IA */}
      {showAIAssistant && (
        <AIConsultationAssistant
          isOpen={showAIAssistant}
          onClose={() => setShowAIAssistant(false)}
          patient={patient}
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

      {/* Modal Templates */}
      {showTemplates && (
        <ConsultationTemplates
          isOpen={showTemplates}
          onClose={() => setShowTemplates(false)}
          onSelectTemplate={(template) => {
            const content = template.content || {};
            setConsultationData(prev => ({
              ...prev,
              motif: prev.motif || content.motif || '',
              anamnese: addText(prev.anamnese, content.anamnese),
              examen_clinique: addText(prev.examen_clinique, content.examen_clinique),
              diagnostic: addText(prev.diagnostic, content.diagnostic),
              traitement: addText(prev.traitement, content.prescriptions)
            }));
            toast.info('Modèle ajouté à la suite de vos notes', {
              description: 'Relisez l\'examen clinique : gardez seulement ce que vous avez constaté.',
            });
          }}
        />
      )}
      </DialogContent>
      </Dialog>
      );
      }