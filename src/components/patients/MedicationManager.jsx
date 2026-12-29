import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { AlertTriangle, Check, ChevronsUpDown, Ellipsis, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { doneWithUndo } from '@/lib/undo';
import { format, isValid } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { cn } from '@/lib/utils';
import DrugInteractionChecker from '../clinical/DrugInteractionChecker';
import { getDrugName, toDrugList } from '../prescriptions/drugSafety';
import { usePermissions, PERMISSIONS } from '../auth/RBACGuard';
import { LookIcon } from './record/look';
import { FREQUENCY_OPTIONS } from './treatment';

// Radix Select interdit une valeur vide : sentinelle pour « Aucune catégorie »
const NO_CATEGORY = 'aucune';

// Catégories d'interactions pour médicaments personnalisés
const INTERACTION_CATEGORIES = [
  { value: NO_CATEGORY, label: 'Aucune catégorie' },
  { value: 'ains', label: 'AINS (Anti-inflammatoires)' },
  { value: 'corticoide', label: 'Corticoïde' },
  { value: 'anticoagulant', label: 'Anticoagulant' },
  { value: 'antiagrégant', label: 'Antiagrégant plaquettaire' },
  { value: 'iec', label: 'IEC / ARA2' },
  { value: 'betabloquant', label: 'Bêtabloquant' },
  { value: 'diuretique', label: 'Diurétique' },
  { value: 'statine', label: 'Statine' },
  { value: 'isrs', label: 'Antidépresseur ISRS' },
  { value: 'benzodiazepine', label: 'Benzodiazépine' },
  { value: 'opioide', label: 'Opioïde' },
  { value: 'macrolide', label: 'Macrolide (antibiotique)' },
  { value: 'fluoroquinolone', label: 'Fluoroquinolone (antibiotique)' },
  { value: 'metformine', label: 'Metformine' },
  { value: 'sulfamide', label: 'Sulfamide hypoglycémiant' },
  { value: 'lithium', label: 'Lithium' },
  { value: 'digoxine', label: 'Digoxine' },
  { value: 'potassium', label: 'Potassium' },
];

// Liste des médicaments courants pré-remplis
const COMMON_MEDICATIONS = [
  // Antihypertenseurs
  { name: 'Amlodipine', category: 'Antihypertenseur', defaultDosage: '5mg' },
  { name: 'Lisinopril', category: 'Antihypertenseur', defaultDosage: '10mg' },
  { name: 'Losartan', category: 'Antihypertenseur', defaultDosage: '50mg' },
  { name: 'Bisoprolol', category: 'Antihypertenseur', defaultDosage: '5mg' },
  { name: 'Ramipril', category: 'Antihypertenseur', defaultDosage: '5mg' },
  
  // Antidiabétiques
  { name: 'Metformine', category: 'Antidiabétique', defaultDosage: '500mg' },
  { name: 'Gliclazide', category: 'Antidiabétique', defaultDosage: '30mg' },
  { name: 'Sitagliptine', category: 'Antidiabétique', defaultDosage: '100mg' },
  { name: 'Empagliflozine', category: 'Antidiabétique', defaultDosage: '10mg' },
  
  // Statines
  { name: 'Atorvastatine', category: 'Hypolipémiant', defaultDosage: '20mg' },
  { name: 'Rosuvastatine', category: 'Hypolipémiant', defaultDosage: '10mg' },
  { name: 'Simvastatine', category: 'Hypolipémiant', defaultDosage: '20mg' },
  
  // Anticoagulants/Antiagrégants
  { name: 'Aspirine', category: 'Antiagrégant', defaultDosage: '100mg' },
  { name: 'Clopidogrel', category: 'Antiagrégant', defaultDosage: '75mg' },
  { name: 'Rivaroxaban', category: 'Anticoagulant', defaultDosage: '20mg' },
  { name: 'Apixaban', category: 'Anticoagulant', defaultDosage: '5mg' },
  
  // Antiacides/IPP
  { name: 'Oméprazole', category: 'IPP', defaultDosage: '20mg' },
  { name: 'Pantoprazole', category: 'IPP', defaultDosage: '40mg' },
  { name: 'Esoméprazole', category: 'IPP', defaultDosage: '20mg' },
  
  // Thyroïde
  { name: 'Lévothyroxine', category: 'Thyroïde', defaultDosage: '50µg' },
  
  // Antidépresseurs/Anxiolytiques
  { name: 'Sertraline', category: 'Antidépresseur', defaultDosage: '50mg' },
  { name: 'Escitalopram', category: 'Antidépresseur', defaultDosage: '10mg' },
  { name: 'Alprazolam', category: 'Anxiolytique', defaultDosage: '0.25mg' },
  
  // Antalgiques
  { name: 'Paracétamol', category: 'Antalgique', defaultDosage: '1g' },
  { name: 'Ibuprofène', category: 'AINS', defaultDosage: '400mg' },
  { name: 'Tramadol', category: 'Antalgique', defaultDosage: '50mg' },
  
  // Respiratoire
  { name: 'Salbutamol', category: 'Bronchodilatateur', defaultDosage: '100µg/dose' },
  { name: 'Budésonide/Formotérol', category: 'Corticoïde inhalé', defaultDosage: '160/4.5µg' },
  { name: 'Montelukast', category: 'Antileucotriène', defaultDosage: '10mg' },
  
  // Autres
  { name: 'Furosémide', category: 'Diurétique', defaultDosage: '40mg' },
  { name: 'Spironolactone', category: 'Diurétique', defaultDosage: '25mg' },
  { name: 'Allopurinol', category: 'Antigoutteux', defaultDosage: '100mg' },
];

/**
 * Ce que le patient prend sans ordonnance du cabinet.
 *
 * @param {(isDirty: boolean) => void} [onDirtyChange]  un médicament est en cours de saisie
 */
export default function MedicationManager({ patient, onDirtyChange }) {
  const queryClient = useQueryClient();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editingMedication, setEditingMedication] = useState(null);
  const [comboboxOpen, setComboboxOpen] = useState(false);
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);

  const [formData, setFormData] = useState({
    name: '',
    dosage: '',
    frequency: '',
    customFrequency: '',
    startDate: '',
    endDate: '',
    notes: '',
    archived: false,
    isCustom: false,
    interactionCategory: ''
  });

  const isDirty = isFormOpen && Boolean(formData.name.trim());
  const noteDirty = useRef(onDirtyChange);
  noteDirty.current = onDirtyChange;
  useEffect(() => { noteDirty.current?.(isDirty); }, [isDirty]);
  useEffect(() => () => noteDirty.current?.(false), []);

  // Parse les médicaments du patient (format JSON ou texte)
  const parseMedications = (text = patient.medicaments_actuels) => {
    if (!text) return [];
    
    try {
      // Essayer de parser comme JSON
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed.filter(Boolean).map((m, idx) =>
          typeof m === 'string' ? { id: `legacy-${idx}`, name: m } : { ...m, id: m.id || `legacy-${idx}`, name: m.name || '' }
        );
      }
      throw new Error('format texte');
    } catch {
      // Texte libre : « Bisoprolol 2,5 mg, 1 le matin » est un seul médicament, malgré ses virgules.
      return toDrugList(text).map((drug, idx) => ({
        id: `legacy-${idx}`,
        name: getDrugName(drug),
        dosage: '',
        frequency: '',
        startDate: '',
        endDate: '',
        notes: '',
        archived: false,
        isCustom: false,
        interactionCategory: ''
      })).filter(m => m.name);
    }
  };

  const medications = parseMedications();
  const activeMedications = medications.filter(m => !m.archived);
  const archivedMedications = medications.filter(m => m.archived);

  const saveList = (list) => base44.entities.Patient.update(patient.id, { medicaments_actuels: JSON.stringify(list) });
  // Attendre le dossier à jour : la prochaine modification repart de cette liste
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
    queryClient.invalidateQueries({ queryKey: ['patient-safety', patient.id] });
  };
  const updatePatientMutation = useMutation({
    mutationFn: ({ list }) => saveList(list),
    onSuccess: async (_, { before }) => {
      await refresh();
      if (!before) { toast.success('Médicaments mis à jour'); return; }
      doneWithUndo('Traitement arrêté', async () => {
        // La liste a pu changer entre-temps : seul ce traitement revient comme avant.
        const [fresh] = await base44.entities.Patient.filter({ id: patient.id });
        await saveList(parseMedications(fresh.medicaments_actuels).map((m) => (m.id === before.id ? before : m)));
        await refresh();
      });
    },
    onError: (error) => {
      toast.error("Les médicaments n'ont pas été enregistrés", { description: plainError(error) });
    }
  });

  const handleSelectMedication = (medicationName) => {
    const found = COMMON_MEDICATIONS.find(m => m.name === medicationName);
    setFormData({
      ...formData,
      name: medicationName,
      dosage: found?.defaultDosage || ''
    });
    setComboboxOpen(false);
  };

  const handleSaveMedication = () => {
    if (!formData.name.trim()) {
      toast.error('Veuillez entrer le nom du médicament');
      return;
    }

    const newMedication = {
      id: editingMedication?.id || `med-${Date.now()}`,
      name: formData.name.trim(),
      dosage: formData.dosage.trim(),
      frequency: formData.frequency === 'autre' ? (formData.customFrequency || '').trim() : formData.frequency,
      startDate: formData.startDate,
      endDate: formData.endDate,
      notes: formData.notes.trim(),
      archived: formData.archived,
      isCustom: formData.isCustom,
      interactionCategory: formData.isCustom ? formData.interactionCategory : ''
    };

    if (newMedication.startDate && newMedication.endDate && newMedication.endDate < newMedication.startDate) {
      toast.error('La date de fin précède la date de début');
      return;
    }

    let newMedications;
    if (editingMedication) {
      newMedications = medications.map(m => 
        m.id === editingMedication.id ? newMedication : m
      );
    } else {
      newMedications = [...medications, newMedication];
    }

    // Ne fermer qu'en cas de succès, pour ne pas perdre la saisie
    updatePatientMutation.mutate({ list: newMedications }, { onSuccess: resetForm });
  };

  const handleArchive = (medication) => {
    const newMedications = medications.map(m => 
      m.id === medication.id ? { ...m, archived: true, endDate: format(new Date(), 'yyyy-MM-dd') } : m
    );
    updatePatientMutation.mutate({ list: newMedications, before: medication });
  };

  const handleRestore = (medication) => {
    const newMedications = medications.map(m => 
      m.id === medication.id ? { ...m, archived: false, endDate: '' } : m
    );
    updatePatientMutation.mutate({ list: newMedications });
  };

  const handleEdit = (medication) => {
    const freq = FREQUENCY_OPTIONS.find(f => f.value === medication.frequency);
    setEditingMedication(medication);
    setFormData({
      name: medication.name,
      dosage: medication.dosage || '',
      frequency: freq ? medication.frequency : (medication.frequency ? 'autre' : ''),
      customFrequency: freq ? '' : (medication.frequency || ''),
      startDate: medication.startDate || '',
      endDate: medication.endDate || '',
      notes: medication.notes || '',
      archived: medication.archived || false,
      isCustom: medication.isCustom || false,
      interactionCategory: medication.interactionCategory || ''
    });
    setIsFormOpen(true);
  };

  const resetForm = () => {
    setFormData({
      name: '',
      dosage: '',
      frequency: '',
      customFrequency: '',
      startDate: '',
      endDate: '',
      notes: '',
      archived: false,
      isCustom: false,
      interactionCategory: ''
    });
    setEditingMedication(null);
    setIsFormOpen(false);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return null;
    const date = new Date(dateStr);
    return isValid(date) ? format(date, 'dd/MM/yyyy', { locale: dateLocale }) : null;
  };

  const labelOf = (frequency) => FREQUENCY_OPTIONS.find((f) => f.value === frequency)?.label;

  return (
    <section aria-labelledby="autres-medicaments" className="rounded-xl bg-card p-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
          <LookIcon look="ordonnance" />
          <div className="min-w-0">
            <h2 id="autres-medicaments" className="text-base font-semibold leading-tight">Autres médicaments</h2>
            {activeMedications.length === 0 && <p className="text-sm leading-snug text-muted-foreground">Notez ici ce qui est pris sans ordonnance du cabinet.</p>}
          </div>
        </div>
        {canEdit && !isFormOpen && <Button size="sm" variant="secondary" onClick={() => setIsFormOpen(true)}><Plus /> Ajouter</Button>}
      </div>

      <div className="mt-3 empty:hidden"><DrugInteractionChecker medications={activeMedications} /></div>

      {activeMedications.length > 0 && (
        <ul className="mt-2.5 divide-y rounded-lg bg-green-50/70 px-3">
          {activeMedications.map((med) => (
            <li key={med.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="break-words"><span translate="no" className="font-semibold">{med.name}</span>{med.dosage && <span translate="no" className="text-muted-foreground"> {med.dosage}</span>}</p>
                {med.frequency && (labelOf(med.frequency) ? <p className="text-sm">{labelOf(med.frequency)}</p> : <p translate="no" className="break-words text-sm">{med.frequency}</p>)}
                {(med.startDate || med.endDate) && (
                  <p className="tabular flex flex-wrap gap-x-2 text-sm text-muted-foreground">
                    {med.startDate && <span>{`Depuis ${formatDate(med.startDate)}`}</span>}{med.endDate && <span>{`Jusqu'au ${formatDate(med.endDate)}`}</span>}
                  </p>
                )}
                {med.notes && <p translate="no" className="break-words text-sm text-muted-foreground">{med.notes}</p>}
              </div>
              {canEdit && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" disabled={updatePatientMutation.isPending} aria-label={`Autres actions, ${med.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => handleEdit(med)}>Modifier</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => handleArchive(med)}>Arrêter ce traitement</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>
      )}

      {archivedMedications.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer rounded px-1 py-1.5 text-muted-foreground hover:text-foreground">{`Arrêtés (${archivedMedications.length})`}</summary>
          <ul className="divide-y px-1">
            {archivedMedications.map((med) => (
              <li key={med.id} className="flex items-center gap-2 py-1.5 text-muted-foreground">
                <p className="min-w-0 flex-1 break-words"><span translate="no">{[med.name, med.dosage].filter(Boolean).join(' ')}</span>{med.endDate && <span className="tabular block">{`Arrêté le ${formatDate(med.endDate)}`}</span>}</p>
                {canEdit && <Button variant="ghost" size="sm" onClick={() => handleRestore(med)} disabled={updatePatientMutation.isPending} aria-label={`Reprendre ${med.name}`}>Reprendre</Button>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {isFormOpen && (
        <form aria-label={editingMedication ? 'Modifier le médicament' : 'Ajouter un médicament'} className="mt-3 space-y-4 rounded-xl border p-4 duration-200 animate-in fade-in" onSubmit={(event) => { event.preventDefault(); handleSaveMedication(); }}>
            <h3 className="text-base font-semibold">{editingMedication ? 'Modifier le médicament' : 'Ajouter un médicament'}</h3>
            <label className="flex cursor-pointer items-center gap-3">
              <Checkbox checked={formData.isCustom} onCheckedChange={(on) => setFormData({ ...formData, isCustom: on === true })} />
              Médicament absent de la liste proposée
            </label>

            {/* Sélecteur de médicament avec combobox */}
            <div className="space-y-2">
              <Label>Médicament *</Label>
              {formData.isCustom ? (
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Nom du médicament personnalisé..."
                />
              ) : (
                <Popover open={comboboxOpen} onOpenChange={setComboboxOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={comboboxOpen}
                      className="w-full justify-between"
                    >
                      {formData.name || "Sélectionner ou saisir..."}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-full p-0" align="start">
                    <Command>
                      <CommandInput 
                        placeholder="Rechercher un médicament..." 
                        value={formData.name}
                        onValueChange={(val) => setFormData({ ...formData, name: val })}
                      />
                      <CommandList>
                        <CommandEmpty>
                          <button
                            type="button"
                            className="w-full p-2 text-sm hover:bg-muted rounded"
                            onClick={() => setComboboxOpen(false)}
                          >
                            Utiliser « {formData.name} »
                          </button>
                        </CommandEmpty>
                        {Object.entries(
                          COMMON_MEDICATIONS.reduce((acc, med) => {
                            if (!acc[med.category]) acc[med.category] = [];
                            acc[med.category].push(med);
                            return acc;
                          }, {})
                        ).map(([category, meds]) => (
                          <CommandGroup key={category} heading={category}>
                            {meds.map((med) => (
                              <CommandItem
                                key={med.name}
                                value={med.name}
                                onSelect={() => handleSelectMedication(med.name)}
                              >
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4",
                                    formData.name === med.name ? "opacity-100" : "opacity-0"
                                  )}
                                />
                                {med.name}
                                <span className="ml-auto text-xs text-muted-foreground">
                                  {med.defaultDosage}
                                </span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        ))}
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              )}
            </div>

            {/* Catégorie d'interaction pour médicaments personnalisés */}
            {formData.isCustom && (
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-orange-500" />
                  Catégorie d'interaction (pour alertes)
                </Label>
                <Select
                  value={formData.interactionCategory || NO_CATEGORY}
                  onValueChange={(val) => setFormData({ ...formData, interactionCategory: val === NO_CATEGORY ? '' : val })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Associer à une classe médicamenteuse..." />
                  </SelectTrigger>
                  <SelectContent>
                    {INTERACTION_CATEGORIES.map((cat) => (
                      <SelectItem key={cat.value} value={cat.value}>
                        {cat.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Associez ce médicament à une classe pour détecter les interactions avec d'autres traitements.
                </p>
              </div>
            )}

            {/* Dosage */}
            <div className="space-y-2">
              <Label>Dosage</Label>
              <Input
                value={formData.dosage}
                onChange={(e) => setFormData({ ...formData, dosage: e.target.value })}
                placeholder="Ex: 500mg, 10ml..."
              />
            </div>

            {/* Fréquence */}
            <div className="space-y-2">
              <Label>Fréquence</Label>
              <Select
                value={formData.frequency}
                onValueChange={(val) => setFormData({ ...formData, frequency: val })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner la fréquence" />
                </SelectTrigger>
                <SelectContent>
                  {FREQUENCY_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formData.frequency === 'autre' && (
                <Input
                  value={formData.customFrequency}
                  onChange={(e) => setFormData({ ...formData, customFrequency: e.target.value })}
                  placeholder="Préciser la fréquence..."
                  className="mt-2"
                />
              )}
            </div>

            {/* Dates */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Date de début</Label>
                <Input
                  type="date"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Date de fin (optionnel)</Label>
                <Input
                  type="date"
                  value={formData.endDate}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                />
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label>Notes / Instructions</Label>
              <Textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Instructions particulières, effets secondaires à surveiller..."
                rows={2}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={resetForm}>Annuler</Button>
              <Button type="submit" disabled={updatePatientMutation.isPending}>{updatePatientMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}</Button>
            </div>
        </form>
      )}
    </section>
  );
}
