import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { isSimulated } from '@/lib/integrationStatus';
import { acceptOf, fileRefusal, LETTERS } from '@/lib/fileCheck';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { getPatientFullName, getPatientNISS } from '@/components/prescriptions/prescriptionService';
import { formatDate, normalizeText } from '@/components/prescriptions/drugSafety';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Shield, Send, Loader2, Upload, Info, Pill, User,
  Clock, CheckCircle, Building2, FileText, AlertTriangle, ArrowRight
} from 'lucide-react';
import { toast } from 'sonner';
import { useSam } from '../medications/useSam';
import ConditionsChecklist from './ConditionsChecklist';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { 
  PARAGRAPH_CONDITIONS, 
  MUTUAL_ORGANIZATIONS, 
  AUTH_MODELS, 
  findParagraphForMedication 
} from './paragraphConditions';

const STEPS = ['info', 'conditions', 'documents', 'review'];
const STEP_LABELS = {
  info: 'Patient & Médicament',
  conditions: 'Conditions de remboursement',
  documents: 'Documents & Annexes',
  review: 'Vérification & Envoi'
};

export default function ChapterIVRequestForm({ 
  isOpen, onClose, patient: initialPatient, patients = [], medication, onSuccess 
}) {
  const queryClient = useQueryClient();
  const [currentStep, setCurrentStep] = useState(0);
  // Selon l'écran d'origine, le patient et le médicament restent à choisir ici
  const [pickedPatientId, setPickedPatientId] = useState('');
  const [patientSearch, setPatientSearch] = useState('');
  const patient = initialPatient || patients.find(p => p.id === pickedPatientId) || null;
  const matchingPatients = patients.filter(p =>
    p.id === pickedPatientId
    || normalizeText(`${getPatientFullName(p)} ${getPatientNISS(p)}`).includes(normalizeText(patientSearch))
  ).slice(0, 50);

  const givenName = medication?.product_name || medication?.nom_produit || '';
  const [typedName, setTypedName] = useState('');
  const [typedCnk, setTypedCnk] = useState('');
  const medicationName = givenName || typedName.trim();
  const medicationCnk = String(medication?.cnk || typedCnk.trim());

  const { base } = useSam();
  const officialParagraphs = base?.byCnk(medicationCnk)?.chapter_iv?.paragraphs || [];

  // Déterminer automatiquement le paragraphe
  const detectedParagraph = useMemo(() => findParagraphForMedication(medicationName), [medicationName]);

  const [formData, setFormData] = useState({
    requestType: 'first', // first ou renewal
    paragraph: detectedParagraph || '',
    checkedConditions: {},
    conditionValues: {},
    justificationNotes: '',
    attachments: [],
    attachmentFiles: [],
    mutualCode: '',
  });


  useEffect(() => {
    if (detectedParagraph && !formData.paragraph) {
      setFormData(prev => ({ ...prev, paragraph: detectedParagraph }));
    }
  }, [detectedParagraph]);

  // Paragraphe sélectionné
  const paragraphConfig = PARAGRAPH_CONDITIONS[formData.paragraph];
  const currentPhase = formData.requestType === 'first' 
    ? paragraphConfig?.firstRequest 
    : paragraphConfig?.renewal;

  const getNISS = getPatientNISS;
  const getPatientName = getPatientFullName;

  // Vérifier que toutes les conditions requises sont cochées
  const requiredConditionsMet = useMemo(() => {
    if (!currentPhase) return false;
    const required = currentPhase.conditions.filter(c => c.required);
    return required.every(c => formData.checkedConditions[c.id]);
  }, [currentPhase, formData.checkedConditions]);

  // Vérifier les règles de groupe
  const groupRulesMet = useMemo(() => {
    if (!currentPhase?.groupRules) return true;
    return Object.entries(currentPhase.groupRules).every(([groupId, rule]) => {
      const groupConditions = currentPhase.conditions.filter(c => c.group === groupId);
      const checkedCount = groupConditions.filter(c => formData.checkedConditions[c.id]).length;
      return checkedCount >= rule.min;
    });
  }, [currentPhase, formData.checkedConditions]);

  // Vérifier les valeurs requises
  const valuesMet = useMemo(() => {
    if (!currentPhase) return true;
    const needValues = currentPhase.conditions.filter(c => c.needsValue && formData.checkedConditions[c.id]);
    return needValues.every(c => formData.conditionValues[c.id]);
  }, [currentPhase, formData.checkedConditions, formData.conditionValues]);

  const canProceed = (step) => {
    if (step === 0) return !!getNISS(patient) && !!medicationName && !!paragraphConfig;
    if (step === 1) return requiredConditionsMet && groupRulesMet && valuesMet;
    if (step === 2) return true; // Documents are optional at this stage
    return true;
  };

  // Soumission
  const submitMutation = useMutation({
    mutationFn: async () => {
      const currentUser = await base44.auth.me();

      // Upload files if any
      let uploadedAttachments = [];
      for (const file of formData.attachmentFiles) {
        // `url` porte l'identifiant privé du fichier : le schéma n'a pas d'autre champ
        uploadedAttachments.push({ name: file.name, url: await uploadPrivateFile(file), type: file.type });
      }

      // Créer la demande ChapterIVRequest
      const checkedTexts = currentPhase.conditions
        .filter(c => formData.checkedConditions[c.id])
        .map(c => {
          let text = c.text;
          if (c.needsValue && formData.conditionValues[c.id]) {
            text += ` — Valeur: ${formData.conditionValues[c.id]}`;
          }
          return text;
        });

      const justification = [
        `Type: ${formData.requestType === 'first' ? 'Première demande' : 'Prolongation'}`,
        `Paragraphe: § ${formData.paragraph} - ${paragraphConfig.title}`,
        `Modèle d'autorisation: ${AUTH_MODELS[paragraphConfig.authModel]?.name}`,
        '',
        'Conditions attestées par le médecin:',
        ...checkedTexts.map(t => `✓ ${t}`),
        '',
        formData.justificationNotes ? `Notes complémentaires: ${formData.justificationNotes}` : '',
      ].filter(Boolean).join('\n');

      return base44.entities.ChapterIVRequest.create({
        patient_id: patient.id,
        patient_niss: getNISS(patient),
        request_type: 'medication',
        medication_cnk: medicationCnk,
        medication_name: medicationName,
        paragraph: formData.paragraph,
        diagnosis_code: '',
        diagnosis_description: paragraphConfig.title,
        justification,
        prescriber_email: currentUser.email,
        prescriber_nihii: currentUser.numero_inami || '',
        duration_requested: formData.requestType === 'first' 
          ? paragraphConfig.duration.first 
          : paragraphConfig.duration.renewal,
        status: 'DRAFT',
        oa_code: formData.mutualCode,
        oa_name: MUTUAL_ORGANIZATIONS.find(m => m.code === formData.mutualCode)?.name || '',
        attachments: uploadedAttachments,
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) => /chapter|chapitre/i.test(String(queryKey?.[0]))
      });
      toast.success('Demande Chapitre IV créée en brouillon', {
        description: isSimulated('chapterIV')
          ? "Elle n'est pas transmise : envoyez-la au médecin-conseil par la voie habituelle."
          : 'Vous pouvez la soumettre à la mutualité via MyCareNet/CIVARS'
      });
      onClose();
      if (onSuccess) onSuccess(data);
    },
    onError: (error) => {
      toast.error("La demande n'a pas été créée", {
        description: plainError(error)
      });
    }
  });

  const handleFileUpload = async (e) => {
    const chosen = Array.from(e.target.files);
    e.target.value = ''; // permet de resélectionner un fichier retiré
    const refusals = await Promise.all(chosen.map((file) => fileRefusal(file, { types: LETTERS })));
    refusals.forEach((refusal, i) => refusal && toast.error(chosen[i].name, { description: refusal }));
    const files = chosen.filter((_, i) => !refusals[i]);
    setFormData(prev => ({
      ...prev,
      attachmentFiles: [...prev.attachmentFiles, ...files]
    }));
  };

  const removeFile = (index) => {
    setFormData(prev => ({
      ...prev,
      attachmentFiles: prev.attachmentFiles.filter((_, i) => i !== index)
    }));
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !submitMutation.isPending) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Demande de remboursement Chapitre IV
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            Préparation de la demande au médecin-conseil de la mutualité du patient
          </p>
        </DialogHeader>
        <IntegrationStatusBanner service="chapterIV" />

        {/* Stepper */}
        <ol className="grid grid-cols-4 gap-2">
          {STEPS.map((step, idx) => (
            <li key={step} className="min-w-0">
              <button
                type="button"
                onClick={() => idx <= currentStep && setCurrentStep(idx)}
                disabled={idx > currentStep}
                aria-current={idx === currentStep ? 'step' : undefined}
                aria-label={`Étape ${idx + 1} : ${STEP_LABELS[step]}`}
                className={cn(
                  'flex h-full min-h-[2.75rem] w-full items-center justify-center rounded-2xl px-2 py-1.5 text-center text-xs font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  idx === currentStep ? 'bg-primary text-primary-foreground'
                    : idx < currentStep ? 'bg-blush text-foreground hover:bg-blush-deep'
                      : 'bg-secondary text-muted-foreground'
                )}
              >
                <span className="sm:hidden">{idx + 1}</span>
                <span className="max-sm:hidden">{STEP_LABELS[step]}</span>
              </button>
            </li>
          ))}
        </ol>

        {/* Étape 1: Patient & Médicament */}
        {currentStep === 0 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Card>
                <CardContent className="p-3">
                  <div className="flex items-center gap-2 mb-1.5">
                    <User className="w-4 h-4 text-slate-500" />
                    <span className="text-xs font-medium text-slate-500">Patient</span>
                  </div>
                  {!initialPatient && (
                    <div className="space-y-2 mb-2">
                      <Input
                        aria-label="Rechercher un patient"
                        placeholder="Rechercher un patient…"
                        value={patientSearch}
                        onChange={(e) => setPatientSearch(e.target.value)}
                      />
                      <Select value={pickedPatientId} onValueChange={setPickedPatientId}>
                        <SelectTrigger aria-label="Patient">
                          <SelectValue placeholder="Sélectionner le patient *" />
                        </SelectTrigger>
                        <SelectContent>
                          {matchingPatients.map(p => (
                            <SelectItem key={p.id} value={p.id}>
                              {getPatientName(p)} {formatDate(p.birthDate)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {patient && (
                    <>
                      <p className="font-semibold text-sm">{getPatientName(patient)}</p>
                      <p className="tabular text-xs text-muted-foreground">NISS : {getNISS(patient) || 'non renseigné'}</p>
                      {!getNISS(patient) && (
                        <p className="text-xs text-red-600 mt-1">Le NISS est obligatoire : complétez la fiche du patient.</p>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Pill className="w-4 h-4 text-slate-500" />
                    <span className="text-xs font-medium text-slate-500">Médicament</span>
                  </div>
                  {givenName ? (
                    <>
                      <p className="font-semibold text-sm">{givenName}</p>
                      {medication?.cnk && <Badge variant="outline" className="text-xs mt-1">CNK: {medication.cnk}</Badge>}
                    </>
                  ) : (
                    <div className="space-y-2">
                      <Input
                        aria-label="Nom du médicament"
                        placeholder="Nom du médicament *"
                        value={typedName}
                        onChange={(e) => setTypedName(e.target.value)}
                      />
                      <Input
                        aria-label="Code CNK"
                        placeholder="Code CNK"
                        inputMode="numeric"
                        value={typedCnk}
                        onChange={(e) => setTypedCnk(e.target.value.replace(/\D/g, ''))}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Type de demande */}
            <div className="space-y-2">
              <Label>Type de demande *</Label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setFormData(prev => ({ ...prev, requestType: 'first', checkedConditions: {}, conditionValues: {} }))}
                  className={`p-3 rounded-lg border text-left transition-all ${
                    formData.requestType === 'first' ? 'border-blush bg-blush' : 'border-input hover:bg-accent'
                  }`}
                >
                  <p className="font-medium text-sm">Première demande</p>
                  <p className="text-xs text-slate-500">Nouvelle autorisation de remboursement</p>
                </button>
                <button
                  type="button"
                  onClick={() => setFormData(prev => ({ ...prev, requestType: 'renewal', checkedConditions: {}, conditionValues: {} }))}
                  className={`p-3 rounded-lg border text-left transition-all ${
                    formData.requestType === 'renewal' ? 'border-blush bg-blush' : 'border-input hover:bg-accent'
                  }`}
                >
                  <p className="font-medium text-sm">Prolongation</p>
                  <p className="text-xs text-slate-500">Renouvellement d'une autorisation existante</p>
                </button>
              </div>
            </div>

            {/* Paragraphe */}
            <div className="space-y-2">
              <Label>Paragraphe Chapitre IV *</Label>
              <Alert className="border-orange-300 bg-orange-50">
                <AlertTriangle className="w-4 h-4 text-orange-700" />
                <AlertDescription className="text-orange-900">
                  <p>Les numéros et les conditions proposés ici ne viennent pas de la liste officielle. Vérifiez-les auprès de l&apos;INAMI avant toute demande.</p>
                  {officialParagraphs.length > 0 && (
                    <>
                      <p className="mt-1 font-medium">Paragraphes officiels de ce médicament :</p>
                      <ul className="mt-1 max-h-32 list-disc space-y-1 overflow-y-auto pl-5">
                        {officialParagraphs.map(({ code, title }) => <li key={code} translate="no">§ {code}{title && ` : ${title}`}</li>)}
                      </ul>
                    </>
                  )}
                </AlertDescription>
              </Alert>
              <Select
                value={formData.paragraph}
                onValueChange={(value) => setFormData(prev => ({ ...prev, paragraph: value, checkedConditions: {}, conditionValues: {} }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner le paragraphe" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PARAGRAPH_CONDITIONS).map(([code, config]) => (
                    <SelectItem key={code} value={code}>
                      <div className="flex items-center gap-2">
                        <span className="tabular text-xs font-medium">§ {code}</span>
                        <span className="text-sm">{config.title}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              
              {paragraphConfig && (
                <div className="flex flex-wrap gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">{paragraphConfig.category}</Badge>
                  <Badge variant="secondary" className="text-xs">
                    {AUTH_MODELS[paragraphConfig.authModel]?.name}
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    Durée: {formData.requestType === 'first' ? paragraphConfig.duration.first : paragraphConfig.duration.renewal} mois
                  </Badge>
                  {paragraphConfig.renewalAutomatic && (
                    <Badge className="bg-green-100 text-green-800 text-xs">Renouvellement auto possible</Badge>
                  )}
                </div>
              )}
            </div>

            {/* Mutualité */}
            <div className="space-y-2">
              <Label>Mutualité du patient (organisme assureur)</Label>
              <Select
                value={formData.mutualCode}
                onValueChange={(value) => setFormData(prev => ({ ...prev, mutualCode: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner la mutualité" />
                </SelectTrigger>
                <SelectContent>
                  {MUTUAL_ORGANIZATIONS.map(m => (
                    <SelectItem key={m.code} value={m.code}>
                      {m.code} - {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {/* Étape 2: Conditions de remboursement */}
        {currentStep === 1 && paragraphConfig && currentPhase && (
          <div className="space-y-4">
            <Alert>
              <Info className="w-4 h-4" />
              <AlertDescription className="text-sm">
                <strong>{currentPhase.label} — § {formData.paragraph}</strong><br />
                Cochez les conditions de remboursement applicables à votre patient. 
                Les conditions marquées d'un <span className="text-red-500">*</span> sont obligatoires.
              </AlertDescription>
            </Alert>

            <ConditionsChecklist
              conditions={currentPhase.conditions}
              checkedConditions={formData.checkedConditions}
              onToggleCondition={(id, checked) => {
                setFormData(prev => ({
                  ...prev,
                  checkedConditions: { ...prev.checkedConditions, [id]: checked }
                }));
              }}
              conditionValues={formData.conditionValues}
              onValueChange={(id, value) => {
                setFormData(prev => ({
                  ...prev,
                  conditionValues: { ...prev.conditionValues, [id]: value }
                }));
              }}
              documents={currentPhase.documents}
              groupRules={currentPhase.groupRules}
            />

            {/* Notes complémentaires */}
            <div className="space-y-2 pt-2">
              <Label>Notes complémentaires (optionnel)</Label>
              <Textarea
                placeholder="Informations complémentaires pour le médecin-conseil (historique thérapeutique, particularités cliniques...)"
                value={formData.justificationNotes}
                onChange={(e) => setFormData(prev => ({ ...prev, justificationNotes: e.target.value }))}
                rows={3}
              />
            </div>
          </div>
        )}

        {/* Étape 3: Documents & Annexes */}
        {currentStep === 2 && (
          <div className="space-y-4">
            <Alert>
              <FileText className="w-4 h-4" />
              <AlertDescription className="text-sm">
                Vous pouvez joindre des documents justificatifs (rapports, résultats de labo, imagerie).
                Le médecin conserve les originaux dans le dossier du patient.
              </AlertDescription>
            </Alert>

            {/* Rappel des documents requis */}
            {currentPhase?.documents?.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Documents requis pour ce paragraphe:</p>
                {currentPhase.documents.map(doc => (
                  <div key={doc.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 p-2 rounded bg-blue-50 border border-blue-100 text-sm">
                    <FileText className="w-4 h-4 text-blue-500" />
                    <span>{doc.text}</span>
                    {doc.required && <Badge className="bg-blue-600 text-xs">Obligatoire</Badge>}
                  </div>
                ))}
              </div>
            )}

            {/* Upload */}
            <div className="space-y-3">
              <Label>Joindre des fichiers (PDF, images)</Label>
              <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-ring transition-colors">
                <Upload className="w-8 h-8 mx-auto text-slate-400 mb-2" />
                <p className="text-sm text-slate-600 mb-2">
                  Glissez vos documents ici ou cliquez pour sélectionner
                </p>
                <Input
                  type="file"
                  multiple
                  accept={acceptOf(LETTERS)}
                  onChange={handleFileUpload}
                  className="max-w-xs mx-auto"
                />
              </div>

              {formData.attachmentFiles.length > 0 && (
                <div className="space-y-2">
                  {formData.attachmentFiles.map((file, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-3 p-2 bg-slate-50 rounded border">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-slate-500" />
                        <span className="text-sm">{file.name}</span>
                        <span className="text-xs text-slate-400">({(file.size / 1024).toFixed(0)} KB)</span>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => removeFile(idx)} className="text-red-500">
                        Supprimer
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Étape 4: Vérification */}
        {currentStep === 3 && paragraphConfig && currentPhase && (
          <div className="space-y-4">
            <Alert className="bg-green-50 border-green-200">
              <CheckCircle className="w-4 h-4 text-green-600" />
              <AlertDescription className="text-green-900 text-sm">
                Vérifiez les informations ci-dessous avant de créer la demande. 
                Elle sera sauvegardée en brouillon dans FluxMed, sans être transmise.
              </AlertDescription>
            </Alert>

            {/* Résumé */}
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-slate-500 text-xs">Patient</p>
                    <p className="font-medium">{getPatientName(patient)}</p>
                    <p className="tabular text-xs text-muted-foreground">NISS : {getNISS(patient)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Médicament</p>
                    <p className="font-medium">{medicationName}</p>
                    {medicationCnk && <p className="text-xs text-slate-500">CNK: {medicationCnk}</p>}
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Paragraphe</p>
                    <p className="font-medium">§ {formData.paragraph}</p>
                    <p className="text-xs text-slate-500">{paragraphConfig.title}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Demande</p>
                    <p className="font-medium">{formData.requestType === 'first' ? 'Première demande' : 'Prolongation'}</p>
                    <p className="text-xs text-slate-500">
                      Durée: {formData.requestType === 'first' ? paragraphConfig.duration.first : paragraphConfig.duration.renewal} mois
                    </p>
                  </div>
                </div>

                <div className="border-t pt-3">
                  <p className="text-xs text-slate-500 mb-2">Conditions attestées:</p>
                  <div className="space-y-1">
                    {currentPhase.conditions
                      .filter(c => formData.checkedConditions[c.id])
                      .map(c => (
                        <div key={c.id} className="flex items-start gap-2 text-sm">
                          <CheckCircle className="w-3.5 h-3.5 text-green-600 mt-0.5 flex-shrink-0" />
                          <span>{c.text}
                            {c.needsValue && formData.conditionValues[c.id] && (
                              <span className="font-medium ml-1">({formData.conditionValues[c.id]})</span>
                            )}
                          </span>
                        </div>
                    ))}
                  </div>
                </div>

                {formData.attachmentFiles.length > 0 && (
                  <div className="border-t pt-3">
                    <p className="text-xs text-slate-500 mb-1">Annexes: {formData.attachmentFiles.length} fichier(s)</p>
                  </div>
                )}
                {formData.attachmentFiles.length === 0 && currentPhase.documents?.some(d => d.required) && (
                  <p className="border-t pt-3 text-xs text-orange-700">
                    Aucune annexe jointe, alors que ce paragraphe exige : {currentPhase.documents.filter(d => d.required).map(d => d.text).join(', ')}.
                  </p>
                )}

                {formData.mutualCode && (
                  <div className="border-t pt-3">
                    <p className="text-xs text-slate-500">Mutualité destinataire :</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Building2 className="w-4 h-4 text-slate-500" />
                      <span className="text-sm font-medium">
                        {MUTUAL_ORGANIZATIONS.find(m => m.code === formData.mutualCode)?.name}
                      </span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Attestation du médecin */}
            <Alert className="bg-amber-50 border-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <AlertDescription className="text-amber-900 text-sm">
                <strong>Attestation du médecin prescripteur:</strong><br />
                En soumettant cette demande, j'atteste que les conditions de remboursement fixées 
                au § {formData.paragraph} du Chapitre IV sont remplies pour ce patient et que je dispose 
                des justificatifs nécessaires dans son dossier médical.
              </AlertDescription>
            </Alert>

            {/* Info réglementaire */}
            <Alert>
              <Clock className="w-4 h-4" />
              <AlertDescription className="text-sm">
                <strong>Délai:</strong> Le médecin-conseil dispose de 10 jours ouvrables pour répondre. 
                {isSimulated('chapterIV')
                  ? " Il court à partir de votre envoi : cette demande n'est pas transmise par FluxMed."
                  : " En l'absence de réponse, l'accord est considéré comme tacite."}
              </AlertDescription>
            </Alert>
          </div>
        )}

        {/* Navigation */}
        <div className="flex justify-between pt-4 border-t">
          <Button 
            type="button" 
            variant="outline" 
            onClick={() => currentStep === 0 ? onClose() : setCurrentStep(s => s - 1)}
          >
            {currentStep === 0 ? 'Annuler' : 'Précédent'}
          </Button>
          
          {currentStep < STEPS.length - 1 ? (
            <Button
              onClick={() => setCurrentStep(s => s + 1)}
              disabled={!canProceed(currentStep)}
            >
              Suivant
              <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          ) : (
            <Button
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending}
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Création...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 mr-2" />
                  Créer la demande
                </>
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}