import React, { useState, useEffect } from 'react';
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
import {
  CreditCard,
  User,
  Building2,
  Plus,
  Trash2,
  Calculator,
  Loader2,
  Check,
  ChevronsUpDown
} from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import InvoiceCheck from '@/components/facturation/InvoiceCheck';
import { generateInvoiceNumber, getPatientName as formatPatientName } from '@/components/facturation/invoiceUtils';
import { usePatientStatus } from '@/components/facturation/usePatientStatus';
import { formatEuros, round2, toCents, todayStr } from './tiersPayantUtils';

// Taux par défaut du schéma MutuelleConvention, si la convention n'en précise pas.
const TAUX = {
  standard: { champ: 'taux_remboursement_base', defaut: 75 },
  bim: { champ: 'taux_remboursement_bim', defaut: 90 },
  omnio: { champ: 'taux_remboursement_omnio', defaut: 85 }
};

const getPatientName = (patient) => formatPatientName(patient, 'Patient sans nom');

export default function CreateTiersPayantModal({ isOpen, onClose, conventions, onSuccess }) {
  const queryClient = useQueryClient();

  const [patientComboOpen, setPatientComboOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedConvention, setSelectedConvention] = useState(null);
  const [statutAssurabilite, setStatutAssurabilite] = useState('standard');
  const [dateSoins, setDateSoins] = useState(todayStr);
  const [prestations, setPrestations] = useState([]);

  // Charger les patients
  const { data: patients = [] } = useQuery({
    queryKey: ['patients', 'facturation'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  // Charger le médecin connecté
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  // Formulaire vierge à chaque ouverture
  useEffect(() => {
    if (!isOpen) return;
    setSelectedPatient(null);
    setSelectedConvention(null);
    setStatutAssurabilite('standard');
    setDateSoins(todayStr());
    setPrestations([]);
  }, [isOpen]);

  // Proposer la convention de la mutuelle du patient. Sans mutuelle au dossier,
  // ne rien proposer : la première convention de la liste ne serait pas la bonne.
  const selectPatient = (patient) => {
    setSelectedPatient(patient);
    const mutuelle = patient.mutuelle?.trim().toLowerCase();
    setSelectedConvention(mutuelle
      ? conventions.find(c => {
          const nom = c.nom_mutuelle?.trim().toLowerCase();
          return nom && (nom.includes(mutuelle) || mutuelle.includes(nom));
        }) || null
      : null);
  };

  const { status, insured } = usePatientStatus(selectedPatient, { doctorInami: currentUser?.numero_inami, date: dateSoins });

  // Calcul des montants : chaque prestation est arrondie au centime, puis
  // additionnée. Le total est ainsi toujours la somme des lignes affichées.
  const { champ, defaut } = TAUX[statutAssurabilite];
  const taux = selectedConvention ? (selectedConvention[champ] ?? defaut) : 0;
  const prestationsCalculees = prestations.map(p => {
    const honoraire = toCents(p.honoraire);
    const remboursement = Math.round((honoraire * taux) / 100);
    return {
      code_nomenclature: p.code_nomenclature.trim(),
      libelle: p.libelle.trim(),
      honoraire: honoraire / 100,
      remboursement_inami: remboursement / 100,
      ticket_moderateur: (honoraire - remboursement) / 100,
      supplement: round2(p.supplement)
    };
  });
  const somme = (cle) => round2(prestationsCalculees.reduce((sum, p) => sum + p[cle], 0));
  const montants = {
    total: somme('honoraire'),
    remboursement: somme('remboursement_inami'),
    ticketModerateur: somme('ticket_moderateur'),
    supplement: somme('supplement')
  };

  // Ajouter une prestation
  const ajouterPrestation = () => {
    setPrestations([
      ...prestations,
      {
        id: Date.now(),
        code_nomenclature: '',
        libelle: '',
        honoraire: '',
        supplement: ''
      }
    ]);
  };

  const modifierPrestation = (id, field, value) => {
    setPrestations(prestations.map(p => 
      p.id === id ? { ...p, [field]: value } : p
    ));
  };

  const supprimerPrestation = (id) => {
    setPrestations(prestations.filter(p => p.id !== id));
  };

  // Mutation de création
  const createMutation = useMutation({
    mutationFn: async () => {
      const patientNiss = selectedPatient.identifier?.find(i => i.system?.includes('ssin'))?.value;

      const facture = await base44.entities.TiersPayantFacture.create({
        numero_facture: generateInvoiceNumber('TP'),
        patient_id: selectedPatient.id,
        patient_name: getPatientName(selectedPatient),
        patient_niss: patientNiss || '',
        mutuelle_code: selectedConvention.code_mutuelle,
        mutuelle_nom: selectedConvention.nom_mutuelle,
        numero_affiliation: selectedPatient.numero_mutuelle || '',
        statut_assurabilite: statutAssurabilite,
        date_soins: dateSoins,
        date_facturation: todayStr(),
        prestations: prestationsCalculees,
        montant_total_honoraires: montants.total,
        montant_remboursement_inami: montants.remboursement,
        montant_ticket_moderateur: montants.ticketModerateur,
        montant_supplement: montants.supplement,
        montant_a_recevoir_mutuelle: montants.remboursement,
        montant_patient: round2(montants.ticketModerateur + montants.supplement),
        statut: 'brouillon',
        medecin_email: currentUser?.email
      });

      return facture;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tiersPayantFactures'] });
      toast.success('Facture tiers payant créée');
      onSuccess?.();
    },
    onError: (error) => {
      toast.error("La facture n'a pas été créée", { description: plainError(error) });
    }
  });

  const handleCreate = () => {
    if (!selectedPatient) {
      toast.error('Sélectionnez un patient');
      return;
    }
    if (!selectedConvention) {
      toast.error('Sélectionnez une convention/mutuelle');
      return;
    }
    if (prestations.length === 0) {
      toast.error('Ajoutez au moins une prestation');
      return;
    }
    if (prestationsCalculees.some(p => !p.code_nomenclature || p.honoraire <= 0 || p.supplement < 0)) {
      toast.error('Chaque prestation doit avoir un code et un honoraire supérieur à 0');
      return;
    }
    if (!dateSoins) {
      toast.error('Indiquez la date des soins');
      return;
    }
    createMutation.mutate();
  };


  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-blue-600" />
            Nouvelle facture Tiers Payant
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
                    <CommandEmpty>Aucun patient trouvé</CommandEmpty>
                    <CommandGroup>
                      {patients.map((patient) => (
                        <CommandItem
                          key={patient.id}
                          value={`${getPatientName(patient)} ${patient.birthDate || ''} ${patient.id}`}
                          onSelect={() => {
                            selectPatient(patient);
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
                          {patient.birthDate && (
                            <span className="ml-2 text-xs text-muted-foreground">{patient.birthDate}</span>
                          )}
                          {patient.mutuelle && (
                            <Badge variant="outline" className="ml-auto text-xs">
                              {patient.mutuelle}
                            </Badge>
                          )}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          {/* Info patient sélectionné */}
          {selectedPatient && (
            <div className="p-3 bg-slate-50 rounded-lg text-sm">
              <p><strong>Mutuelle:</strong> {selectedPatient.mutuelle || 'Non renseignée'}</p>
              <p><strong>N° affiliation:</strong> {selectedPatient.numero_mutuelle || 'Non renseigné'}</p>
            </div>
          )}

          {/* Convention / Mutuelle */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Building2 className="w-4 h-4" />
                Convention
              </Label>
              <Select 
                value={selectedConvention?.id || ''} 
                onValueChange={(v) => setSelectedConvention(conventions.find(c => c.id === v))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner..." />
                </SelectTrigger>
                <SelectContent>
                  {conventions.length === 0 && (
                    <p className="p-3 text-sm text-muted-foreground">
                      Aucune convention active. Ajoutez-en une dans l'onglet Conventions.
                    </p>
                  )}
                  {conventions.map((conv) => (
                    <SelectItem key={conv.id} value={conv.id}>
                      {conv.code_mutuelle} - {conv.nom_mutuelle}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Statut assurabilité</Label>
              <Select value={statutAssurabilite} onValueChange={setStatutAssurabilite}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">Standard</SelectItem>
                  <SelectItem value="bim">BIM (Intervention majorée)</SelectItem>
                  <SelectItem value="omnio">OMNIO</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Date des soins */}
          <div className="space-y-2">
            <Label>Date des soins</Label>
            <Input
              type="date"
              value={dateSoins}
              onChange={(e) => setDateSoins(e.target.value)}
            />
          </div>

          {/* Prestations */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label className="flex items-center gap-2">
                <Calculator className="w-4 h-4" />
                Prestations
              </Label>
              <Button size="sm" variant="outline" onClick={ajouterPrestation}>
                <Plus className="w-4 h-4 mr-1" />
                Ajouter
              </Button>
            </div>

            {prestations.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                Aucune prestation. Cliquez sur "Ajouter" pour commencer.
              </p>
            ) : (
              <div className="space-y-2">
                {prestations.map((prestation) => (
                  <div key={prestation.id} className="flex gap-2 items-start p-2 bg-slate-50 rounded">
                    <div className="flex-1 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2">
                      <Input
                        placeholder="Code"
                        value={prestation.code_nomenclature}
                        onChange={(e) => modifierPrestation(prestation.id, 'code_nomenclature', e.target.value)}
                        className="text-sm"
                      />
                      <Input
                        placeholder="Libellé"
                        value={prestation.libelle}
                        onChange={(e) => modifierPrestation(prestation.id, 'libelle', e.target.value)}
                        className="col-span-2 text-sm"
                      />
                      <Input
                        type="number"
                        placeholder="Honoraire (€)"
                        aria-label="Honoraire (€)"
                        value={prestation.honoraire}
                        onChange={(e) => modifierPrestation(prestation.id, 'honoraire', e.target.value)}
                        className="text-sm"
                        min="0"
                        step="0.01"
                      />
                      <Input
                        type="number"
                        placeholder="Supplément (€)"
                        aria-label="Supplément (€), à charge du patient"
                        value={prestation.supplement}
                        onChange={(e) => modifierPrestation(prestation.id, 'supplement', e.target.value)}
                        className="text-sm"
                        min="0"
                        step="0.01"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-red-600"
                      aria-label="Retirer la prestation"
                      onClick={() => supprimerPrestation(prestation.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <InvoiceCheck
            type="EFACT" patient={selectedPatient} status={status} insured={insured} date={dateSoins || todayStr()} isConventioned={currentUser?.is_conventionne !== false}
            situation={{ preferential: statutAssurabilite !== 'standard', hasDmg: status.hasDmg, hasGpDmg: status.hasGpDmg }}
            lines={prestationsCalculees.filter((p) => p.code_nomenclature).map((p) => ({
              code: p.code_nomenclature, label: p.libelle, price: toCents(p.honoraire) + toCents(p.supplement), ...(selectedConvention && { reimbursed: toCents(p.remboursement_inami) }),
            }))}
          />

          {/* Récapitulatif */}
          {selectedConvention && prestations.length > 0 && (
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
              <h4 className="font-semibold text-blue-900 mb-3">Récapitulatif</h4>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>Total honoraires:</div>
                <div className="text-right font-medium">{formatEuros(montants.total)}</div>
                <div>Remboursement INAMI ({taux}%):</div>
                <div className="text-right font-medium text-green-700">{formatEuros(montants.remboursement)}</div>
                <div>Ticket modérateur:</div>
                <div className="text-right">{formatEuros(montants.ticketModerateur)}</div>
                <div className="border-t pt-2 font-semibold">À recevoir de la mutuelle:</div>
                <div className="border-t pt-2 text-right font-bold text-blue-700">{formatEuros(montants.remboursement)}</div>
                <div className="font-semibold">Part patient:</div>
                <div className="text-right font-bold">{formatEuros(montants.ticketModerateur + montants.supplement)}</div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={handleCreate} disabled={createMutation.isPending}>
            {createMutation.isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Création...
              </>
            ) : (
              'Créer la facture'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}