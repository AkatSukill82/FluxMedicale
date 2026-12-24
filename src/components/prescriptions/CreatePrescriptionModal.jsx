import React, { useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { ask } from '@/components/ask';
import {
  Pill,
  User,
  Plus,
  Trash2,
  Loader2,
  Check,
  ChevronsUpDown,
  Sparkles,
  Send,
  Bell
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { addDays, format } from 'date-fns';
import RealTimeInteractionAlert from './RealTimeInteractionAlert';
import { confirmPrescriptionSafety, invalidatePrescriptionQueries, usePrescriptionSafety } from './usePatientSafetyData';
import { formatDate, formatDuration, getMaxDurationDays, normalizeText, toDate } from './drugSafety';
import { newAttempt } from '../consultation/keepRecord';
import { getPatientFullName, getPatientNISS, savePrescription } from './prescriptionService';

const EMPTY_MED = { nom_produit: '', posologie: '', duree_traitement: '', quantite: 1, isCustom: false };
let nextMedId = 0;

const COMMON_MEDICATIONS = [
  { name: 'Paracétamol 1g', posologie: '1 à 3x/jour', duree: '5' },
  { name: 'Ibuprofène 400mg', posologie: '1 à 3x/jour aux repas', duree: '5' },
  { name: 'Amoxicilline 1g', posologie: '2x/jour', duree: '7' },
  { name: 'Oméprazole 20mg', posologie: '1x/jour avant repas', duree: '30' },
  { name: 'Metformine 500mg', posologie: '2x/jour aux repas', duree: '90' },
  { name: 'Amlodipine 5mg', posologie: '1x/jour', duree: '90' },
  { name: 'Atorvastatine 20mg', posologie: '1x/jour le soir', duree: '90' },
  { name: 'Lévothyroxine 50µg', posologie: '1x/jour à jeun', duree: '90' },
];

export default function CreatePrescriptionModal({ isOpen, onClose, onSuccess, preselectedPatient = null }) {
  const queryClient = useQueryClient();
  const [patientComboOpen, setPatientComboOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(preselectedPatient);
  const [datePrescription, setDatePrescription] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [medicaments, setMedicaments] = useState([]);
  const [newMed, setNewMed] = useState(EMPTY_MED);
  const [attempt] = useState(newAttempt);
  
  // Options d'envoi et rappels
  const [sendToPatient, setSendToPatient] = useState(false);
  const [messageContent, setMessageContent] = useState('');
  const [createRenewalReminder, setCreateRenewalReminder] = useState(true);
  const [renewalDays, setRenewalDays] = useState(7); // Rappel X jours avant fin

  // Charger les patients
  // Clé propre : ['patients'] est partagée avec des écrans qui en chargent moins
  const { data: patients = [], isError: isPatientsError } = useQuery({
    queryKey: ['patients', 'prescriptions'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  const { safety, allergies, currentMeds, isError, isLoading, dataUnavailable } =
    usePrescriptionSafety(selectedPatient, medicaments);
  const maxDuration = useMemo(() => getMaxDurationDays(medicaments), [medicaments]);

  // Charger le médecin
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const doctor = currentUser || await base44.auth.me();
      const isToday = datePrescription === format(new Date(), 'yyyy-MM-dd');
      const startDate = toDate(datePrescription);
      // Durée max pour la date de fin de validité (30 jours si aucune durée n'est indiquée)
      const validityEnd = addDays(startDate, maxDuration || 30);

      // Créer la prescription
      const prescription = await savePrescription({
        patient: selectedPatient,
        currentUser: doctor,
        medicaments,
        attempt,
        // Midi : le jour reste le même quel que soit le fuseau d'affichage
        date_prescription: (isToday ? new Date() : new Date(`${datePrescription}T12:00:00`)).toISOString(),
        recip_e_validity_start: datePrescription,
        recip_e_validity_end: format(validityEnd, 'yyyy-MM-dd')
      });

      const patientFullName = getPatientFullName(selectedPatient);

      // L'ordonnance existe : un échec du message ou du rappel ne doit plus faire échouer l'ensemble.
      const failures = [];

      const sendMessage = async () => {
        const medsText = medicaments.map(m => 
          `• ${m.nom_produit} : ${m.posologie}${m.duree_traitement ? `, durée : ${formatDuration(m.duree_traitement)}` : ''}`
        ).join('\n');
        
        const defaultMessage = `Bonjour,\n\nVoici le détail de votre nouvelle ordonnance :\n\n${medsText}\n\n${messageContent ? messageContent + '\n\n' : ''}En pharmacie, présentez l'ordonnance signée remise par votre médecin.\n\nCordialement,\nDr ${doctor.full_name || ''}`;
        
        await base44.entities.PatientMessage.create({
          patient_id: selectedPatient.id,
          patient_name: patientFullName,
          sender_type: 'medecin',
          sender_email: doctor.email,
          sender_name: doctor.full_name || doctor.email,
          subject: 'Nouvelle ordonnance',
          content: defaultMessage,
          category: 'resultat',
          priority: 'normale'
        });
      };

      const sendReminder = async () => {
        const reminderDate = addDays(validityEnd, -renewalDays);
        reminderDate.setHours(9, 0, 0, 0);

        await base44.entities.PatientReminder.create({
          patient_id: selectedPatient.id,
          patient_name: patientFullName,
          titre: `Renouvellement ordonnance`,
          message: `L'ordonnance expire le ${format(validityEnd, 'dd/MM/yyyy')}. Médicaments : ${medicaments.map(m => m.nom_produit).join(', ')}`,
          type: 'prescription',
          date_rappel: reminderDate.toISOString(),
          statut: 'planifie',
          medecin_email: doctor.email,
          related_entity_type: 'Prescription',
          related_entity_id: prescription.id,
          delai_avant_jours: renewalDays
        });
      };

      if (sendToPatient) {
        try { await sendMessage(); } catch (error) { console.error(error); failures.push("le message au patient n'a pas été envoyé"); }
      }
      // Pas de rappel dans le passé (ordonnance antidatée ou traitement trop court)
      if (createRenewalReminder && maxDuration && addDays(validityEnd, -renewalDays) > new Date()) {
        try { await sendReminder(); } catch (error) { console.error(error); failures.push("le rappel n'a pas été créé"); }
      }

      return { prescription, failures };
    },
    onSuccess: ({ failures }) => {
      invalidatePrescriptionQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: ['patientMessages'] });
      queryClient.invalidateQueries({ queryKey: ['patientReminders'] });
      if (failures.length > 0) {
        toast.warning(`Ordonnance enregistrée, mais ${failures.join(' et ')}`, { duration: 10000 });
      } else {
        toast.success('Ordonnance enregistrée', {
          description: `${sendToPatient ? 'Son détail a été envoyé au patient par messagerie. ' : ''}Imprimez-la et signez-la : seul le papier fait foi en pharmacie.`
        });
      }
      onClose();
      onSuccess?.();
    },
    onError: (error) => {
      toast.error("L'ordonnance n'a pas été enregistrée", {
        description: plainError(error)
      });
    }
  });

  const getPatientName = (patient) => getPatientFullName(patient);

  // Distingue les homonymes dans la liste
  const getPatientDetail = (patient) =>
    formatDate(patient.birthDate) || getPatientNISS(patient) || '';

  const addMedicament = () => {
    if (!newMed.nom_produit.trim()) {
      toast.error('Nom du médicament requis');
      return;
    }
    if (!newMed.posologie.trim()) {
      toast.error('Posologie requise');
      return;
    }
    if (medicaments.some(m => normalizeText(m.nom_produit) === normalizeText(newMed.nom_produit))) {
      toast.error('Ce médicament est déjà dans la prescription');
      return;
    }
    setMedicaments([...medicaments, {
      ...newMed,
      duree_traitement: formatDuration(newMed.duree_traitement),
      quantite: Math.max(1, Math.round(Number(newMed.quantite)) || 1),
      id: `med-${++nextMedId}`
    }]);
    setNewMed(EMPTY_MED);
  };

  const removeMedicament = (id) => {
    setMedicaments(medicaments.filter(m => m.id !== id));
  };

  const selectCommonMed = (med) => {
    setNewMed({
      nom_produit: med.name,
      posologie: med.posologie,
      duree_traitement: med.duree,
      quantite: 1,
      isCustom: false
    });
  };

  const handleCreate = async () => {
    if (!selectedPatient) {
      toast.error('Sélectionnez un patient');
      return;
    }
    if (medicaments.length === 0) {
      toast.error('Ajoutez au moins un médicament');
      return;
    }
    if (!toDate(datePrescription)) {
      toast.error('Indiquez la date de prescription');
      return;
    }
    if (newMed.nom_produit.trim() && !await ask({
      title: 'Continuer sans ce médicament ?',
      text: `« ${newMed.nom_produit} » est saisi mais n'a pas été ajouté à la prescription.`,
      confirm: 'Continuer sans lui',
    })) return;
    if (!await confirmPrescriptionSafety(safety, { dataUnavailable })) return;
    createMutation.mutate();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pill className="w-5 h-5 text-blue-600" />
            Nouvelle prescription
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Sélection patient */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <User className="w-4 h-4" />
              Patient
            </Label>
            <Popover open={patientComboOpen} onOpenChange={setPatientComboOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full justify-between"
                >
                  {selectedPatient ? getPatientName(selectedPatient) : "Sélectionner un patient..."}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-full p-0" align="start">
                <Command>
                  <CommandInput placeholder="Rechercher..." />
                  <CommandList>
                    <CommandEmpty>{isPatientsError ? "Les patients n'ont pas pu être chargés" : 'Aucun patient trouvé'}</CommandEmpty>
                    <CommandGroup>
                      {patients.map((patient) => (
                        <CommandItem
                          key={patient.id}
                          value={`${getPatientName(patient)} ${getPatientDetail(patient)} ${patient.id}`}
                          onSelect={() => {
                            setSelectedPatient(patient);
                            setPatientComboOpen(false);
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              selectedPatient?.id === patient.id ? "opacity-100" : "opacity-0"
                            )}
                          />
                          {getPatientName(patient)}
                          <span className="ml-2 text-xs text-muted-foreground">{getPatientDetail(patient)}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          {/* Date */}
          <div className="space-y-2">
            <Label>Date de prescription</Label>
            <Input
              type="date"
              value={datePrescription}
              onChange={(e) => setDatePrescription(e.target.value)}
            />
          </div>

          {/* Médicaments courants */}
          <div className="space-y-2">
            <Label>Médicaments courants</Label>
            <div className="flex flex-wrap gap-2">
              {COMMON_MEDICATIONS.map((med, idx) => (
                <button key={idx} type="button" onClick={() => selectCommonMed(med)}>
                  <Badge variant="outline" className="cursor-pointer hover:bg-blue-50">
                    {med.name}
                  </Badge>
                </button>
              ))}
            </div>
          </div>

          {/* Ajouter médicament */}
          <div className="space-y-3 p-4 border rounded-lg bg-slate-50">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="isCustom"
                checked={newMed.isCustom}
                onChange={(e) => setNewMed({ ...newMed, isCustom: e.target.checked })}
                className="rounded"
              />
              <Label htmlFor="isCustom" className="flex items-center gap-1 text-sm">
                <Sparkles className="w-3 h-3" />
                Médicament personnalisé
              </Label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="rx-nom" className="text-xs">Nom du médicament *</Label>
                <Input
                  id="rx-nom"
                  value={newMed.nom_produit}
                  onChange={(e) => setNewMed({ ...newMed, nom_produit: e.target.value })}
                  placeholder="Ex: Paracétamol 1g"
                />
              </div>
              <div>
                <Label htmlFor="rx-posologie" className="text-xs">Posologie *</Label>
                <Input
                  id="rx-posologie"
                  value={newMed.posologie}
                  onChange={(e) => setNewMed({ ...newMed, posologie: e.target.value })}
                  placeholder="Ex: 1 à 3x/jour"
                />
              </div>
              <div>
                <Label htmlFor="rx-duree" className="text-xs">Durée (en jours, ou « 2 semaines », « 3 mois »)</Label>
                <Input
                  id="rx-duree"
                  value={newMed.duree_traitement}
                  onChange={(e) => setNewMed({ ...newMed, duree_traitement: e.target.value })}
                  placeholder="Ex: 7"
                />
              </div>
              <div>
                <Label htmlFor="rx-quantite" className="text-xs">Quantité (conditionnements)</Label>
                <Input
                  id="rx-quantite"
                  type="number"
                  value={newMed.quantite}
                  onChange={(e) => setNewMed({ ...newMed, quantite: e.target.value })}
                  min={1}
                />
              </div>
            </div>
            <Button size="sm" onClick={addMedicament} className="w-full">
              <Plus className="w-4 h-4 mr-2" />
              Ajouter ce médicament
            </Button>
          </div>

          {/* Alertes interactions en temps réel */}
          {medicaments.length > 0 && (
            <RealTimeInteractionAlert
              prescribedDrugs={medicaments}
              patientCurrentMeds={currentMeds}
              patientAllergies={allergies}
              isLoading={isLoading}
              isError={isError}
            />
          )}

          {/* Liste des médicaments ajoutés */}
          {medicaments.length > 0 && (
            <div className="space-y-2">
              <Label>Médicaments prescrits ({medicaments.length})</Label>
              <div className="space-y-2">
                {medicaments.map((med) => (
                  <div key={med.id} className="flex items-center justify-between gap-3 p-3 bg-white border rounded-lg">
                    <div>
                      <p className="font-medium flex items-center gap-2">
                        {med.nom_produit}
                        {med.isCustom && (
                          <Badge variant="outline" className="text-purple-600">
                            <Sparkles className="w-3 h-3 mr-1" />
                            Personnalisé
                          </Badge>
                        )}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {[med.posologie, med.duree_traitement, `Qté : ${med.quantite}`].filter(Boolean).join(' • ')}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-red-600"
                      aria-label={`Retirer ${med.nom_produit}`}
                      onClick={() => removeMedicament(med.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Options d'envoi et rappels */}
          {medicaments.length > 0 && (
            <div className="space-y-4 p-4 border rounded-lg bg-blue-50/50">
              <h4 className="font-medium text-sm flex items-center gap-2">
                <Send className="w-4 h-4" />
                Options de transmission
              </h4>
              
              {/* Envoi au patient */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="sendToPatient"
                    checked={sendToPatient}
                    onCheckedChange={(checked) => setSendToPatient(checked === true)}
                  />
                  <label htmlFor="sendToPatient" className="text-sm cursor-pointer">
                    Envoyer le détail du traitement au patient via la messagerie
                  </label>
                </div>
                
                {sendToPatient && (
                  <Textarea
                    placeholder="Message personnalisé (optionnel)..."
                    value={messageContent}
                    onChange={(e) => setMessageContent(e.target.value)}
                    className="text-sm"
                    rows={2}
                  />
                )}
              </div>

              {/* Rappel de renouvellement */}
              <div className="space-y-3 pt-3 border-t">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="createReminder"
                    checked={createRenewalReminder}
                    onCheckedChange={(checked) => setCreateRenewalReminder(checked === true)}
                  />
                  <label htmlFor="createReminder" className="text-sm cursor-pointer flex items-center gap-1">
                    <Bell className="w-3 h-3" />
                    Créer un rappel de renouvellement
                  </label>
                </div>
                
                {createRenewalReminder && (
                  <div className="flex items-center gap-2 ml-6">
                    <span className="text-sm text-muted-foreground">Rappeler</span>
                    <Select
                      value={String(renewalDays)}
                      onValueChange={(v) => setRenewalDays(Number(v))}
                    >
                      <SelectTrigger className="w-24 h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="3">3 jours</SelectItem>
                        <SelectItem value="5">5 jours</SelectItem>
                        <SelectItem value="7">7 jours</SelectItem>
                        <SelectItem value="14">14 jours</SelectItem>
                      </SelectContent>
                    </Select>
                    <span className="text-sm text-muted-foreground">avant expiration</span>
                  </div>
                )}
                {createRenewalReminder && (!maxDuration || maxDuration <= renewalDays) && (
                  <p className="ml-6 text-xs text-amber-700">
                    {maxDuration
                      ? `Traitement de ${maxDuration} jours : trop court pour ce rappel, il ne sera pas créé.`
                      : "Aucune durée indiquée : le rappel ne sera pas créé."}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={handleCreate} disabled={createMutation.isPending}>
            {createMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Pill className="w-4 h-4 mr-2" />
            )}
            Créer la prescription
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}