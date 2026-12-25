import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { recordPatientAccess } from "@/lib/auditLog";
import {
  Edit,
  Send,
  FileSignature,
  User,
  Calendar,
  Pill,
  QrCode,
  Printer,
  XCircle,
  Loader2,
  CheckCircle,
  Clock,
  RefreshCw,
  AlertTriangle,
  Info,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ask } from "@/components/ask";
import { plainError } from "@/lib/plainError";
import * as RecipEService from "./RecipEService";
import { toast } from "sonner";
import { formatDate } from "../prescriptions/drugSafety";
import { useCanPrescribe } from "../prescriptions/useCanPrescribe";
import { buildPrescriptionPdf } from "../prescriptions/prescriptionPdf";
import { NOT_SENT_MESSAGE } from "../prescriptions/prescriptionService";
import { invalidatePrescriptionQueries } from "../prescriptions/usePatientSafetyData";

const STATUS_CONFIG = RecipEService.EPRESCRIPTION_STATUS;

/** Ordonnance au format attendu par le PDF commun aux écrans de prescription. */
const toPrintable = (prescription) => ({
  prescription: {
    date_prescription: prescription.date_prescription,
    recip_e_rid: prescription.rid,
    medicaments: (prescription.medicaments || []).map((med) => ({
      nom_produit: [med.nom, med.dosage, med.forme].filter(Boolean).join(" "),
      cnk: med.cnk,
      posologie: med.posologie,
      duree_traitement: med.duree_jours ? `${med.duree_jours} jours` : "",
      quantite: med.quantite,
      instructions: [med.instructions, med.substitution_autorisee === false && "Non substituable"].filter(Boolean).join(" - "),
    })),
  },
  patient: {
    name: [{ use: "official", family: prescription.patient_name }],
    identifier: [{ system: "ssin", value: prescription.patient_niss }],
  },
  notes: [
    (prescription.date_validite_debut || prescription.date_validite_fin)
      && `Validité : du ${formatDate(prescription.date_validite_debut, "dd/MM/yyyy", "-")} au ${formatDate(prescription.date_validite_fin, "dd/MM/yyyy", "-")}`,
    prescription.renouvellement?.autorise
      && `Renouvellement : ${prescription.renouvellement.nombre_max || 0} fois, tous les ${prescription.renouvellement.intervalle_jours || "-"} jours`,
    prescription.notes_pharmacien && `Instructions pour le pharmacien : ${prescription.notes_pharmacien}`,
  ].filter(Boolean),
});

export default function EPrescriptionViewer({
  isOpen,
  onClose,
  prescription,
  onEdit,
  onRefresh,
}) {
  const queryClient = useQueryClient();
  const canPrescribe = useCanPrescribe();
  const [isPrinting, setIsPrinting] = useState(false);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [statusError, setStatusError] = useState(null);
  const [recipEStatus, setRecipEStatus] = useState(null);

  const isSimulation = RecipEService.isSimulationMode();

  // Mise en page du cabinet (logo, coordonnées), comme les autres ordonnances
  const { data: template } = useQuery({
    queryKey: ["prescriptionTemplate", prescription?.medecin_email],
    queryFn: async () => (await base44.entities.PrescriptionTemplate.filter({
      medecin_email: prescription.medecin_email,
    }))[0] || null,
    enabled: !!prescription?.medecin_email,
  });

  const refreshLists = () => {
    invalidatePrescriptionQueries(queryClient);
    onRefresh?.();
  };

  // Rafraîchir le statut depuis Recip-e
  const handleRefreshStatus = async () => {
    if (!prescription.rid) {
      toast.error("Pas de RID pour cette prescription");
      return;
    }

    setIsRefreshingStatus(true);
    setStatusError(null);

    try {
      const result = await RecipEService.getPrescriptionStatus(prescription.rid);
      
      if (result.success) {
        setRecipEStatus(result.data);
        
        // Mettre à jour le statut local si différent
        const statusMap = {
          "CREATED": "envoye",
          "DELIVERED": "delivre",
          "PARTIALLY_DELIVERED": "delivre",
          "EXPIRED": "expire",
          "REVOKED": "annule"
        };
        
        const newStatus = statusMap[result.data.status];
        if (newStatus && newStatus !== prescription.statut) {
          await base44.entities.EPrescription.update(prescription.id, {
            statut: newStatus
          });
          refreshLists();
          toast.success(`Statut mis à jour : ${STATUS_CONFIG[newStatus]?.label}`);
        } else {
          toast.info("Statut à jour");
        }
      } else {
        setStatusError(RecipEService.getErrorMessage(result.error?.code));
        toast.error(RecipEService.getErrorMessage(result.error?.code));
      }
    } catch (error) {
      setStatusError("Erreur de communication avec Recip-e");
      toast.error("Erreur de communication avec Recip-e");
    } finally {
      setIsRefreshingStatus(false);
    }
  };

  const signMutation = useMutation({
    mutationFn: async () => {
      if ((prescription.medicaments || []).length === 0
        || prescription.medicaments.some((m) => !m.nom?.trim() || !m.posologie?.trim())) {
        throw new Error("Complétez d'abord le nom et la posologie de chaque médicament");
      }
      // Sans connecteur, aucune signature électronique : on fige seulement l'ordonnance
      if (isSimulation) {
        return base44.entities.EPrescription.update(prescription.id, { statut: "signe" });
      }
      const result = await RecipEService.createPrescription(prescription, prescription.medecin_inami);
      
      if (!result.success) {
        throw new Error(RecipEService.getErrorMessage(result.error?.code));
      }

      return base44.entities.EPrescription.update(prescription.id, {
        statut: "signe",
        rid: result.data.rid,
        barcode: result.data.barcode,
        signature_date: new Date().toISOString(),
      });
    },
    onSuccess: () => {
      refreshLists();
      if (isSimulation) toast.success("Ordonnance finalisée", { description: NOT_SENT_MESSAGE });
      else toast.success("Prescription signée");
    },
    onError: (error) => {
      toast.error(isSimulation ? "L'ordonnance n'a pas été finalisée" : "L'ordonnance n'a pas été signée", { description: plainError(error) });
    },
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      return base44.entities.EPrescription.update(prescription.id, {
        statut: "envoye",
        envoi_date: new Date().toISOString(),
      });
    },
    onSuccess: () => {
      refreshLists();
      toast.success("Prescription envoyée via Recip-e");
    },
    onError: (error) => {
      console.error(error);
      toast.error("L'envoi n'a pas pu être enregistré");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      // Annuler dans Recip-e si un RID existe
      if (prescription.rid && !isSimulation) {
        const result = await RecipEService.cancelPrescription(prescription.rid, "Annulation par le médecin");
        if (!result.success) {
          throw new Error(RecipEService.getErrorMessage(result.error?.code));
        }
      }
      
      return base44.entities.EPrescription.update(prescription.id, {
        statut: "annule",
      });
    },
    onSuccess: () => {
      refreshLists();
      toast.success(prescription.rid && !isSimulation
        ? "Prescription annulée dans Recip-e"
        : "Prescription annulée localement : récupérez l'exemplaire papier déjà remis");
    },
    onError: (error) => {
      toast.error("L'ordonnance n'a pas été annulée", { description: plainError(error) });
    },
  });

  const handlePrint = async () => {
    // Fenêtre ouverte pendant le clic, sinon le navigateur la bloque
    const printWindow = window.open("", "_blank");
    setIsPrinting(true);
    try {
      const doc = await buildPrescriptionPdf({
        ...toPrintable(prescription),
        template,
        doctor: {
          name: prescription.medecin_nom ? `Dr ${prescription.medecin_nom}` : prescription.medecin_email,
          inami: prescription.medecin_inami,
        },
      });
      const url = URL.createObjectURL(doc.output("blob"));
      if (printWindow) {
        printWindow.location.href = url;
      } else {
        doc.save(`ordonnance_${formatDate(prescription.date_prescription, "yyyy-MM-dd", "sans-date")}.pdf`);
        toast.info("Fenêtre bloquée par le navigateur : l'ordonnance a été téléchargée");
      }
      recordPatientAccess({ patientId: prescription.patient_id, action: "PRINT", resourceType: "Ordonnance électronique", resourceId: prescription.id });
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
    } catch (error) {
      console.error("Erreur impression ordonnance:", error);
      printWindow?.close();
      toast.error("L'ordonnance n'a pas pu être préparée pour l'impression");
    } finally {
      setIsPrinting(false);
    }
  };

  const handleCancel = async () => {
    if (await ask({
      title: "Annuler définitivement cette ordonnance ?",
      confirm: "Annuler l'ordonnance",
      cancel: "La garder",
      danger: true,
    })) cancelMutation.mutate();
  };

  if (!prescription) return null;

  const canEdit = canPrescribe && prescription.statut === "brouillon";
  const canSign = canPrescribe && prescription.statut === "brouillon";
  // Rien à envoyer tant que Recip-e n'est pas connecté
  const canSend = canPrescribe && prescription.statut === "signe" && !isSimulation;
  // Un brouillon ou une ordonnance annulée n'est pas un document à remettre
  const canPrint = !["brouillon", "annule"].includes(prescription.statut);
  const canCancel = canPrescribe && ["brouillon", "signe", "envoye"].includes(prescription.statut);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="text-xl flex items-center gap-2">
                <Pill className="w-5 h-5 text-blue-600" />
                e-Prescription
              </DialogTitle>
              <div className="flex items-center gap-2 mt-2">
                <Badge className={STATUS_CONFIG[prescription.statut]?.color}>
                  {STATUS_CONFIG[prescription.statut]?.label}
                </Badge>
                {prescription.rid && !isSimulation && (
                  <Badge variant="outline" className="font-mono">
                    <QrCode className="w-3 h-3 mr-1" />
                    {prescription.rid}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 pr-4">
          <div className="py-4 space-y-6">
            {/* Mode simulation */}
            {isSimulation && (
              <Alert className="bg-amber-50 border-amber-200">
                <Info className="w-4 h-4 text-amber-600" />
                <AlertDescription className="text-amber-800 text-sm">
                  {NOT_SENT_MESSAGE}
                </AlertDescription>
              </Alert>
            )}

            {/* Erreur statut */}
            {statusError && (
              <Alert className="bg-red-50 border-red-200">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <AlertDescription className="text-red-800 text-sm">
                  {statusError}
                </AlertDescription>
              </Alert>
            )}

            {/* Statut Recip-e */}
            {recipEStatus && (
              <Alert className="bg-blue-50 border-blue-200">
                <Info className="w-4 h-4 text-blue-600" />
                <AlertDescription className="text-blue-800 text-sm">
                  <strong>Statut Recip-e:</strong> {recipEStatus.status}
                  {recipEStatus.deliveryInfo && (
                    <span className="block mt-1">
                      Délivré par: {recipEStatus.deliveryInfo.pharmacyName}
                    </span>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {/* Meta info */}
            <Card className="bg-gray-50">
              <CardContent className="p-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-gray-500" />
                    <span className="text-gray-500">Patient:</span>
                    <span className="font-medium">{prescription.patient_name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-500">NISS:</span>
                    <span className="font-medium font-mono">
                      {prescription.patient_niss || "-"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-gray-500" />
                    <span className="text-gray-500">Date:</span>
                    <span className="font-medium">
                      {formatDate(prescription.date_prescription, "dd MMMM yyyy", "-")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-500">Médecin:</span>
                    <span className="font-medium">{prescription.medecin_nom}</span>
                  </div>
                </div>

                {/* Dates de signature et d'envoi, réelles uniquement */}
                {!isSimulation && (prescription.signature_date || prescription.envoi_date) && (
                <div className="mt-4 pt-4 border-t flex items-center gap-6 text-xs">
                  {prescription.signature_date && (
                    <div className="flex items-center gap-1 text-blue-600">
                      <FileSignature className="w-3 h-3" />
                      Signé le{" "}
                      {formatDate(prescription.signature_date, "dd/MM/yyyy HH:mm")}
                    </div>
                  )}
                  {prescription.envoi_date && (
                    <div className="flex items-center gap-1 text-green-600">
                      <Send className="w-3 h-3" />
                      Envoyé le{" "}
                      {formatDate(prescription.envoi_date, "dd/MM/yyyy HH:mm")}
                    </div>
                  )}
                </div>
                )}
              </CardContent>
            </Card>

            <Separator />

            {/* Médicaments */}
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Pill className="w-4 h-4" />
                Médicaments prescrits
              </h4>
              <div className="space-y-3">
                {prescription.medicaments?.map((med, idx) => (
                  <Card key={idx}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h5 className="font-semibold">
                            {med.nom} {med.dosage}
                          </h5>
                          <p className="text-sm text-gray-500">
                            {[
                              med.forme,
                              `Quantité : ${med.quantite || 1}`,
                              med.duree_jours && `Durée : ${med.duree_jours} jours`,
                            ].filter(Boolean).join(" • ")}
                          </p>
                          {med.posologie && (
                            <p className="text-sm mt-1">
                              <span className="text-gray-500">Posologie:</span>{" "}
                              {med.posologie}
                            </p>
                          )}
                          {med.instructions && (
                            <p className="text-sm text-gray-600 mt-1">
                              {med.instructions}
                            </p>
                          )}
                        </div>
                        <Badge variant="outline">
                          {med.substitution_autorisee === false
                            ? "Non substituable"
                            : "Substitution autorisée"}
                        </Badge>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            {/* Validité & Renouvellement */}
            <div className="grid grid-cols-2 gap-4">
              <Card>
                <CardContent className="p-4">
                  <h5 className="text-sm font-semibold mb-2 flex items-center gap-2">
                    <Clock className="w-4 h-4" />
                    Validité
                  </h5>
                  <p className="text-sm">
                    Du{" "}
                    <span className="font-medium">
                      {formatDate(prescription.date_validite_debut, "dd/MM/yyyy", "-")}
                    </span>{" "}
                    au{" "}
                    <span className="font-medium">
                      {formatDate(prescription.date_validite_fin, "dd/MM/yyyy", "-")}
                    </span>
                  </p>
                </CardContent>
              </Card>
              {prescription.renouvellement?.autorise && (
                <Card>
                  <CardContent className="p-4">
                    <h5 className="text-sm font-semibold mb-2 flex items-center gap-2">
                      <CheckCircle className="w-4 h-4" />
                      Renouvellement
                    </h5>
                    <p className="text-sm">
                      Max {prescription.renouvellement.nombre_max} fois, tous les{" "}
                      {prescription.renouvellement.intervalle_jours} jours
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Notes */}
            {prescription.notes_pharmacien && (
              <div>
                <h4 className="text-sm font-semibold text-gray-700 mb-2">
                  Instructions pharmacien
                </h4>
                <p className="text-gray-600 bg-yellow-50 p-3 rounded-lg">
                  {prescription.notes_pharmacien}
                </p>
              </div>
            )}
          </div>
        </ScrollArea>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t">
          <div>
            {canCancel && (
              <Button
                variant="ghost"
                onClick={handleCancel}
                disabled={cancelMutation.isPending}
                className="text-red-600 hover:text-red-700 hover:bg-red-50"
              >
                {cancelMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <XCircle className="w-4 h-4 mr-2" />
                )}
                Annuler l'ordonnance
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={onClose}>
              Fermer
            </Button>
            {prescription.rid && !isSimulation && (
              <Button
                variant="outline"
                onClick={handleRefreshStatus}
                disabled={isRefreshingStatus}
              >
                {isRefreshingStatus ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4 mr-2" />
                )}
                Vérifier statut
              </Button>
            )}
            <Button
              variant="outline"
              onClick={handlePrint}
              disabled={isPrinting || !canPrint}
              title={canPrint ? undefined : prescription.statut === "annule" ? "Ordonnance annulée" : "Finalisez l'ordonnance avant de l'imprimer"}
            >
              {isPrinting ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Printer className="w-4 h-4 mr-2" />
              )}
              Imprimer
            </Button>
            {canEdit && (
              <Button variant="outline" onClick={onEdit}>
                <Edit className="w-4 h-4 mr-2" />
                Modifier
              </Button>
            )}
            {canSign && (
              <Button
                onClick={() => signMutation.mutate()}
                disabled={signMutation.isPending}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {signMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <FileSignature className="w-4 h-4 mr-2" />
                )}
                {isSimulation ? "Finaliser" : "Signer"}
              </Button>
            )}
            {canSend && (
              <Button
                onClick={() => sendMutation.mutate()}
                disabled={sendMutation.isPending}
                className="bg-green-600 hover:bg-green-700"
              >
                {sendMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Send className="w-4 h-4 mr-2" />
                )}
                Envoyer Recip-e
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}