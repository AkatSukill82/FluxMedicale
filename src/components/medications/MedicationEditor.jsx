import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, RefreshCw, Search, Shield, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { describeTreatment } from '../patients/treatment';
import DosageScheduler from './DosageScheduler';
import InteractionChecker from './InteractionChecker';
import { realCnk } from './inventedCnk';
import { addDrug, addDrugs } from './medicationList';
import PackNotice from './PackNotice';
import { useSam } from './useSam';
import SAMv2Search from './SAMv2Search';
import TemplateSelector from './TemplateSelector';
import UsualDrugs from './UsualDrugs';

/** Ce que le patient prend déjà, sous les yeux pendant qu'on prescrit. */
function CurrentTreatment({ safetyData, canRenew, onRenew, className }) {
  const { ongoingMeds, isLoading, dataUnavailable } = safetyData;
  const drugs = [...new Set(describeTreatment(ongoingMeds))];
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-secondary px-4 py-2.5 text-sm', className)}>
      <p className="min-w-0 flex-1 basis-52 break-words">
        <span className="font-medium">Traitement en cours : </span>
        {isLoading ? 'lecture…' : dataUnavailable ? 'lecture impossible, à vérifier dans le dossier.'
          : drugs.length ? <span translate="no">{drugs.join(' ; ')}</span> : 'aucun encodé.'}
      </p>
      {canRenew && <Button variant="outline" size="sm" onClick={onRenew}><RefreshCw /> Renouveler</Button>}
    </div>
  );
}

/**
 * Médicaments à prescrire : la même saisie dans la consultation et pour une ordonnance seule.
 *
 * @param {object[]} medications  voir addDrug
 * @param {(update: (list: object[]) => object[]) => void} setMedications
 * @param {object} safetyData  résultat de usePatientSafetyData
 * @param {(medication: object) => void} onChapterIV
 * @param {string} [diagnosis]  proposé comme indication d'un nouveau modèle
 * @param {string} [currentClassName]  pour masquer le traitement en cours là où il est déjà affiché
 */
export default function MedicationEditor({ patient, medications, setMedications, safetyData, onChapterIV, diagnosis = '', currentClassName }) {
  const queryClient = useQueryClient();
  const { base } = useSam();
  const [showTemplates, setShowTemplates] = useState(false);
  const [newTemplate, setNewTemplate] = useState(null);

  const onAdd = (drug) => setMedications((prev) => addDrug(prev, drug));
  const onChange = (index, changes) => setMedications((prev) => prev.map((m, i) => (i === index ? { ...m, ...changes } : m)));

  const saveTemplate = useMutation({
    mutationFn: () => base44.entities.TherapeuticScheme.create({
      name: newTemplate.name.trim(),
      condition: newTemplate.condition.trim(),
      medications: medications.map((m) => ({
        drug_id: String(m.cnk || ''),
        drug_name: m.product_name,
        dosage: m.dosage_prescribed || '',
        frequency: m.frequency || '',
        duration: m.duration || '',
        instructions: m.instructions || '',
      })),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['therapeutic-schemes'] });
      setNewTemplate(null);
      toast.success('Modèle enregistré');
    },
    onError: () => toast.error("Le modèle n'a pas pu être enregistré"),
  });

  /** Médicament inconnu de la liste officielle : le bouton reste, au cas où. */
  const mayNeedChapterIV = (med) => { const known = base?.byCnk(med.cnk); return !known || !!known.chapter_iv; };

  const applyTemplate = ({ data }) => {
    const known = new Set(medications.map((m) => m.product_name));
    setMedications((prev) => [...prev, ...(data.medications || []).filter((m) => !known.has(m.drug_name)).map((m) => ({
      id: crypto.randomUUID(),
      cnk: /^\d{7}$/.test(m.drug_id || '') ? realCnk(m.drug_id) : undefined,
      product_name: m.drug_name,
      dosage_prescribed: m.dosage || '',
      frequency: m.frequency || '',
      duration: m.duration || '',
      instructions: m.instructions || '',
    }))]);
    setShowTemplates(false);
    toast.success('Modèle appliqué');
  };

  return (
    <div className="min-w-0 space-y-4">
      <CurrentTreatment
        safetyData={safetyData} className={currentClassName}
        // Tout est déjà dans la liste : rien à ajouter.
        canRenew={addDrugs(medications, safetyData.renewableMeds).length > medications.length}
        onRenew={() => setMedications((prev) => addDrugs(prev, safetyData.renewableMeds))}
      />

      {!showTemplates ? (
        <div className="space-y-2">
          <SAMv2Search
            onSelect={onAdd} selectedMedications={medications}
            whenEmpty={medications.length === 0 && <UsualDrugs patient={patient} onSelect={onAdd} />}
          />
          <Button variant="ghost" size="sm" onClick={() => setShowTemplates(true)}><BookOpen /> Prendre un de mes modèles</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <Button variant="ghost" size="sm" onClick={() => setShowTemplates(false)}><Search /> Revenir à la recherche</Button>
          {newTemplate && (
            <Card className="space-y-3 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="template-name">Nom du modèle *</Label>
                  <Input
                    id="template-name" autoFocus value={newTemplate.name}
                    onChange={(e) => setNewTemplate({ ...newTemplate, name: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="template-condition">Indication *</Label>
                  <Input
                    id="template-condition" value={newTemplate.condition}
                    onChange={(e) => setNewTemplate({ ...newTemplate, condition: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setNewTemplate(null)}>Annuler</Button>
                <Button
                  size="sm" onClick={() => saveTemplate.mutate()}
                  disabled={saveTemplate.isPending || !newTemplate.name.trim() || !newTemplate.condition.trim()}
                >
                  Enregistrer le modèle
                </Button>
              </div>
            </Card>
          )}
          <TemplateSelector
            onCreateTemplate={() => setNewTemplate({ name: '', condition: diagnosis.split('\n')[0].slice(0, 120) })}
            onSelectTemplate={applyTemplate}
            currentMedications={medications}
          />
        </div>
      )}

      <InteractionChecker selectedMedications={medications} patientId={patient.id} patient={patient} />

      {medications.length > 0 && (
        <section aria-label="Médicaments prescrits" className="space-y-3">
          <h3 className="font-semibold">Médicaments prescrits ({medications.length})</h3>
          {medications.map((med, index) => (
            <div key={med.id || med.cnk || index} className="space-y-2">
              <Card className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1 basis-40" translate="no">
                    <h4 className="break-words font-bold">{med.product_name}</h4>
                    {(med.substance_name || med.cnk) && (
                      <p className="text-sm text-muted-foreground">{[med.substance_name, med.cnk && `CNK ${med.cnk}`].filter(Boolean).join(', ')}</p>
                    )}
                  </div>
                  <div className="-mr-2 flex items-center">
                    {med.chapter_iv_request_id
                      ? <Badge className="mr-2 bg-green-100 text-green-800">Demande Chapitre IV créée</Badge>
                      : mayNeedChapterIV(med) && <Button variant="ghost" size="sm" onClick={() => onChapterIV(med)}><Shield /> Chapitre IV</Button>}
                    <Button
                      variant="ghost" size="icon" aria-label={`Retirer ${med.product_name}`} className="text-red-600 hover:bg-red-50"
                      onClick={() => setMedications((prev) => prev.filter((_, i) => i !== index))}
                    >
                      <X />
                    </Button>
                  </div>
                </div>
                <PackNotice
                  medication={med}
                  // Rien de l'ancien produit ne subsiste, sauf ce que le médecin a écrit.
                  onReplace={(other) => setMedications((prev) => prev.map((m, i) => (i === index ? {
                    ...other, id: med.id, dosage_prescribed: med.dosage_prescribed, frequency: med.frequency, duration: med.duration,
                    instructions: med.instructions, quantity: med.quantity,
                  } : m)))}
                />
                <DosageScheduler
                  medication={med}
                  onChange={({ frequency, duration, notes, quantity }) => onChange(index, { frequency, duration, instructions: notes, quantity })}
                />
              </Card>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
