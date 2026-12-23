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
  CheckCircle, 
  ArrowRight, 
  ArrowLeft,
  Clock,
  Save,
  X,
  Pencil,
  Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import NomenSearch from '../nomenclature/NomenSearch';
import ETarification from '../facturation/ETarification';
import PayconiqQR from '../facturation/PayconiqQR';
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
import { searchICPC2, ICPC2_CHAPTERS } from '@/lib/icpc2Data';
import { isSimulated } from '@/lib/integrationStatus';
import { printHtml } from '@/lib/printHtml';
import { confirmPrescriptionSafety } from '../prescriptions/drugSafety';
import { usePrescriptionSafety } from '../prescriptions/usePatientSafetyData';
import { generateInvoiceNumber } from '../facturation/invoiceUtils';
import { buildCertificatePdf, CERTIFICATE_LABELS } from './certificatePdf';
import { receiptHtml } from './receiptHtml';
import {
  consultationPayload,
  invoiceTotals,
  lineAmount,
  prescriptionMedications,
  vitalSignsPayload,
} from './consultationPayload';

// Étapes du workflow
const STEPS = [
  { id: 'motif', label: 'Motif', icon: Clock },
  { id: 'examen', label: 'Examen', icon: Stethoscope },
  { id: 'plan', label: 'Plan de soins', icon: FileText },
  { id: 'facturation', label: 'Facturation', icon: Euro },
  { id: 'resume', label: 'Résumé', icon: CheckCircle }
];

/**
 * L'assistant est démonté à la fermeture : la consultation suivante repart d'une
 * saisie vide. Il restait auparavant monté avec les données de la précédente,
 * qu'un second « Enregistrer » dupliquait.
 */
export default function ConsultationWorkflow({ isOpen, ...props }) {
  if (!isOpen) return null;
  return <ConsultationDialog key={props.patient?.id} isOpen {...props} />;
}

function ConsultationDialog({ patient, isOpen, onClose }) {
  const queryClient = useQueryClient();
  const [currentStep, setCurrentStep] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  
  // Données de la consultation
  // Format SOAP (Subjectif / Objectif / Assessment / Plan)
  // Standard international de documentation médicale
  const [consultationData, setConsultationData] = useState({
    // S — Subjectif : ce que dit le patient
    motif: '',
    icpc2_code: '',
    icpc2_label: '',
    anamnese: '',           // Histoire de la maladie actuelle
    antecedents_pertinents: '', // Antécédents pertinents pour cette consultation
    // O — Objectif : ce que le médecin observe/mesure
    examen_clinique: '',
    // A — Assessment : évaluation diagnostique
    diagnostic: '',         // Diagnostic principal (CIM-10 ou texte libre)
    diagnostic_differentiel: '', // Diagnostics alternatifs envisagés
    // P — Plan : ce que le médecin décide
    traitement: '',         // Traitement médicamenteux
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
  const [attachedImages, setAttachedImages] = useState([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [activeVoiceField, setActiveVoiceField] = useState(null);
  const [showReportGenerator, setShowReportGenerator] = useState(false);
  const [showAIAssistant, setShowAIAssistant] = useState(false);
  const [showProtocols, setShowProtocols] = useState(false);
  const [activeProtocol, setActiveProtocol] = useState(null);
  
  const [selectedMedications, setSelectedMedications] = useState([]);
  const [carePlanData, setCarePlanData] = useState({
    non_drug_treatment: '',
    lab_orders: '',
    lab_clinical_info: '',
    certificate_type: '',
    cert_start_date: '',
    cert_end_date: '',
    certificate_notes: '',
    followup_delay: '',
    followup_notes: '',
    referral_specialty: '',
    referral_notes: ''
  });
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [isConventionne, setIsConventionne] = useState(true);
  const [editingCodeId, setEditingCodeId] = useState(null);
  const [printInvoice, setPrintInvoice] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [showPayconiq, setShowPayconiq] = useState(false);
  const [invoiceType, setInvoiceType] = useState('EFACT');
  const [paymentReference] = useState(() => Date.now().toString().slice(-10));

  const prescriptionSafety = usePrescriptionSafety(patient, selectedMedications);

  // Enregistrements déjà créés. Si une étape échoue, le nouvel essai reprend où
  // il s'est arrêté au lieu de créer une seconde consultation.
  const saved = useRef({ lines: new Set() });

  // Auto-save draft
  const { hasDraft, draftData, saveDraft, flushDraft, clearDraft, dismissDraft } = useConsultationDraft(patient?.id);

  const restoreDraft = () => {
    if (!draftData) return;
    if (draftData.consultationData) setConsultationData(draftData.consultationData);
    if (draftData.vitalSigns) setVitalSigns(draftData.vitalSigns);
    if (draftData.diagnosisCodes) setDiagnosisCodes(draftData.diagnosisCodes);
    if (draftData.selectedMedications) setSelectedMedications(draftData.selectedMedications);
    if (draftData.carePlanData) setCarePlanData(draftData.carePlanData);
    if (draftData.selectedCodes) setSelectedCodes(draftData.selectedCodes);
    if (draftData.attachedImages) setAttachedImages(draftData.attachedImages);
    if (typeof draftData.currentStep === 'number') setCurrentStep(draftData.currentStep);
    dismissDraft();
    toast.success('Brouillon restauré');
  };

  // Persist draft on every change (debounced)
  useEffect(() => {
    if (!isOpen || !patient?.id) return;
    // Only save if the user has actually entered something
    if (!consultationData.motif && selectedMedications.length === 0 && selectedCodes.length === 0) return;
    saveDraft({
      consultationData,
      vitalSigns,
      diagnosisCodes,
      selectedMedications,
      carePlanData,
      selectedCodes,
      attachedImages,
      currentStep
    });
  }, [consultationData, vitalSigns, diagnosisCodes, selectedMedications, carePlanData, selectedCodes, attachedImages, currentStep, isOpen, patient?.id, saveDraft]);

  const handleClose = () => {
    flushDraft();
    onClose();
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

  /** Renvoie l'étape à corriger et le message, ou null si tout est complet. */
  const findProblem = () => {
    if (!consultationData.motif.trim()) return { step: 0, message: 'Le motif de consultation est requis' };
    const incomplete = selectedMedications.find(m => !m.frequency?.trim());
    if (incomplete) return { step: 2, message: `Indiquez la posologie de ${incomplete.product_name}` };
    if (carePlanData.certificate_type === 'arret_travail') {
      const start = carePlanData.cert_start_date || format(new Date(), 'yyyy-MM-dd');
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
    if (selectedMedications.length > 0 && !saved.current.prescription
      && !confirmPrescriptionSafety(prescriptionSafety.safety, prescriptionSafety)) return;
    saveMutation.mutate();
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      setIsSaving(true);
      const doctor = await base44.auth.me();
      const done = saved.current;
      const now = new Date();
      done.at ??= now.toISOString();
      const today = format(now, 'yyyy-MM-dd');

      // 1. Consultation. Un nouvel essai met à jour celle déjà créée, pour ne pas
      //    perdre une correction faite entre-temps.
      const consultation = consultationPayload({
        data: consultationData,
        diagnosisCodes,
        images: attachedImages,
        medications: selectedMedications,
        carePlan: carePlanData,
        patientId: patient.id,
        doctorEmail: doctor.email,
        at: done.at,
      });
      if (done.consultationId) {
        await base44.entities.Consultation.update(done.consultationId, consultation);
      } else {
        done.consultationId = (await base44.entities.Consultation.create(consultation)).id;
      }

      // 2. Constantes vitales
      const vitals = vitalSignsPayload(vitalSigns, {
        patientId: patient.id,
        consultationId: done.consultationId,
        measuredBy: doctor.email,
        at: done.at,
      });
      if (vitals && !done.vitals) {
        await base44.entities.VitalSigns.create(vitals);
        done.vitals = true;
      }

      // 3. Certificat : un vrai PDF à imprimer et signer, classé dans le dossier
      if (carePlanData.certificate_type && !done.certificate) {
        const type = carePlanData.certificate_type;
        const file = buildCertificatePdf({
          type,
          startDate: carePlanData.cert_start_date || today,
          endDate: carePlanData.cert_end_date,
          notes: carePlanData.certificate_notes,
          patientName,
          birthDate: patient.birthDate,
          doctor,
        });
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        await base44.entities.PatientDocument.create({
          patient_id: patient.id,
          consultation_id: done.consultationId,
          file_url,
          file_name: file.name,
          file_type: file.type,
          file_size: file.size,
          document_type: 'certificat',
          title: CERTIFICATE_LABELS[type] || 'Certificat médical',
          description: carePlanData.certificate_notes || '',
          document_date: today,
          medecin_email: doctor.email,
        });
        done.certificate = true;
      }

      // 4. Prescription, créée une seule fois. Quand Recip-e sera connecté, la
      //    fonction serveur enverra ET enregistrera l'ordonnance.
      if (selectedMedications.length > 0 && !done.prescription) {
        const medicaments = prescriptionMedications(selectedMedications);
        const niss = getNISS(patient);
        if (niss && !isSimulated('recipE')) {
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
        } else {
          await base44.entities.Prescription.create({
            patient_id: patient.id,
            medecin_email: doctor.email,
            date_prescription: done.at,
            medicaments,
            statut_recip_e: 'Brouillon',
          });
        }
        done.prescription = true;
      }

      // 5. Facture et lignes
      if (selectedCodes.length > 0) {
        const totals = invoiceTotals(selectedCodes, { conventioned: isConventionne, type: invoiceType });
        const [insurance] = await base44.entities.Assurabilite
          .filter({ patient_id: patient.id }, '-last_checked_at', 1)
          .catch(() => []);
        const invoice = {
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
          patient_contribution: totals.patient,
          insurance_contribution: totals.insurance,
          invoice_date: today,
          ...(paymentMethod === 'PAYCONIQ' ? { payconiq_reference: paymentReference } : {}),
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
        if (done.invoice) {
          await base44.entities.Invoice.update(done.invoice.id, invoice);
          done.invoice = { ...done.invoice, ...invoice };
        } else {
          done.invoice = await base44.entities.Invoice.create({
            invoice_number: generateInvoiceNumber('FA'),
            ...invoice,
          });
        }

        for (const code of selectedCodes) {
          if (done.lines.has(code.id)) continue;
          await base44.entities.InvoiceLine.create({
            invoice_id: done.invoice.id,
            nomenclature_code: code.code,
            nomenclature_label: code.title_fr,
            quantity: 1,
            unit_price: lineAmount(code, isConventionne),
            amount: lineAmount(code, isConventionne),
            date_prestation: today,
          });
          done.lines.add(code.id);
        }
      }

      return { invoice: done.invoice, doctor };
    },
    onSuccess: (result) => {
      clearDraft(); // Remove draft on successful save
      // La consultation touche presque toutes les listes du dossier et de la
      // facturation : tout est rafraîchi.
      queryClient.invalidateQueries();
      toast.success('Consultation enregistrée', selectedMedications.length > 0 && isSimulated('recipE')
        ? { description: 'Recip-e n\'est pas connecté : remettez l\'ordonnance papier au patient.' }
        : undefined);
      if (printInvoice && result.invoice) {
        printHtml(receiptHtml({
          invoice: result.invoice,
          codes: selectedCodes,
          conventioned: isConventionne,
          doctor: result.doctor,
          patientName,
          niss: getNISS(patient),
        }));
      }
      onClose();
    },
    onError: (error) => {
      toast.error('L\'enregistrement n\'est pas complet', {
        description: saved.current.consultationId
          ? 'La consultation est enregistrée, mais pas toute la suite. Cliquez à nouveau sur Enregistrer : rien ne sera créé en double.'
          : 'Rien n\'a été enregistré. Votre saisie est conservée, réessayez.',
      });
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

  const canGoNext = () => {
    switch(currentStep) {
      case 0: return consultationData.motif.trim().length > 0;
      default: return true;
    }
  };

  const formatAmount = (cents) => {
    if (!cents) return '0,00 €';
    return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
  };

  const totals = invoiceTotals(selectedCodes, { conventioned: isConventionne, type: invoiceType });
  const totalFacturation = totals.total;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isSaving) handleClose(); }}>
      <DialogContent className="max-w-6xl max-h-[95vh] p-0 gap-0" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader className="px-6 pt-6 pb-4 border-b bg-gradient-to-r from-blue-50 to-indigo-50">
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-2xl font-bold text-blue-900">
                Nouvelle Consultation
              </DialogTitle>
              <p className="text-sm text-blue-700 mt-1">
                {patientName}
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* Draft recovery banner */}
        {hasDraft && <DraftRecoveryBanner draftData={draftData} onRestore={restoreDraft} onDiscard={dismissDraft} />}

        {/* Stepper */}
        <div className="px-6 py-4 border-b bg-slate-50">
          <div className="flex items-center justify-between max-w-4xl mx-auto">
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              const isActive = index === currentStep;
              const isCompleted = index < currentStep;
              
              return (
                <React.Fragment key={step.id}>
                  <button
                    onClick={() => setCurrentStep(index)}
                    className={`flex flex-col items-center gap-2 transition-all ${
                      isActive ? 'scale-110' : 'opacity-60 hover:opacity-100'
                    }`}
                  >
                    <div className={`w-16 h-16 rounded-full flex items-center justify-center transition-all ${
                      isCompleted ? 'bg-green-500 text-white' :
                      isActive ? 'bg-blue-600 text-white shadow-lg' :
                      'bg-white border-2 border-slate-300 text-slate-400'
                    }`}>
                      {isCompleted ? (
                        <CheckCircle className="w-8 h-8" />
                      ) : (
                        <Icon className="w-8 h-8" />
                      )}
                    </div>
                    <span className={`text-sm font-semibold ${
                      isActive ? 'text-blue-900' : 'text-slate-600'
                    }`}>
                      {step.label}
                    </span>
                  </button>
                  {index < STEPS.length - 1 && (
                    <div className={`flex-1 h-1 mx-4 rounded transition-all ${
                      isCompleted ? 'bg-green-500' : 'bg-slate-300'
                    }`} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Contenu */}
        <div className="overflow-y-auto px-6 py-6" style={{ maxHeight: 'calc(95vh - 280px)' }}>
          {/* Étape 1: Motif */}
          {currentStep === 0 && (
            <div className="space-y-6 max-w-3xl mx-auto">
              <div className="flex justify-end gap-2">
                <Button 
                  variant="outline" 
                  onClick={() => setShowProtocols(true)}
                  className="gap-2 bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100"
                >
                  <Stethoscope className="w-4 h-4" />
                  Protocole de soins
                </Button>
                <Button 
                  variant="outline" 
                  onClick={() => setShowTemplates(true)}
                  className="gap-2"
                >
                  <FileText className="w-4 h-4" />
                  Utiliser un template
                </Button>
              </div>
              {/* Code ICPC-2 */}
              <div>
                <Label className="text-sm font-semibold mb-2 block">
                  Code ICPC-2
                  <span className="ml-2 text-xs font-normal text-slate-400">
                    (Classification internationale MG — recommandé SSMG/WVVH)
                  </span>
                </Label>
                <div className="relative">
                  <Input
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
                            <p className="text-sm">{item.label}</p>
                            <p className="text-xs text-slate-400">{ICPC2_CHAPTERS[item.chapter]}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {consultationData.icpc2_code && (
                  <p className="text-xs text-blue-600 mt-1">
                    Code sélectionné : <strong>{consultationData.icpc2_code}</strong> — {consultationData.icpc2_label}
                  </p>
                )}
              </div>

              <div>
                <Label className="text-lg font-semibold mb-3 block">Motif de consultation</Label>
                <Textarea
                  value={consultationData.motif}
                  onChange={(e) => setConsultationData({...consultationData, motif: e.target.value})}
                  placeholder="Décrivez le motif en texte libre (complète le code ICPC-2)…"
                  className="text-lg h-24 resize-none"
                  autoFocus
                />
              </div>
            </div>
          )}

          {/* Étape 2: Examen */}
          {currentStep === 1 && (
            <div className="space-y-6 max-w-3xl mx-auto">
              {/* Bouton Assistant IA */}
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  onClick={() => setShowAIAssistant(true)}
                  className="gap-2 bg-purple-50 border-purple-200 text-purple-700 hover:bg-purple-100"
                >
                  <Sparkles className="w-4 h-4" />
                  Assistant IA - Générer notes
                </Button>
              </div>

              {/* Constantes vitales */}
              <VitalSignsInput
                data={vitalSigns}
                onChange={setVitalSigns}
                patientBirthDate={patient?.birthDate}
              />

              {/* Dictée vocale */}
              <VoiceDictation
                targetField={activeVoiceField === 'examen' ? 'Examen clinique' : 'Anamnèse'}
                onTranscript={(text) => {
                  // La transcription arrive après coup : on complète le texte actuel,
                  // pas celui du début de l'enregistrement.
                  const field = activeVoiceField === 'examen' ? 'examen_clinique' : 'anamnese';
                  setConsultationData(prev => ({
                    ...prev,
                    [field]: [prev[field], text].filter(Boolean).join('\n'),
                  }));
                }}
              />

              <div>
                <div className="flex items-center justify-between mb-3">
                  <Label className="text-lg font-semibold">Anamnèse</Label>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => setActiveVoiceField('anamnese')}
                    className="text-purple-600"
                  >
                    🎤 Dicter
                  </Button>
                </div>
                <Textarea
                  value={consultationData.anamnese}
                  onChange={(e) => setConsultationData({...consultationData, anamnese: e.target.value})}
                  placeholder="Histoire de la maladie actuelle, antécédents pertinents..."
                  className="text-base h-32 resize-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <Label className="text-lg font-semibold">Examen clinique</Label>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => setActiveVoiceField('examen')}
                    className="text-purple-600"
                  >
                    🎤 Dicter
                  </Button>
                </div>
                <Textarea
                  value={consultationData.examen_clinique}
                  onChange={(e) => setConsultationData({...consultationData, examen_clinique: e.target.value})}
                  placeholder="Constats de l'examen physique..."
                  className="text-base h-32 resize-none"
                  autoFocus
                />
              </div>

              {/* Images / Photos */}
              <div>
                <Label className="text-lg font-semibold mb-3 block">📷 Photos / Images cliniques</Label>
                <ImageAttachments
                  images={attachedImages}
                  onChange={setAttachedImages}
                  patientId={patient?.id}
                />
              </div>

              {/* Diagnostic avec codes */}
              <div>
                <Label className="text-lg font-semibold mb-3 block">Diagnostic</Label>
                <Input
                  value={consultationData.diagnostic}
                  onChange={(e) => setConsultationData({...consultationData, diagnostic: e.target.value})}
                  placeholder="Diagnostic posé..."
                  className="text-base h-12 mb-3"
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
            />
            </div>
          )}

          {/* Étape 4: Facturation */}
          {currentStep === 3 && (
            <div className="space-y-6 max-w-4xl mx-auto">
              {/* Choix tarif conventionné/non-conventionné */}
              <Card className="p-4 bg-slate-50">
                <div className="flex items-center justify-between">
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
                    ⚠️ Votre profil indique que vous êtes non-conventionné. Le tarif personnel est activé par défaut.
                  </p>
                )}
              </Card>

              {/* Sélecteur type de facturation eAttest / eFact */}
              <div className="border-2 border-dashed border-indigo-300 rounded-xl p-1">
                <BillingTypeSelector
                  invoiceType={invoiceType}
                  onTypeChange={setInvoiceType}
                  isTiersPayant={!!patient?.mutuelle}
                />
              </div>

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
                    const displayPatientShare = displayHonorarium - (code.reimbursed || 0);
                    const isEditing = editingCodeId === code.id;
                    
                    return (
                      <Card key={code.id} className={`p-4 ${code.is_memo ? 'border-amber-300 bg-amber-50/50' : code.is_custom_price ? 'border-orange-300 bg-orange-50/50' : ''}`}>
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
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
                                <Label className="text-sm mb-2 block">Modifier l'honoraire (en centimes)</Label>
                                <div className="flex items-center gap-2">
                                  <Input
                                    type="number"
                                    value={code.custom_honorarium}
                                    onChange={(e) => {
                                      const newValue = parseInt(e.target.value) || 0;
                                      setSelectedCodes(selectedCodes.map(c => 
                                        c.id === code.id 
                                          ? { ...c, custom_honorarium: newValue, is_custom_price: newValue !== c.original_honorarium }
                                          : c
                                      ));
                                    }}
                                    className="w-32"
                                  />
                                  <span className="text-sm text-slate-500">
                                    = {formatAmount(code.custom_honorarium)}
                                  </span>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setSelectedCodes(selectedCodes.map(c => 
                                        c.id === code.id 
                                          ? { ...c, custom_honorarium: c.original_honorarium, is_custom_price: false }
                                          : c
                                      ));
                                    }}
                                  >
                                    Réinitialiser
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() => setEditingCodeId(null)}
                                  >
                                    OK
                                  </Button>
                                </div>
                                <p className="text-xs text-slate-500 mt-2">
                                  Prix conventionné: {formatAmount(code.original_honorarium)}
                                </p>
                              </div>
                            ) : (
                              <div className="flex items-center gap-6 mt-2 text-sm">
                                <span className="text-slate-600">
                                  Honoraire: <strong className={!isConventionne && code.is_custom_price ? 'text-orange-600' : ''}>{formatAmount(isConventionne ? code.original_honorarium : displayHonorarium)}</strong>
                                </span>
                                <span className="text-green-600">
                                  Remboursé: <strong>{formatAmount(code.reimbursed)}</strong>
                                </span>
                                <span className="text-orange-600">
                                  Patient: <strong>{formatAmount(Math.max(0, (isConventionne ? code.original_honorarium : displayHonorarium) - (code.reimbursed || 0)))}</strong>
                                </span>
                                {!isConventionne && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setEditingCodeId(code.id)}
                                    className="h-7 px-2"
                                  >
                                    <Pencil className="w-3 h-3 mr-1" />
                                    Modifier
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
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
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-lg font-semibold text-blue-900">Total Honoraires</span>
                        {!isConventionne && (
                          <p className="text-xs text-blue-700">Tarif personnel appliqué</p>
                        )}
                      </div>
                      <span className="text-2xl font-bold text-blue-900">{formatAmount(totalFacturation)}</span>
                    </div>
                    <p className="text-sm text-blue-800 mt-2">
                      À charge du patient : <strong>{formatAmount(totals.patient)}</strong>
                      {totals.insurance > 0 && <> · mutuelle : <strong>{formatAmount(totals.insurance)}</strong></>}
                    </p>
                  </Card>
                </div>
              )}

              {/* Mode de paiement */}
              {(selectedCodes.length > 0) && (
                <div className="space-y-3">
                  <Label className="text-lg font-semibold block">Mode de paiement</Label>
                  <div className="grid grid-cols-4 gap-3">
                    {[
                      { value: 'CARD', label: 'Bancontact', icon: '💳' },
                      { value: 'CASH', label: 'Espèces', icon: '💶' },
                      { value: 'BANK', label: 'Virement', icon: '🏦' },
                      { value: 'PAYCONIQ', label: 'Payconiq QR', icon: '📱' },
                    ].map(method => (
                      <Button
                        key={method.value}
                        variant={paymentMethod === method.value ? 'default' : 'outline'}
                        onClick={() => {
                          setPaymentMethod(method.value);
                          setShowPayconiq(method.value === 'PAYCONIQ');
                        }}
                        className="h-16 flex flex-col gap-1"
                      >
                        <span className="text-lg">{method.icon}</span>
                        <span className="text-xs">{method.label}</span>
                      </Button>
                    ))}
                  </div>

                  {/* Payconiq QR display */}
                  {showPayconiq && (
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
                <Card className="p-12 text-center border-dashed">
                  <Euro className="w-16 h-16 mx-auto mb-4 text-slate-300" />
                  <p className="text-slate-500 text-lg">
                    Aucune prestation facturée
                  </p>
                  <p className="text-sm text-slate-400 mt-2">
                    Ajoutez des codes INAMI pour facturer cette consultation
                  </p>
                </Card>
              )}
            </div>
          )}

          {/* Étape 5: Résumé */}
          {currentStep === 4 && (
            <div className="space-y-6 max-w-4xl mx-auto">
              <Card className="p-6 bg-gradient-to-r from-green-50 to-emerald-50 border-green-200">
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-16 h-16 rounded-full bg-green-500 flex items-center justify-center">
                    <CheckCircle className="w-10 h-10 text-white" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-green-900">Résumé de la consultation</h2>
                    <p className="text-green-700">Vérifiez les informations avant d'enregistrer</p>
                  </div>
                </div>
              </Card>

              <Card className="p-6">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <FileText className="w-5 h-5" />
                  Détails de la consultation
                </h3>
                <div className="space-y-3 text-base">
                  <div>
                    <span className="font-semibold text-slate-700">Motif:</span>
                    <p className="text-slate-900 mt-1">{consultationData.motif || '-'}</p>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Examen clinique:</span>
                    <p className="text-slate-900 mt-1">{consultationData.examen_clinique || '-'}</p>
                  </div>
                  {consultationData.diagnostic && (
                    <div>
                      <span className="font-semibold text-slate-700">Diagnostic:</span>
                      <p className="text-slate-900 mt-1">{consultationData.diagnostic}</p>
                    </div>
                  )}
                </div>
              </Card>

              {/* Plan de soins */}
              {(selectedMedications.length > 0 || consultationData.traitement || carePlanData.non_drug_treatment || carePlanData.lab_orders || carePlanData.certificate_type || carePlanData.followup_notes || carePlanData.followup_delay || carePlanData.referral_notes) && (
                <Card className="p-6">
                  <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <FileText className="w-5 h-5" />
                    Plan de soins
                  </h3>
                  <div className="space-y-4">
                    {selectedMedications.length > 0 && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-2">💊 Prescriptions ({selectedMedications.length})</p>
                        {selectedMedications.map(med => (
                          <div key={med.id} className="p-3 bg-slate-50 rounded-lg mb-1">
                            <p className="font-semibold">{med.product_name}</p>
                            <p className="text-sm text-slate-600">
                              {med.dosage_prescribed} • {med.frequency} • {med.duration}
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
                        <p className="font-semibold text-sm text-slate-600 mb-1">🩺 Traitement non-médicamenteux</p>
                        <p className="text-sm whitespace-pre-wrap bg-slate-50 p-3 rounded-lg">{carePlanData.non_drug_treatment}</p>
                      </div>
                    )}
                    {carePlanData.lab_orders && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">🔬 Examens complémentaires</p>
                        <p className="text-sm whitespace-pre-wrap bg-slate-50 p-3 rounded-lg">{carePlanData.lab_orders}</p>
                      </div>
                    )}
                    {carePlanData.certificate_type && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">📄 Certificat: {carePlanData.certificate_type}</p>
                        {carePlanData.certificate_notes && <p className="text-sm bg-slate-50 p-3 rounded-lg">{carePlanData.certificate_notes}</p>}
                      </div>
                    )}
                    {(carePlanData.followup_delay || carePlanData.followup_notes) && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">📅 Suivi: {carePlanData.followup_delay || ''}</p>
                        {carePlanData.followup_notes && <p className="text-sm bg-slate-50 p-3 rounded-lg">{carePlanData.followup_notes}</p>}
                      </div>
                    )}
                    {carePlanData.referral_notes && (
                      <div>
                        <p className="font-semibold text-sm text-slate-600 mb-1">📨 Référé: {carePlanData.referral_specialty || 'Spécialiste'}</p>
                        <p className="text-sm bg-slate-50 p-3 rounded-lg">{carePlanData.referral_notes}</p>
                      </div>
                    )}
                  </div>
                </Card>
              )}

              {selectedCodes.length > 0 && (
                <Card className="p-6">
                  <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <Euro className="w-5 h-5" />
                    Facturation ({selectedCodes.length} codes)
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
        <div className="px-6 py-4 border-t bg-slate-50 flex items-center justify-between">
          <Button
            variant="outline"
            size="lg"
            onClick={goBack}
            disabled={currentStep === 0}
            className="text-base h-12 min-w-32"
          >
            <ArrowLeft className="w-5 h-5 mr-2" />
            Précédent
          </Button>

          <div className="flex items-center gap-4">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="print-invoice"
                checked={printInvoice}
                onCheckedChange={(checked) => setPrintInvoice(checked)}
              />
              <label
                htmlFor="print-invoice"
                className="text-sm text-slate-600 cursor-pointer"
              >
                Imprimer la facture
              </label>
            </div>
            <div className="text-sm text-slate-500">
              Étape {currentStep + 1} sur {STEPS.length}
            </div>
          </div>

          {currentStep < STEPS.length - 1 ? (
            <Button
              size="lg"
              onClick={goNext}
              disabled={!canGoNext()}
              className="text-base h-12 min-w-32 bg-blue-600 hover:bg-blue-700"
            >
              Suivant
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          ) : (
            <Button
              size="lg"
              onClick={handleSave}
              disabled={isSaving}
              className="text-base h-12 min-w-32 bg-green-600 hover:bg-green-700"
            >
              {isSaving ? (
                <>
                  <Save className="w-5 h-5 mr-2 animate-spin" />
                  Enregistrement...
                </>
              ) : (
                <>
                  <Save className="w-5 h-5 mr-2" />
                  Enregistrer
                </>
              )}
            </Button>
          )}
        </div>
      {/* Bouton export PDF dans le résumé */}
      {currentStep === STEPS.length - 1 && (
        <div className="fixed bottom-24 right-8">
          <Button
            variant="outline"
            onClick={() => setShowReportGenerator(true)}
            className="gap-2 shadow-lg"
          >
            <FileText className="w-4 h-4" />
            Exporter en PDF
          </Button>
        </div>
      )}

      {/* Modal Générateur de rapport */}
      {showReportGenerator && (
        <ConsultationReportGenerator
          isOpen={showReportGenerator}
          onClose={() => setShowReportGenerator(false)}
          consultation={consultationData}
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
          onApply={(field, value) => {
            setConsultationData(prev => ({ ...prev, [field]: value }));
          }}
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
              motif: prefill.motif || prev.motif,
              diagnostic: prefill.diagnostic || prev.diagnostic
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
              motif: content.motif || prev.motif,
              anamnese: content.anamnese || prev.anamnese,
              examen_clinique: content.examen_clinique || prev.examen_clinique,
              diagnostic: content.diagnostic || prev.diagnostic,
              traitement: content.prescriptions || prev.traitement
            }));
          }}
        />
      )}
      </DialogContent>
      </Dialog>
      );
      }