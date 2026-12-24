import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Trash2,
  Save,
  FileSignature,
  Loader2,
  Pill,
  Search,
  AlertTriangle,
  Info,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { plainError } from "@/lib/plainError";
import * as RecipEService from "./RecipEService";
import RealTimeInteractionAlert from "../prescriptions/RealTimeInteractionAlert";
import { getPatientFullName, getPatientNISS, NOT_SENT_MESSAGE } from "../prescriptions/prescriptionService";
import { confirmPrescriptionSafety, invalidatePrescriptionQueries, usePrescriptionSafety } from "../prescriptions/usePatientSafetyData";
import { toast } from "sonner";
import { format, addDays } from "date-fns";

const isSimulation = RecipEService.isSimulationMode();

const FORMES = [
  "Comprimé",
  "Gélule",
  "Sirop",
  "Solution",
  "Pommade",
  "Crème",
  "Gel",
  "Injection",
  "Suppositoire",
  "Patch",
  "Gouttes",
  "Spray",
  "Inhalateur",
];

const PRESCRIPTION_TYPES = [
  { value: "standard", label: "Standard" },
  { value: "chronique", label: "Chronique" },
  { value: "urgence", label: "Urgence" },
  { value: "hospitaliere", label: "Hospitalière" },
];

const EMPTY_RENEWAL = { autorise: false, nombre_max: 0, intervalle_jours: 30 };

/** Valeur d'un champ numérique : vide pendant la saisie, jamais remplacée d'office. */
const toNumberInput = (value) => (value === "" ? "" : Math.max(0, parseInt(value, 10) || 0));

/** Garde les champs du schéma EPrescription ; les valeurs vides ne sont pas envoyées. */
const toPayload = (data, user) => {
  const optional = Object.fromEntries([
    "patient_name", "patient_niss", "type_prescription", "date_validite_debut", "date_validite_fin",
  ].filter((key) => data[key]).map((key) => [key, data[key]]));
  return {
    ...optional,
    patient_id: data.patient_id,
    notes_pharmacien: data.notes_pharmacien || "",
    medicaments: data.medicaments.map((med) => ({
      nom: med.nom.trim(),
      cnk: med.cnk || "",
      dci: med.dci || "",
      dosage: med.dosage || "",
      forme: med.forme || "",
      posologie: (med.posologie || "").trim(),
      quantite: Number(med.quantite) || 1,
      // Durée absente d'un brouillon : laissée vide plutôt qu'inventée
      ...(Number(med.duree_jours) > 0 ? { duree_jours: Number(med.duree_jours) } : {}),
      instructions: med.instructions || "",
      substitution_autorisee: med.substitution_autorisee !== false,
    })),
    renouvellement: {
      autorise: !!data.renouvellement.autorise,
      nombre_max: Number(data.renouvellement.nombre_max) || 0,
      intervalle_jours: Number(data.renouvellement.intervalle_jours) || 30,
    },
    medecin_email: user.email,
    ...(user.full_name ? { medecin_nom: user.full_name } : {}),
    ...(user.numero_inami ? { medecin_inami: String(user.numero_inami) } : {}),
    date_prescription: new Date().toISOString(),
  };
};

/** Monté à chaque ouverture : un nouveau rendu du parent n'efface pas la saisie. */
export default function EPrescriptionForm(props) {
  if (!props.isOpen) return null;
  return <EPrescriptionFormDialog key={props.prescription?.id || "new"} {...props} />;
}

function EPrescriptionFormDialog({ isOpen, onClose, prescription, user }) {
  const queryClient = useQueryClient();
  const [patientSearch, setPatientSearch] = useState("");
  const [drugSearch, setDrugSearch] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  // '' : résultats SAM ; 'fallback' : liste interne ; 'error' : recherche en échec
  const [searchIssue, setSearchIssue] = useState("");
  const [recipEError, setRecipEError] = useState(null);

  const [formData, setFormData] = useState(() => ({
    patient_id: prescription?.patient_id || "",
    patient_name: prescription?.patient_name || "",
    patient_niss: prescription?.patient_niss || "",
    type_prescription: prescription?.type_prescription || "standard",
    date_validite_debut: prescription?.date_validite_debut || format(new Date(), "yyyy-MM-dd"),
    date_validite_fin: prescription?.date_validite_fin || format(addDays(new Date(), 90), "yyyy-MM-dd"),
    medicaments: prescription?.medicaments || [],
    notes_pharmacien: prescription?.notes_pharmacien || "",
    renouvellement: { ...EMPTY_RENEWAL, ...prescription?.renouvellement },
  }));

  const { data: patients = [], isError: patientsError } = useQuery({
    queryKey: ["patients", "prescriptions"],
    queryFn: () => base44.entities.Patient.list("-created_date", 1000),
  });

  // Allergies, interactions et doublons, comme pour les autres prescriptions
  const selectedPatient = patients.find((p) => p.id === formData.patient_id)
    || (formData.patient_id ? { id: formData.patient_id } : null);
  const { safety, allergies, currentMeds, isError, isLoading, dataUnavailable } =
    usePrescriptionSafety(selectedPatient, formData.medicaments);

  // Recherche différée dans le référentiel SAM ; une réponse périmée est ignorée
  useEffect(() => {
    const query = drugSearch.trim();
    if (query.length < 2) {
      setSearchResults([]);
      setSearchIssue("");
      setIsSearching(false);
      return;
    }
    let isCurrent = true;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      let medications = [];
      let issue = "";
      try {
        const result = await RecipEService.searchMedications(query, { limit: 15 });
        medications = result.medications;
        if (result.isFallback) issue = "fallback";
        else if (medications.length === 0) issue = "empty";
      } catch (error) {
        console.error("Erreur recherche médicaments:", error);
        issue = "error";
      }
      if (!isCurrent) return;
      setSearchResults(medications);
      setSearchIssue(issue);
      setIsSearching(false);
    }, 400);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [drugSearch]);

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const payload = { ...toPayload(data, user), dossier_medecin: selectedPatient?.created_by, statut: "brouillon" };

      if (prescription?.id) {
        return base44.entities.EPrescription.update(prescription.id, payload);
      } else {
        return base44.entities.EPrescription.create(payload);
      }
    },
    onSuccess: () => {
      invalidatePrescriptionQueries(queryClient);
      toast.success("Brouillon enregistré");
      onClose();
    },
    onError: (error) => {
      toast.error("Erreur lors de la sauvegarde");
      console.error(error);
    },
  });

  const signAndSendMutation = useMutation({
    mutationFn: async (data) => {
      setRecipEError(null);
      
      const content = { ...toPayload(data, user), dossier_medecin: selectedPatient?.created_by };

      // Appel au service Recip-e
      const recipEResult = await RecipEService.createPrescription(content, user.numero_inami);

      if (!recipEResult.success) {
        throw new Error(RecipEService.getErrorMessage(recipEResult.error?.code) || recipEResult.error?.message);
      }

      const { rid, barcode } = recipEResult.data;

      // Sans connecteur, ni signature électronique ni envoi : l'ordonnance est figée,
      // prête à être imprimée.
      const payload = isSimulation ? { ...content, statut: "signe" } : {
        ...content,
        statut: "envoye",
        rid,
        barcode,
        signature_date: new Date().toISOString(),
        envoi_date: new Date().toISOString(),
      };

      if (prescription?.id) {
        return base44.entities.EPrescription.update(prescription.id, payload);
      } else {
        return base44.entities.EPrescription.create(payload);
      }
    },
    onSuccess: () => {
      invalidatePrescriptionQueries(queryClient);
      if (isSimulation) toast.success("Ordonnance finalisée", { description: NOT_SENT_MESSAGE });
      else toast.success("Prescription signée et envoyée via Recip-e");
      onClose();
    },
    onError: (error) => {
      setRecipEError(plainError(error));
      toast.error("L'ordonnance n'a pas été enregistrée", { description: plainError(error) });
    },
  });

  const handlePatientSelect = (patientId) => {
    const patient = patients.find((p) => p.id === patientId);
    if (patient) {
      setFormData((prev) => ({
        ...prev,
        patient_id: patientId,
        patient_name: getPatientFullName(patient),
        patient_niss: getPatientNISS(patient),
      }));
    }
  };

  const addMedicament = (drug = null) => {
    const newMed = drug
      ? {
          nom: drug.name || drug.nom,
          cnk: drug.cnk || "",
          dci: drug.dci || "",
          dosage: drug.dosage || "",
          forme: drug.forme || "",
          posologie: "",
          quantite: 1,
          duree_jours: "",
          instructions: "",
          substitution_autorisee: true,
        }
      : {
          nom: "",
          cnk: "",
          dci: "",
          dosage: "",
          forme: "",
          posologie: "",
          quantite: 1,
          duree_jours: "",
          instructions: "",
          substitution_autorisee: true,
        };

    setFormData((prev) => ({
      ...prev,
      medicaments: [...prev.medicaments, newMed],
    }));
    setDrugSearch("");
    setSearchResults([]);
  };

  const updateMedicament = (index, field, value) => {
    setFormData((prev) => ({
      ...prev,
      medicaments: prev.medicaments.map((med, i) => (i === index ? { ...med, [field]: value } : med)),
    }));
  };

  const removeMedicament = (index) => {
    setFormData((prev) => ({
      ...prev,
      medicaments: prev.medicaments.filter((_, i) => i !== index),
    }));
  };

  /** Contrôles communs. Renvoie le message d'erreur, ou null. */
  const getCommonError = () => {
    if (!user?.email) return "Votre profil n'est pas encore chargé, réessayez dans un instant";
    if (!formData.patient_id) return "Veuillez sélectionner un patient";
    if (formData.medicaments.length === 0) return "Veuillez ajouter au moins un médicament";
    if (formData.medicaments.some((m) => !m.nom?.trim())) return "Indiquez le nom de chaque médicament";
    return null;
  };

  const handleSave = () => {
    const error = getCommonError();
    if (error) {
      toast.error(error);
      return;
    }
    saveMutation.mutate(formData);
  };

  const getFinalError = () => {
    const incomplete = formData.medicaments.find((m) => !m.posologie?.trim() || !(Number(m.duree_jours) > 0) || !(Number(m.quantite) > 0));
    if (incomplete) return `Complétez la posologie, la durée et la quantité de ${incomplete.nom}`;
    if (!formData.date_validite_debut || !formData.date_validite_fin) return "Indiquez les dates de validité";
    if (formData.date_validite_fin < formData.date_validite_debut) return "La fin de validité précède le début";
    return null;
  };

  const handleSignAndSend = async () => {
    const error = getCommonError() || getFinalError();
    if (error) {
      toast.error(error);
      return;
    }
    if (isLoading) {
      toast.info("Contrôle des allergies et du traitement en cours, un instant…");
      return;
    }
    if (!await confirmPrescriptionSafety(safety, { dataUnavailable })) return;
    signAndSendMutation.mutate(formData);
  };

  const matchingPatients = patients
    .filter((p) => getPatientFullName(p).toLowerCase().includes(patientSearch.trim().toLowerCase()))
    .slice(0, 20);
  // Le patient choisi reste dans la liste, sinon son nom disparaît du champ
  const patientOptions = selectedPatient && !matchingPatients.some((p) => p.id === selectedPatient.id)
    ? [selectedPatient, ...matchingPatients]
    : matchingPatients;

  const isPending = saveMutation.isPending || signAndSendMutation.isPending;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isPending) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>
            {prescription?.id ? "Modifier la prescription" : "Nouvelle e-Prescription"}
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="flex-1 min-h-0 overflow-y-auto pr-4">
          <div className="space-y-6 py-4">
            {/* Mode simulation warning */}
            {isSimulation && (
              <Alert className="bg-amber-50 border-amber-200">
                <Info className="w-4 h-4 text-amber-600" />
                <AlertDescription className="text-amber-800">
                  {NOT_SENT_MESSAGE}
                </AlertDescription>
              </Alert>
            )}

            {/* Erreur Recip-e */}
            {recipEError && (
              <Alert className="bg-red-50 border-red-200">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <AlertDescription className="text-red-800">
                  <strong>Ordonnance non enregistrée :</strong> {recipEError}
                </AlertDescription>
              </Alert>
            )}

            {/* Patient & Type */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="eprescription-patient">Patient *</Label>
                <Select
                  value={formData.patient_id}
                  onValueChange={handlePatientSelect}
                  disabled={!!prescription?.id}
                >
                  <SelectTrigger id="eprescription-patient">
                    <SelectValue placeholder="Sélectionner un patient" />
                  </SelectTrigger>
                  <SelectContent>
                    <div className="p-2">
                      <Input
                        placeholder="Rechercher..."
                        aria-label="Rechercher un patient"
                        // Sinon la liste intercepte la frappe pour naviguer
                        onKeyDown={(e) => { if (e.key !== "Escape") e.stopPropagation(); }}
                        value={patientSearch}
                        onChange={(e) => setPatientSearch(e.target.value)}
                        className="mb-2"
                      />
                    </div>
                    {patientsError && (
                      <p className="px-2 pb-2 text-sm text-red-700">Les patients n'ont pas pu être chargés.</p>
                    )}
                    {patientOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name ? getPatientFullName(p) : formData.patient_name || "Patient"}
                        {/* Distingue les homonymes */}
                        {p.birthDate ? ` (${p.birthDate.slice(0, 10).split("-").reverse().join("/")})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {formData.patient_niss && (
                  <p className="text-xs text-gray-500 mt-1">
                    NISS: {formData.patient_niss}
                  </p>
                )}
              </div>
              <div>
                <Label>Type de prescription</Label>
                <Select
                  value={formData.type_prescription}
                  onValueChange={(v) =>
                    setFormData((prev) => ({ ...prev, type_prescription: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRESCRIPTION_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Dates de validité */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Début de validité</Label>
                <Input
                  type="date"
                  value={formData.date_validite_debut}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      date_validite_debut: e.target.value,
                    }))
                  }
                />
              </div>
              <div>
                <Label>Fin de validité</Label>
                <Input
                  type="date"
                  value={formData.date_validite_fin}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      date_validite_fin: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            {/* Médicaments */}
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <Label className="text-base font-semibold flex items-center gap-2">
                    <Pill className="w-5 h-5" />
                    Médicaments
                  </Label>
                </div>

                {/* Recherche de médicaments via Recip-e/SAM */}
                <div className="relative mb-4">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <Input
                    placeholder="Rechercher un médicament (nom, DCI, CNK)..."
                    aria-label="Rechercher un médicament"
                    value={drugSearch}
                    onChange={(e) => setDrugSearch(e.target.value)}
                    className="pl-10"
                  />
                  {isSearching && (
                    <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                    </div>
                  )}
                  {searchResults.length > 0 && (
                    <Card className="absolute z-10 w-full rounded-2xl border bg-popover shadow-lg mt-1 max-h-64 overflow-y-auto">
                      <CardContent className="p-2">
                        {searchResults.map((drug, idx) => (
                          <button
                            type="button"
                            key={`${drug.cnk}-${idx}`}
                            onClick={() => addMedicament(drug)}
                            className="block w-full text-left p-2 hover:bg-blue-50 rounded cursor-pointer border-b last:border-0"
                          >
                            <div className="flex justify-between items-start">
                              <div>
                                <p className="font-medium text-gray-900">{drug.name}</p>
                                <p className="text-xs text-gray-500">
                                  {[drug.dci, drug.dosage, drug.forme].filter(Boolean).join(" • ")}
                                </p>
                              </div>
                              <span className="text-xs text-gray-400 font-mono">
                                {drug.cnk}
                              </span>
                            </div>
                          </button>
                        ))}
                      </CardContent>
                    </Card>
                  )}
                </div>

                {searchIssue && !isSearching && (
                  <p role="status" className="mb-3 text-xs text-orange-800">
                    {searchIssue === "error" && "La recherche a échoué. Réessayez ou ajoutez le médicament manuellement."}
                    {searchIssue === "empty" && "Aucun médicament trouvé."}
                    {searchIssue === "fallback" && "Référentiel SAM indisponible ou sans résultat : liste interne réduite, codes CNK à vérifier."}
                  </p>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => addMedicament()}
                  className="mb-4"
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Ajouter manuellement
                </Button>

                {formData.medicaments.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-4">
                    Aucun médicament. Recherchez ou ajoutez manuellement.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {formData.medicaments.map((med, index) => (
                      <Card key={index} className="bg-gray-50">
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-3 mb-3">
                            <h4 className="font-medium">Médicament {index + 1}</h4>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Retirer ${med.nom || `le médicament ${index + 1}`}`}
                              onClick={() => removeMedicament(index)}
                            >
                              <Trash2 className="w-4 h-4 text-red-500" />
                            </Button>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <Label className="text-xs">Nom *</Label>
                              <Input
                                aria-label={`Nom du médicament ${index + 1}`}
                                value={med.nom}
                                onChange={(e) =>
                                  updateMedicament(index, "nom", e.target.value)
                                }
                                placeholder="Nom du médicament"
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Dosage</Label>
                              <Input
                                aria-label={`Dosage du médicament ${index + 1}`}
                                value={med.dosage}
                                onChange={(e) =>
                                  updateMedicament(index, "dosage", e.target.value)
                                }
                                placeholder="Ex: 500mg"
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Forme</Label>
                              <Select
                                value={med.forme}
                                onValueChange={(v) =>
                                  updateMedicament(index, "forme", v)
                                }
                              >
                                <SelectTrigger aria-label={`Forme du médicament ${index + 1}`}>
                                  <SelectValue placeholder="Choisir" />
                                </SelectTrigger>
                                <SelectContent>
                                  {(med.forme && !FORMES.includes(med.forme) ? [med.forme, ...FORMES] : FORMES).map((f) => (
                                    <SelectItem key={f} value={f}>
                                      {f}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label className="text-xs">Quantité *</Label>
                              <Input
                                aria-label={`Quantité du médicament ${index + 1}`}
                                type="number"
                                value={med.quantite}
                                onChange={(e) =>
                                  updateMedicament(
                                    index,
                                    "quantite",
                                    toNumberInput(e.target.value)
                                  )
                                }
                                min={1}
                              />
                            </div>
                            <div className="col-span-2">
                              <Label className="text-xs">Posologie *</Label>
                              <Input
                                aria-label={`Posologie du médicament ${index + 1}`}
                                value={med.posologie}
                                onChange={(e) =>
                                  updateMedicament(index, "posologie", e.target.value)
                                }
                                placeholder="Ex: 1 comprimé 3x/jour"
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Durée (jours) *</Label>
                              <Input
                                aria-label={`Durée en jours du médicament ${index + 1}`}
                                type="number"
                                value={med.duree_jours ?? ""}
                                onChange={(e) =>
                                  updateMedicament(
                                    index,
                                    "duree_jours",
                                    toNumberInput(e.target.value)
                                  )
                                }
                                min={1}
                              />
                            </div>
                            <div className="flex items-center gap-2 pt-5">
                              <Switch
                                aria-label={`Substitution autorisée pour le médicament ${index + 1}`}
                                checked={med.substitution_autorisee !== false}
                                onCheckedChange={(v) =>
                                  updateMedicament(index, "substitution_autorisee", v)
                                }
                              />
                              <Label className="text-xs">Substitution autorisée</Label>
                            </div>
                            <div className="col-span-2">
                              <Label className="text-xs">Instructions</Label>
                              <Input
                                aria-label={`Instructions du médicament ${index + 1}`}
                                value={med.instructions}
                                onChange={(e) =>
                                  updateMedicament(index, "instructions", e.target.value)
                                }
                                placeholder="Instructions spécifiques..."
                              />
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {formData.patient_id && formData.medicaments.length > 0 && (
              <RealTimeInteractionAlert
                prescribedDrugs={formData.medicaments}
                patientCurrentMeds={currentMeds}
                patientAllergies={allergies}
                isLoading={isLoading}
                isError={isError}
              />
            )}

            {/* Renouvellement */}
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <Label className="font-semibold">Renouvellement</Label>
                  <Switch
                    aria-label="Autoriser le renouvellement"
                    checked={formData.renouvellement.autorise}
                    onCheckedChange={(v) =>
                      setFormData((prev) => ({
                        ...prev,
                        renouvellement: { ...prev.renouvellement, autorise: v },
                      }))
                    }
                  />
                </div>
                {formData.renouvellement.autorise && (
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-xs">Nombre max de renouvellements</Label>
                      <Input
                        type="number"
                        value={formData.renouvellement.nombre_max}
                        onChange={(e) =>
                          setFormData((prev) => ({
                            ...prev,
                            renouvellement: {
                              ...prev.renouvellement,
                              nombre_max: toNumberInput(e.target.value),
                            },
                          }))
                        }
                        min={0}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Intervalle (jours)</Label>
                      <Input
                        type="number"
                        value={formData.renouvellement.intervalle_jours}
                        onChange={(e) =>
                          setFormData((prev) => ({
                            ...prev,
                            renouvellement: {
                              ...prev.renouvellement,
                              intervalle_jours: toNumberInput(e.target.value),
                            },
                          }))
                        }
                        min={1}
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Notes pharmacien */}
            <div>
              <Label>Instructions pour le pharmacien</Label>
              <Textarea
                value={formData.notes_pharmacien}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    notes_pharmacien: e.target.value,
                  }))
                }
                placeholder="Instructions spéciales pour le pharmacien..."
                rows={2}
              />
            </div>
          </div>
        </ScrollArea>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t">
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Annuler
          </Button>
          <Button
            variant="outline"
            onClick={handleSave}
            disabled={isPending}
          >
            {saveMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Save className="w-4 h-4 mr-2" />
            )}
            Enregistrer brouillon
          </Button>
          <Button
            onClick={handleSignAndSend}
            disabled={isPending}
            className="bg-green-600 hover:bg-green-700"
          >
            {signAndSendMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <>
                <FileSignature className="w-4 h-4 mr-2" />
                {isSimulation ? "Finaliser l'ordonnance" : "Signer et envoyer"}
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}