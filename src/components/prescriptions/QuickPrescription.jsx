import React, { useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Pill, Thermometer, Droplets, Wind, Loader2, X, Search, Settings } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import SAMv2Search from '../medications/SAMv2Search';
import AdvancedMedicationSearch from '../medications/AdvancedMedicationSearch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import DosageScheduler from '../medications/DosageScheduler';
import GenericAlternatives from '../medications/GenericAlternatives';
import InteractionChecker from '../medications/InteractionChecker';
import PrescriptionHistory from './PrescriptionHistory';
import PrescriptionPDFGenerator from './PrescriptionPDFGenerator';
import PrescriptionTemplateSettings from './PrescriptionTemplateSettings';
import RecurringPrescriptionForm from './RecurringPrescriptionForm';
import RealTimeInteractionAlert from './RealTimeInteractionAlert';
import { confirmPrescriptionSafety, invalidatePrescriptionQueries, usePrescriptionSafety } from './usePatientSafetyData';
import { normalizeText } from './drugSafety';
import { newAttempt } from '../consultation/keepRecord';
import { NOT_SENT_MESSAGE, savePrescription } from './prescriptionService';
import { Badge } from '@/components/ui/badge';
import { plainError } from '@/lib/plainError';
import { Sparkles, Database, History } from 'lucide-react';
import { toast } from 'sonner';
import ChapterIVToggle from '../chapterIV/ChapterIVToggle';
import ChapterIVRequestForm from '../chapterIV/ChapterIVRequestForm';

// Templates de prescriptions courantes
const PRESCRIPTION_TEMPLATES = [
  {
    id: 'grippe',
    name: 'Grippe / Syndrome grippal',
    icon: Thermometer,
    color: 'bg-red-100 text-red-800',
    medications: [
      { name: 'PARACETAMOL 1000mg', posology: '1 comprimé 3x/jour', duration: '5 jours' },
      { name: 'IBUPROFENE 400mg', posology: '1 comprimé max 3x/jour si nécessaire', duration: '5 jours' }
    ]
  },
  {
    id: 'angine',
    name: 'Angine / Pharyngite',
    icon: Wind,
    color: 'bg-orange-100 text-orange-800',
    medications: [
      { name: 'AMOXICILLINE 500mg', posology: '1 comprimé 3x/jour', duration: '7 jours' },
      { name: 'PARACETAMOL 1000mg', posology: '1 comprimé 3x/jour', duration: '5 jours' }
    ]
  },
  {
    id: 'toux',
    name: 'Toux sèche',
    icon: Droplets,
    color: 'bg-blue-100 text-blue-800',
    medications: [
      { name: 'SIROP ANTITUSSIF', posology: '10ml 3x/jour', duration: '5 jours' }
    ]
  }
];

// Identifiant stable d'une ligne : l'index change quand on retire un médicament
let nextLineId = 0;
const withLineId = (med) => ({ ...med, lineId: `ligne-${++nextLineId}` });

const NO_MEDICATIONS = [];

export default function QuickPrescription({ patient, isOpen, onClose, initialMedications = null }) {
  const queryClient = useQueryClient();
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [customMedications, setCustomMedications] = useState([]);
  const [activeTab, setActiveTab] = useState(initialMedications ? 'custom' : 'templates');
  const [createdPrescription, setCreatedPrescription] = useState(null);
  const [attempt, setAttempt] = useState(newAttempt);
  const [showSettings, setShowSettings] = useState(false);
  const [recurringOptions, setRecurringOptions] = useState({});

  const [chapterIVFlags, setChapterIVFlags] = useState({});
  const [showChapterIVForm, setShowChapterIVForm] = useState(null);

  // Pré-remplir avec les médicaments initiaux (duplication)
  React.useEffect(() => {
    if (initialMedications && initialMedications.length > 0) {
      setCustomMedications(initialMedications.map(med => withLineId({
        product_name: med.nom_produit || med.product_name,
        cnk: med.cnk,
        substance_name: med.substance_name,
        posology: med.posologie || med.posology || '',
        duration: med.duree_traitement || med.duration || '',
        quantity: med.quantite || med.quantity || 1,
        instructions: med.instructions || ''
      })));
      setActiveTab('custom');
    }
  }, [initialMedications]);

  // Médicaments sur le point d'être prescrits, selon l'onglet affiché
  const pendingMedications = useMemo(() => {
    if (activeTab === 'templates') return selectedTemplate?.medications || NO_MEDICATIONS;
    return customMedications;
  }, [activeTab, selectedTemplate, customMedications]);
  const { safety, allergies, currentMeds, isError, isLoading, dataUnavailable } =
    usePrescriptionSafety(patient, pendingMedications);

  const prescribeMutation = useMutation({
    mutationFn: async (medicaments) => {
      const currentUser = await base44.auth.me();
      // Les options récurrentes ne sont affichées qu'avec les médicaments choisis
      const recurring = recurringOptions.is_recurring && activeTab !== 'templates' ? {
        is_recurring: true,
        recurring_frequency: recurringOptions.recurring_frequency,
        max_renewals: recurringOptions.max_renewals,
        chronic_condition: recurringOptions.chronic_condition,
        next_renewal_date: recurringOptions.next_renewal_date,
        recurring_end_date: recurringOptions.recurring_end_date,
        renewal_count: 0
      } : {};
      return savePrescription({ patient, currentUser, medicaments, attempt, ...recurring });
    },
    onSuccess: (prescription) => {
      invalidatePrescriptionQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: ['patientDocuments', patient?.id] });
      setCreatedPrescription(prescription);
      setAttempt(newAttempt()); // la suivante est une autre ordonnance
      toast.success('Ordonnance enregistrée', {
        description: prescription.recip_e_rid ? `RID : ${prescription.recip_e_rid}` : NOT_SENT_MESSAGE
      });
      setCustomMedications([]);
      setSelectedTemplate(null);
      setRecurringOptions({});
      setChapterIVFlags({});
    },
    onError: (error) => {
      toast.error("L'ordonnance n'a pas été enregistrée", {
        description: plainError(error)
      });
    }
  });

  const handleAddMedication = (drug) => {
    const name = normalizeText(drug.product_name || drug.name);
    const exists = customMedications.some(m =>
      (m.cnk && drug.cnk && m.cnk === drug.cnk) || (name && normalizeText(m.product_name) === name));
    if (exists) {
      toast.info(`${drug.product_name || drug.name} est déjà dans la prescription`);
      return;
    }
    setCustomMedications(prev => [...prev, withLineId({
      ...drug,
      product_name: drug.product_name || drug.name || drug.substance_name,
      posology: drug.posology || '',
      duration: drug.duration || '',
      quantity: drug.quantity || 1
    })]);
  };

  const handleRemoveMedication = (lineId) => {
    setCustomMedications(prev => prev.filter(m => m.lineId !== lineId));
  };

  const handleUpdateMedication = (lineId, changes) => {
    setCustomMedications(prev => prev.map(m => (m.lineId === lineId ? { ...m, ...changes } : m)));
  };

  const isIncomplete = customMedications.some(m => !m.posology?.trim() || !m.duration);

  const handlePrescribe = async () => {
    if (prescribeMutation.isPending || pendingMedications.length === 0) return;
    if (activeTab !== 'templates' && isIncomplete) {
      toast.error('Indiquez la posologie et la durée de chaque médicament');
      return;
    }
    if (!await confirmPrescriptionSafety(safety, { dataUnavailable })) return;
    prescribeMutation.mutate(pendingMedications);
  };

  const prescribeButton = (
    <Button
      className="w-full"
      size="lg"
      onClick={handlePrescribe}
      disabled={prescribeMutation.isPending || pendingMedications.length === 0 || (activeTab !== 'templates' && isIncomplete)}
    >
      {prescribeMutation.isPending ? (
        <>
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          Enregistrement...
        </>
      ) : (
        <>
          <Pill className="w-4 h-4 mr-2" />
          Enregistrer l'ordonnance ({pendingMedications.length} médicament{pendingMedications.length > 1 ? 's' : ''})
        </>
      )}
    </Button>
  );

  // Bloc commun aux onglets « SAM v2 » et « Recherche »
  const selectedMedicationsBlock = customMedications.length > 0 && (
    <div className="space-y-4 pt-4 border-t">
      {/* Alertes interactions, allergies et doublons */}
      <InteractionChecker
        selectedMedications={customMedications}
        patientId={patient?.id}
        patient={patient}
      />

      {/* Options prescription récurrente */}
      <RecurringPrescriptionForm
        value={recurringOptions}
        onChange={setRecurringOptions}
      />

      <h3 className="font-semibold text-sm">Médicaments sélectionnés ({customMedications.length})</h3>
      {customMedications.map((med) => (
        <div key={med.lineId} className="space-y-3">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <p className="font-semibold">{med.product_name}</p>
                  <p className="text-xs text-slate-600">
                    {[med.substance_name, med.strength ? `${med.strength}${med.unit || ''}` : ''].filter(Boolean).join(' • ')}
                  </p>
                  {med.cnk && <Badge variant="outline" className="text-xs mt-1">CNK: {med.cnk}</Badge>}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Retirer ${med.product_name}`}
                  onClick={() => handleRemoveMedication(med.lineId)}
                  className="text-red-500 hover:text-red-700"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <DosageScheduler
                medication={med}
                onChange={(data) => handleUpdateMedication(med.lineId, {
                  posology: data.frequency,
                  duration: data.duration,
                  instructions: data.notes
                })}
              />

              <div className="flex items-center gap-2 mt-3">
                <Label htmlFor={`${med.lineId}-quantite`} className="text-xs">Nombre de conditionnements</Label>
                <Input
                  id={`${med.lineId}-quantite`}
                  type="number"
                  min="1"
                  value={med.quantity ?? ''}
                  onChange={(e) => handleUpdateMedication(med.lineId, { quantity: e.target.value })}
                  onBlur={() => handleUpdateMedication(med.lineId, { quantity: Math.max(1, parseInt(med.quantity, 10) || 1) })}
                  className="h-8 w-20"
                />
              </div>

              <ChapterIVToggle
                medication={med}
                isChapterIV={!!chapterIVFlags[med.lineId]}
                onToggle={(val) => setChapterIVFlags(prev => ({ ...prev, [med.lineId]: val }))}
                onOpenForm={() => setShowChapterIVForm(med)}
              />
            </CardContent>
          </Card>

          <GenericAlternatives
            medication={med}
            onSelectAlternative={(alt) => handleUpdateMedication(med.lineId, {
              // Rien de l'ancien produit ne doit subsister, sauf ce que le médecin a saisi
              cnk: undefined, strength: undefined, unit: undefined, interactions: undefined, atc_code: undefined,
              ...alt,
              posology: med.posology,
              duration: med.duration,
              instructions: med.instructions,
              quantity: med.quantity
            })}
          />
        </div>
      ))}

      {isIncomplete && (
        <p className="text-sm text-amber-700">Indiquez la posologie et la durée de chaque médicament pour pouvoir enregistrer.</p>
      )}
      {prescribeButton}
    </div>
  );

  // Si une prescription a été créée, afficher les options PDF/email
  if (createdPrescription) {
    return (
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open) { setCreatedPrescription(null); onClose(); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-600">
              ✓ Ordonnance enregistrée
            </DialogTitle>
          </DialogHeader>
          
          <div className="space-y-4">
            <div className="p-4 bg-green-50 rounded-lg border border-green-200">
              <p className="font-medium">{createdPrescription.medicaments?.length} médicament(s) prescrit(s)</p>
              {createdPrescription.recip_e_rid && (
                <p className="text-sm text-green-700 mt-1">
                  RID Recip-e: <span className="font-mono">{createdPrescription.recip_e_rid}</span>
                </p>
              )}
            </div>
            <IntegrationStatusBanner service="recipE" />

            <div className="space-y-2">
              <p className="text-sm font-medium">Actions disponibles:</p>
              <PrescriptionPDFGenerator 
                prescription={createdPrescription}
                patient={patient}
              />
            </div>

            <Button 
              variant="outline" 
              className="w-full"
              onClick={() => { setCreatedPrescription(null); onClose(); }}
            >
              Fermer
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // Afficher les paramètres de template
  if (showSettings) {
    return (
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="sr-only">
            <DialogTitle>Modèle PDF des ordonnances</DialogTitle>
          </DialogHeader>
          <PrescriptionTemplateSettings onClose={() => setShowSettings(false)} />
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="flex items-center gap-2">
              <Pill className="w-5 h-5" />
              Prescription rapide
            </DialogTitle>
            <Button variant="ghost" size="sm" className="-my-2" onClick={() => setShowSettings(true)}>
              <Settings className="w-4 h-4 mr-1" />
              <span className="max-sm:sr-only">Modèle PDF</span>
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Choisissez un modèle ou cherchez dans la base de médicaments
          </p>
        </DialogHeader>

        <IntegrationStatusBanner service="recipE" />

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="templates">Modèles</TabsTrigger>
            <TabsTrigger value="sam" className="gap-1">
              <Database className="w-4 h-4" />
              SAM v2
            </TabsTrigger>
            <TabsTrigger value="custom">
              <Search className="w-4 h-4 mr-2" />
              Recherche
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1">
              <History className="w-4 h-4" />
              Historique
            </TabsTrigger>
          </TabsList>

          <TabsContent value="templates" className="space-y-4">
            <div className="grid grid-cols-1 gap-3">
              {PRESCRIPTION_TEMPLATES.map(template => {
                const Icon = template.icon;
                return (
                  <Card
                    key={template.id}
                    className={`cursor-pointer transition-all hover:shadow-lg ${
                      selectedTemplate?.id === template.id ? 'ring-2 ring-primary' : ''
                    }`}
                    onClick={() => setSelectedTemplate(template)}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-center gap-4">
                        <div className={`w-12 h-12 shrink-0 rounded-lg flex items-center justify-center ${template.color}`}>
                          <Icon className="w-6 h-6" />
                        </div>
                        <div className="flex-1">
                          <h3 className="font-semibold mb-2">{template.name}</h3>
                          <div className="space-y-1">
                            {template.medications.map((med, idx) => (
                              <div key={idx} className="text-sm text-muted-foreground">
                                • {med.name} - {med.posology}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {selectedTemplate && (
              <div className="pt-4 border-t space-y-3">
                <RealTimeInteractionAlert
                  prescribedDrugs={pendingMedications}
                  patientCurrentMeds={currentMeds}
                  patientAllergies={allergies}
                  isLoading={isLoading}
                  isError={isError}
                />
                {prescribeButton}
              </div>
            )}
          </TabsContent>

          <TabsContent value="sam" className="space-y-4">
            <div className="flex items-center gap-2 mb-2">
              <Badge className="bg-purple-600 gap-1">
                <Sparkles className="w-3 h-3" />
                Source Authentique des Médicaments
              </Badge>
              <IntegrationStatusBanner service="sam" compact />
            </div>
            
            <SAMv2Search
              onSelect={handleAddMedication}
              selectedMedications={customMedications}
              patient={patient}
              patientStatus={patient?.assurabilite?.special_rights?.includes('BIM') ? 'bim' : 
                            patient?.assurabilite?.special_rights?.includes('OMNIO') ? 'omnio' : 'normal'}
            />

            {selectedMedicationsBlock}
          </TabsContent>

          <TabsContent value="custom" className="space-y-4">
            <div className="mb-4">
              <p className="text-sm text-slate-600 mb-2">
                <strong>{customMedications.length === 0 ? 'Aucun médicament sélectionné' : `${customMedications.length} médicament(s) sélectionné(s)`}</strong>
              </p>
            </div>
            <AdvancedMedicationSearch 
              onSelect={handleAddMedication}
              selectedMedications={customMedications}
              patient={patient}
              showHistory={true}
            />

            {selectedMedicationsBlock}

            {customMedications.length === 0 && (
              <div className="text-center py-12 text-slate-500">
                <Search className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Recherchez et ajoutez des médicaments</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="history" className="space-y-4">
            <PrescriptionHistory patient={patient} />
          </TabsContent>
        </Tabs>

        {/* Modal demande Chapitre IV */}
        {showChapterIVForm && (
          <ChapterIVRequestForm
            isOpen={!!showChapterIVForm}
            onClose={() => setShowChapterIVForm(null)}
            patient={patient}
            medication={{
              product_name: showChapterIVForm.product_name || showChapterIVForm.name,
              cnk: showChapterIVForm.cnk,
              chapter_iv: { paragraph: '' }
            }}
            onSuccess={() => setShowChapterIVForm(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}