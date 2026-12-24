import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { 
  Pill, FileText, TestTubes, CalendarPlus, 
  Stethoscope, X, ChevronDown, ChevronUp, BookOpen
} from 'lucide-react';
import SAMv2Search from '../medications/SAMv2Search';
import TemplateSelector from '../medications/TemplateSelector';
import InteractionChecker from '../medications/InteractionChecker';
import DosageScheduler from '../medications/DosageScheduler';
import GenericAlternatives from '../medications/GenericAlternatives';
import { addWeeks, format } from 'date-fns';
import { toast } from 'sonner';
import AllergyInteractionBanner from './AllergyInteractionBanner';
import { CERTIFICATE_LABELS, followUpDate } from './consultationPayload';
import { formatDate } from '../prescriptions/drugSafety';

const CARE_SECTIONS = [
  { id: 'medications', label: 'Prescriptions médicamenteuses', icon: Pill, color: 'text-blue-600 bg-blue-50 border-blue-200' },
  { id: 'non_drug', label: 'Traitement non-médicamenteux', icon: Stethoscope, color: 'text-green-600 bg-green-50 border-green-200' },
  { id: 'lab_orders', label: 'Examens complémentaires', icon: TestTubes, color: 'text-purple-600 bg-purple-50 border-purple-200' },
  { id: 'certificates', label: 'Certificats médicaux', icon: FileText, color: 'text-orange-600 bg-orange-50 border-orange-200' },
  { id: 'followup', label: 'Suivi du patient', icon: CalendarPlus, color: 'text-cyan-600 bg-cyan-50 border-cyan-200' },
  { id: 'referral', label: 'Renvoi vers un spécialiste', icon: BookOpen, color: 'text-rose-600 bg-rose-50 border-rose-200' },
];

export default function CarePlanStep({ 
  patient, 
  consultationData,
  selectedMedications, 
  setSelectedMedications,
  carePlanData,
  setCarePlanData,
  prescriptionSafety,
  visitDay
}) {
  const [openSections, setOpenSections] = useState([]);
  const [showMedTemplates, setShowMedTemplates] = useState(false);

  const toggleSection = (id) => {
    setOpenSections(prev => 
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  };

  const isSectionOpen = (id) => openSections.includes(id);

  const hasSectionContent = (id) => {
    switch (id) {
      case 'medications': return selectedMedications.length > 0;
      case 'non_drug': return !!carePlanData.non_drug_treatment;
      case 'lab_orders': return !!carePlanData.lab_orders;
      case 'certificates': return !!carePlanData.certificate_type;
      case 'followup': return !!carePlanData.followup_notes || !!carePlanData.followup_delay;
      case 'referral': return !!carePlanData.referral_notes || !!carePlanData.referral_specialty;
      default: return false;
    }
  };

  const handleAddMedication = (drug) => {
    const alreadyExists = selectedMedications.find(m => 
      (m.cnk && drug.cnk && m.cnk === drug.cnk) || 
      m.product_name === drug.product_name
    );
    if (!alreadyExists) {
      // Posologie et durée laissées vides : c'est au médecin de les fixer.
      setSelectedMedications(prev => [...prev, {
        ...drug,
        id: crypto.randomUUID(),
        dosage_prescribed: drug.strength ? `${drug.strength}${drug.unit || ''}` : '',
        frequency: '',
        duration: ''
      }]);
    }
  };

  const handleRemoveMedication = (index) => {
    setSelectedMedications(prev => prev.filter((_, i) => i !== index));
  };

  const handleMedicationChange = (index, changes) => {
    setSelectedMedications(prev => prev.map((m, i) =>
      i === index ? { ...m, ...changes } : m
    ));
  };

  const activeCount = CARE_SECTIONS.filter(s => hasSectionContent(s.id)).length;

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      {/* Allergy/Interaction Banner */}
      <AllergyInteractionBanner patient={patient} {...prescriptionSafety} />

      {/* Sections pliables */}
      {CARE_SECTIONS.map(section => {
        const Icon = section.icon;
        const isOpen = isSectionOpen(section.id);
        const hasContent = hasSectionContent(section.id);

        return (
          <Card key={section.id} className={`overflow-hidden transition-all ${hasContent ? 'ring-1 ring-blue-300' : ''}`}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggleSection(section.id)}
              className={`w-full flex items-center justify-between p-4 text-left hover:bg-slate-50 transition-colors ${
                isOpen ? 'border-b' : ''
              }`}
            >
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg border ${section.color}`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div>
                  <span className="font-semibold">{section.label}</span>
                  {hasContent && (
                    <Badge className="ml-2 bg-green-100 text-green-800">Rempli</Badge>
                  )}
                </div>
              </div>
              {isOpen ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
            </button>

            {isOpen && (
              <div className="p-4">
                {section.id === 'medications' && (
                  <MedicationsSection
                    patient={patient}
                    selectedMedications={selectedMedications}
                    onAdd={handleAddMedication}
                    onRemove={handleRemoveMedication}
                    onChange={handleMedicationChange}
                    showTemplates={showMedTemplates}
                    setShowTemplates={setShowMedTemplates}
                    setSelectedMedications={setSelectedMedications}
                    consultationData={consultationData}
                  />
                )}
                {section.id === 'non_drug' && (
                  <NonDrugSection data={carePlanData} onChange={setCarePlanData} />
                )}
                {section.id === 'lab_orders' && (
                  <LabOrdersSection data={carePlanData} onChange={setCarePlanData} />
                )}
                {section.id === 'certificates' && (
                  <CertificatesSection data={carePlanData} onChange={setCarePlanData} visitDay={visitDay} />
                )}
                {section.id === 'followup' && (
                  <FollowUpSection data={carePlanData} onChange={setCarePlanData} />
                )}
                {section.id === 'referral' && (
                  <ReferralSection data={carePlanData} onChange={setCarePlanData} />
                )}
              </div>
            )}
          </Card>
        );
      })}

      {activeCount === 0 && (
        <p className="text-center text-muted-foreground">Tout est facultatif : passez à la suite si rien n&apos;est prévu.</p>
      )}
    </div>
  );
}

// --- Sub-sections ---

function MedicationsSection({ patient, selectedMedications, onAdd, onRemove, onChange, showTemplates, setShowTemplates, setSelectedMedications, consultationData }) {
  const queryClient = useQueryClient();
  const [newTemplate, setNewTemplate] = useState(null);

  const saveTemplate = useMutation({
    mutationFn: async () => {
      const user = await base44.auth.me();
      return base44.entities.TherapeuticScheme.create({
        name: newTemplate.name.trim(),
        condition: newTemplate.condition.trim(),
        medications: selectedMedications.map(m => ({
          drug_id: String(m.cnk || ''),
          drug_name: m.product_name,
          dosage: m.dosage_prescribed || '',
          frequency: m.frequency || '',
          duration: m.duration || '',
          instructions: m.instructions || ''
        })),
        created_by: user.email
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['therapeutic-schemes'] });
      setNewTemplate(null);
      toast.success('Modèle enregistré');
    },
    onError: () => toast.error('Le modèle n\'a pas pu être enregistré')
  });

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button variant={!showTemplates ? "default" : "outline"} onClick={() => setShowTemplates(false)} className="flex-1">
          Rechercher un médicament
        </Button>
        <Button variant={showTemplates ? "default" : "outline"} onClick={() => setShowTemplates(true)} className="flex-1">
          Modèles
        </Button>
      </div>

      {!showTemplates ? (
        <SAMv2Search onSelect={onAdd} selectedMedications={selectedMedications} patient={patient} />
      ) : (
        <div className="space-y-4">
        {newTemplate && (
          <Card className="p-4 space-y-3 border-blue-200">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="template-name">Nom du modèle *</Label>
                <Input id="template-name" autoFocus value={newTemplate.name}
                  onChange={(e) => setNewTemplate({ ...newTemplate, name: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="template-condition">Indication *</Label>
                <Input id="template-condition" value={newTemplate.condition}
                  onChange={(e) => setNewTemplate({ ...newTemplate, condition: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setNewTemplate(null)}>Annuler</Button>
              <Button size="sm" onClick={() => saveTemplate.mutate()}
                disabled={saveTemplate.isPending || !newTemplate.name.trim() || !newTemplate.condition.trim()}>
                Enregistrer le modèle
              </Button>
            </div>
          </Card>
        )}
        <TemplateSelector
          onCreateTemplate={() => setNewTemplate({ name: '', condition: consultationData?.diagnostic?.split('\n')[0].slice(0, 120) || '' })}
          onSelectTemplate={(selected) => {
            const known = new Set(selectedMedications.map(m => m.product_name));
            const meds = (selected.data.medications || []).filter(m => !known.has(m.drug_name)).map(m => ({
              id: crypto.randomUUID(),
              cnk: /^\d{7}$/.test(m.drug_id || '') ? m.drug_id : undefined,
              product_name: m.drug_name,
              dosage_prescribed: m.dosage || '',
              frequency: m.frequency || '',
              duration: m.duration || '',
              instructions: m.instructions || ''
            }));
            setSelectedMedications(prev => [...prev, ...meds]);
            setShowTemplates(false);
            toast.success('Modèle appliqué');
          }}
          currentMedications={selectedMedications}
        />
        </div>
      )}

      <InteractionChecker selectedMedications={selectedMedications} patientId={patient.id} patient={patient} />

      {selectedMedications.length > 0 && (
        <div className="space-y-3">
          <Label className="font-semibold block">Médicaments prescrits ({selectedMedications.length})</Label>
          {selectedMedications.map((med, index) => (
            <div key={med.id || med.cnk || index} className="space-y-2">
              <Card className="p-3">
                <div className="flex items-start gap-3">
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold">{med.product_name}</h3>
                        {med.substance_name && <p className="text-xs text-slate-600">{med.substance_name}</p>}
                        {med.cnk && <Badge variant="outline" className="text-xs mt-1">CNK: {med.cnk}</Badge>}
                      </div>
                      <Button variant="ghost" size="icon" aria-label={`Retirer ${med.product_name}`} onClick={() => onRemove(index)} className="text-red-600 hover:bg-red-50">
                        <X />
                      </Button>
                    </div>
                    <DosageScheduler
                      medication={med}
                      onChange={(data) => onChange(index, {
                        frequency: data.frequency,
                        duration: data.duration,
                        instructions: data.notes
                      })}
                    />
                  </div>
                </div>
              </Card>
              <GenericAlternatives
                medication={med}
                onSelectAlternative={(alt) => {
                  const updated = selectedMedications.map((m, i) => 
                    i === index ? { ...alt, id: med.id, dosage_prescribed: med.dosage_prescribed, frequency: med.frequency, duration: med.duration, instructions: med.instructions } : m
                  );
                  setSelectedMedications(updated);
                }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function NonDrugSection({ data, onChange }) {
  const SUGGESTIONS = [
    'Repos au lit', 'Régime alimentaire adapté', 'Kinésithérapie', 
    'Arrêt tabac', 'Activité physique modérée', 'Surélévation du membre',
    'Application de glace', 'Contention élastique', 'Bains de bouche',
    'Hygiène nasale (sérum physiologique)'
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 mb-2">
        {SUGGESTIONS.map(s => (
          <Button
            key={s}
            variant="outline"
            onClick={() => onChange({ ...data, non_drug_treatment: (data.non_drug_treatment ? data.non_drug_treatment + '\n' : '') + '- ' + s })}
          >
            + {s}
          </Button>
        ))}
      </div>
      <Textarea
        value={data.non_drug_treatment || ''}
        onChange={(e) => onChange({ ...data, non_drug_treatment: e.target.value })}
        placeholder="Mesures hygiéno-diététiques, physiothérapie, conseils..."
        className="h-28 resize-none"
      />
    </div>
  );
}

function LabOrdersSection({ data, onChange }) {
  const COMMON_LABS = [
    'Biologie sanguine complète', 'CRP', 'Glycémie à jeun', 'HbA1c',
    'Bilan lipidique', 'TSH', 'Ferritine', 'Vitamine D', 'Créatinine/eGFR',
    'Bandelette urinaire', 'ECG', 'Radiographie thorax', 'Échographie abdominale'
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 mb-2">
        {COMMON_LABS.map(lab => (
          <Button
            key={lab}
            variant="outline"
            onClick={() => onChange({ ...data, lab_orders: (data.lab_orders ? data.lab_orders + '\n' : '') + '- ' + lab })}
          >
            + {lab}
          </Button>
        ))}
      </div>
      <Textarea
        value={data.lab_orders || ''}
        onChange={(e) => onChange({ ...data, lab_orders: e.target.value })}
        placeholder="Analyses de sang, imagerie, bilans demandés..."
        className="h-28 resize-none"
      />
      <Textarea
        value={data.lab_clinical_info || ''}
        onChange={(e) => onChange({ ...data, lab_clinical_info: e.target.value })}
        placeholder="Renseignements cliniques pour le biologiste ou le radiologue"
        className="h-20 resize-none"
      />
      <PlanNotice>
        Ce texte va dans la note. Rien n&apos;est envoyé au laboratoire : remettez au patient votre formulaire de demande.
      </PlanNotice>
      <TaskDate
        id="lab-check-date"
        label="Me rappeler de vérifier les résultats le"
        value={data.lab_check_date}
        onChange={(lab_check_date) => onChange({ ...data, lab_check_date })}
      />
    </div>
  );
}

/** Ce que l'enregistrement fera vraiment de cette rubrique. */
function PlanNotice({ children }) {
  return <p className="rounded-2xl bg-blue-50 p-3 text-sm text-blue-900">{children}</p>;
}

/** Date d'une tâche de suivi. Vide : aucune tâche n'est créée. */
function TaskDate({ id, label, value, onChange }) {
  const suggestion = format(addWeeks(new Date(), 2), 'yyyy-MM-dd');
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id={id} type="date" className="w-48" value={value || ''} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => onChange(e.target.value)} />
        {value
          ? <Button variant="ghost" onClick={() => onChange('')}>Retirer</Button>
          : <Button variant="outline" onClick={() => onChange(suggestion)}>Dans 2 semaines</Button>}
      </div>
      <p className="text-sm text-muted-foreground">
        {value ? 'Une tâche sera créée dans le dossier et au tableau de bord.' : 'Sans date, aucune tâche n\'est créée.'}
      </p>
    </div>
  );
}

function CertificatesSection({ data, onChange, visitDay }) {
  const start = data.cert_start_date || visitDay;
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Type de certificat">
        {Object.entries(CERTIFICATE_LABELS).map(([type, label]) => (
          <Button
            key={type}
            variant={data.certificate_type === type ? 'default' : 'outline'}
            aria-pressed={data.certificate_type === type}
            className="h-auto min-h-12 whitespace-normal py-2"
            onClick={() => onChange({ ...data, certificate_type: data.certificate_type === type ? '' : type })}
          >
            {type === 'personnalise' ? 'Certificat à rédiger' : label}
          </Button>
        ))}
      </div>

      {data.certificate_type === 'arret_travail' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="cert-start">Premier jour</Label>
            <Input id="cert-start" type="date" className="mt-1"
              value={start}
              onChange={(e) => onChange({ ...data, cert_start_date: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="cert-end">Dernier jour inclus</Label>
            <Input id="cert-end" type="date" className="mt-1"
              value={data.cert_end_date || ''}
              min={start}
              onChange={(e) => onChange({ ...data, cert_end_date: e.target.value })}
            />
          </div>
        </div>
      )}

      <Textarea
        value={data.certificate_notes || ''}
        onChange={(e) => onChange({ ...data, certificate_notes: e.target.value })}
        placeholder="Texte imprimé sur le certificat (restrictions, sorties autorisées…). N'y mettez pas de diagnostic."
        className="h-20 resize-none"
      />
      {data.certificate_type && (
        <PlanNotice>Le certificat sera créé à l&apos;enregistrement, à imprimer et à signer. Il n&apos;est envoyé à personne.</PlanNotice>
      )}
    </div>
  );
}

function FollowUpSection({ data, onChange }) {
  const FOLLOWUP_OPTIONS = ['1 semaine', '2 semaines', '1 mois', '3 mois', '6 mois', 'Si pas d\'amélioration'];
  const due = followUpDate(data.followup_delay);

  return (
    <div className="space-y-3">
      <Label className="text-sm">Revoir le patient dans</Label>
      <div className="flex flex-wrap gap-2">
        {FOLLOWUP_OPTIONS.map(opt => (
          <Button
            key={opt}
            variant={data.followup_delay === opt ? "default" : "outline"}
            aria-pressed={data.followup_delay === opt}
            onClick={() => onChange({ ...data, followup_delay: data.followup_delay === opt ? '' : opt })}
          >
            {opt}
          </Button>
        ))}
      </div>
      <Textarea
        value={data.followup_notes || ''}
        onChange={(e) => onChange({ ...data, followup_notes: e.target.value })}
        placeholder="Consignes de suivi, signes d'alerte"
        className="h-20 resize-none"
      />
      <PlanNotice>
        {due
          ? `Une tâche « Revoir le patient » sera créée pour le ${formatDate(due)}, dans le dossier et au tableau de bord. Aucun rendez-vous n'est pris : fixez-le dans l'agenda.`
          : "Ce texte va dans la note. Aucun rendez-vous n'est pris et rien n'est envoyé au patient."}
      </PlanNotice>
    </div>
  );
}

function ReferralSection({ data, onChange }) {
  const SPECIALTIES = [
    'Cardiologue', 'Dermatologue', 'ORL', 'Ophtalmologue', 'Pneumologue',
    'Gastro-entérologue', 'Rhumatologue', 'Neurologue', 'Urologue', 'Gynécologue',
    'Orthopédiste', 'Psychiatre', 'Endocrinologue', 'Chirurgien'
  ];

  return (
    <div className="space-y-3">
      <Label className="text-sm">Spécialité</Label>
      <div className="flex flex-wrap gap-2">
        {SPECIALTIES.map(spec => (
          <Button
            key={spec}
            variant={data.referral_specialty === spec ? "default" : "outline"}
            aria-pressed={data.referral_specialty === spec}
            onClick={() => onChange({ ...data, referral_specialty: data.referral_specialty === spec ? '' : spec })}
          >
            {spec}
          </Button>
        ))}
      </div>
      <Textarea
        value={data.referral_notes || ''}
        onChange={(e) => onChange({ ...data, referral_notes: e.target.value })}
        placeholder="Motif du renvoi, question posée au spécialiste"
        className="h-24 resize-none"
      />
      <PlanNotice>
        Ce texte va dans la note. La lettre n&apos;est ni créée ni envoyée : rédigez-la avec le bouton « Document » du dossier.
      </PlanNotice>
      <TaskDate
        id="referral-check-date"
        label="Me rappeler de vérifier la réponse le"
        value={data.referral_check_date}
        onChange={(referral_check_date) => onChange({ ...data, referral_check_date })}
      />
    </div>
  );
}