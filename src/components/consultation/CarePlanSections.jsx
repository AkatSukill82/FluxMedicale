import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { BookOpen, Search, Shield, X } from 'lucide-react';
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

/** Ajoute un médicament, sans doublon. Posologie et durée restent vides : c'est au médecin de les fixer. */
export const addDrug = (list, drug) => (
  list.some((m) => (m.cnk && drug.cnk && String(m.cnk) === String(drug.cnk)) || m.product_name === drug.product_name)
    ? list
    : [...list, {
      ...drug,
      id: crypto.randomUUID(),
      dosage_prescribed: drug.strength ? `${drug.strength}${drug.unit || ''}` : '',
      frequency: '',
      duration: '',
    }]
);

/** Parties qu'on peut ajouter à la consultation, et ce qu'elles remplissent dans carePlanData. */
export const PLAN_FIELDS = {
  lab_orders: ['lab_orders', 'lab_clinical_info', 'lab_check_date'],
  certificates: ['certificate_type', 'cert_start_date', 'cert_end_date', 'certificate_notes'],
  followup: ['followup_delay', 'followup_notes'],
  referral: ['referral_specialty', 'referral_notes', 'referral_check_date'],
};

export default function CarePlanSection({ id, ...props }) {
  const { carePlanData, setCarePlanData, visitDay } = props;
  switch (id) {
    case 'medications': return <MedicationsSection {...props} />;
    case 'lab_orders': return <LabOrdersSection data={carePlanData} onChange={setCarePlanData} />;
    case 'certificates': return <CertificatesSection data={carePlanData} onChange={setCarePlanData} visitDay={visitDay} />;
    case 'followup': return <FollowUpSection data={carePlanData} onChange={setCarePlanData} />;
    case 'referral': return <ReferralSection data={carePlanData} onChange={setCarePlanData} />;
    default: return null;
  }
}

function MedicationsSection({ patient, selectedMedications, setSelectedMedications, consultationData, prescriptionSafety, onChapterIV }) {
  const queryClient = useQueryClient();
  const [showTemplates, setShowTemplates] = useState(false);
  const [newTemplate, setNewTemplate] = useState(null);

  const onAdd = (drug) => setSelectedMedications((prev) => addDrug(prev, drug));
  const onRemove = (index) => setSelectedMedications((prev) => prev.filter((_, i) => i !== index));
  const onChange = (index, changes) => setSelectedMedications((prev) => prev.map((m, i) => (i === index ? { ...m, ...changes } : m)));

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
      <AllergyInteractionBanner patient={patient} {...prescriptionSafety} />

      {!showTemplates ? (
        <div className="space-y-2">
          <SAMv2Search onSelect={onAdd} selectedMedications={selectedMedications} patient={patient} />
          <Button variant="ghost" size="sm" onClick={() => setShowTemplates(true)}><BookOpen /> Prendre un de mes modèles</Button>
        </div>
      ) : (
        <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => setShowTemplates(false)}><Search /> Revenir à la recherche</Button>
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
                      {med.chapter_iv_request_id
                        ? <Badge className="ml-auto bg-green-100 text-green-800">Demande Chapitre IV créée</Badge>
                        : <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onChapterIV(med)}><Shield /> Chapitre IV</Button>}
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
        {value ? 'Une tâche sera créée dans le dossier du patient.' : 'Sans date, aucune tâche n\'est créée.'}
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
          ? `Une tâche « Revoir le patient » sera créée pour le ${formatDate(due)}, dans le dossier du patient. Aucun rendez-vous n'est pris : fixez-le dans l'agenda.`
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
        Ce texte va dans la note. La lettre n&apos;est ni créée ni envoyée : rédigez-la avec « Document » dans le dossier.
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