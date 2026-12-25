import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { Bell, CheckCircle, Ellipsis, Eye, RefreshCw, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { formatDate, getDaysUntilTreatmentEnd } from './drugSafety';
import { invalidatePrescriptionQueries } from './usePatientSafetyData';
import { getPatientFullName } from './prescriptionService';
import { useCanPrescribe } from './useCanPrescribe';
import PrescriptionDetailModal from './PrescriptionDetailModal';
import { recordPatientAccess } from '@/lib/auditLog';
import CreateReminderModal from './CreateReminderModal';

const STATUS = {
  COMPLETED: { label: 'Terminée', color: 'bg-secondary text-muted-foreground' },
  DISCONTINUED: { label: 'Arrêtée', color: 'bg-red-100 text-red-800' },
  ON_HOLD: { label: 'En pause', color: 'bg-amber-100 text-amber-900' },
  PENDING: { label: 'En attente', color: 'bg-blue-100 text-blue-800' },
};

/** Seul ce qui sort de l'ordinaire est signalé. */
const describe = (prescription, status) => {
  if (STATUS[status]) return STATUS[status];
  const daysLeft = getDaysUntilTreatmentEnd(prescription);
  if (daysLeft === null || daysLeft > 7) return null;
  if (daysLeft < 0) return { label: 'Durée dépassée', color: 'bg-secondary text-muted-foreground' };
  return { label: daysLeft === 0 ? "Se termine aujourd'hui" : `Se termine dans ${daysLeft} j`, color: 'bg-orange-100 text-orange-900' };
};

/**
 * Une ligne par ordonnance ; toucher la ligne montre le détail et l'impression.
 *
 * @param {(email: string) => string | undefined} [doctorName]  ajoute qui a prescrit
 */
export default function PrescriptionsList({ prescriptions, patientsMap, onRefresh, doctorName }) {
  const queryClient = useQueryClient();
  const canPrescribe = useCanPrescribe();
  const [selectedPrescription, setSelectedPrescription] = useState(null);
  /** Lire une ordonnance laisse une trace, comme lire un document. */
  const openPrescription = (prescription) => {
    setSelectedPrescription(prescription);
    recordPatientAccess({ patientId: prescription.patient_id, action: 'VIEW', resourceType: 'Prescription', resourceId: prescription.id });
  };
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [reminderPrescription, setReminderPrescription] = useState(null);

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }) => base44.entities.Prescription.update(id, { tracking_status: status }),
    onSuccess: () => {
      invalidatePrescriptionQueries(queryClient);
      toast.success('Statut mis à jour');
      onRefresh?.();
    },
    onError: (error) => {
      toast.error("Le statut n'a pas été modifié", { description: plainError(error) });
    }
  });

  const handleDiscontinue = async (prescription) => {
    if (!await ask({
      title: `Arrêter l'ordonnance de ${getPatientName(prescription.patient_id)} ?`,
      text: 'Elle ne sera plus comptée dans le traitement en cours.',
      confirm: "Arrêter l'ordonnance",
    })) return;
    updateStatusMutation.mutate({ id: prescription.id, status: 'DISCONTINUED' });
  };

  const handleCreateReminder = (prescription) => {
    setReminderPrescription(prescription);
    setShowReminderModal(true);
  };

  const getPatientName = (patientId) => {
    const patient = patientsMap[patientId];
    return patient ? getPatientFullName(patient) : 'Patient inconnu';
  };

  return (
    <>
      <ul className="divide-y rounded-2xl border bg-card">
        {prescriptions.map((prescription) => {
          const status = prescription.tracking_status || 'ACTIVE';
          const patientName = getPatientName(prescription.patient_id);
          const state = describe(prescription, status);
          return (
            <li key={prescription.id} className="flex items-center gap-3 py-2 pl-4 pr-2">
              <button
                type="button" onClick={() => openPrescription(prescription)}
                className="min-w-0 flex-1 rounded text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="block break-words font-medium">{patientName}</span>
                <span className="block break-words text-sm text-muted-foreground">
                  {formatDate(prescription.date_prescription, 'dd/MM/yyyy', 'Date inconnue')}, {(prescription.medicaments || []).map((med) => med.nom_produit).filter(Boolean).join(', ') || 'médicament non précisé'}
                  {doctorName && `, Dr ${doctorName(prescription.medecin_email) || prescription.medecin_email}`}
                </span>
              </button>
              {state && <Badge className={state.color}>{state.label}</Badge>}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={`Actions sur l'ordonnance de ${patientName}`}>
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => openPrescription(prescription)}>
                    <Eye />
                    Voir ou imprimer
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleCreateReminder(prescription)}>
                    <Bell />
                    Créer un rappel
                  </DropdownMenuItem>
                  {canPrescribe && <DropdownMenuSeparator />}
                  {canPrescribe && (status === 'ON_HOLD' || status === 'PENDING') && (
                    <DropdownMenuItem
                      onClick={() => updateStatusMutation.mutate({ id: prescription.id, status: 'ACTIVE' })}
                    >
                      <RefreshCw />
                      {status === 'ON_HOLD' ? 'Reprendre' : 'Activer'}
                    </DropdownMenuItem>
                  )}
                  {canPrescribe && ['ACTIVE', 'ON_HOLD', 'PENDING'].includes(status) && (
                    <>
                      <DropdownMenuItem 
                        onClick={() => updateStatusMutation.mutate({ id: prescription.id, status: 'COMPLETED' })}
                      >
                        <CheckCircle />
                        Marquer terminée
                      </DropdownMenuItem>
                      <DropdownMenuItem 
                        onClick={() => handleDiscontinue(prescription)}
                        className="text-red-600"
                      >
                        <XCircle />
                        Arrêter
                      </DropdownMenuItem>
                    </>
                  )}
                  {canPrescribe && (status === 'COMPLETED' || status === 'DISCONTINUED') && (
                    <DropdownMenuItem 
                      onClick={() => updateStatusMutation.mutate({ id: prescription.id, status: 'ACTIVE' })}
                    >
                      <RefreshCw />
                      Réactiver
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>

      {/* Modal détail */}
      {selectedPrescription && (
        <PrescriptionDetailModal
          prescription={selectedPrescription}
          patient={patientsMap[selectedPrescription.patient_id]}
          isOpen={!!selectedPrescription}
          onClose={() => setSelectedPrescription(null)}
        />
      )}

      {/* Modal rappel */}
      {showReminderModal && reminderPrescription && (
        <CreateReminderModal
          prescription={reminderPrescription}
          patient={patientsMap[reminderPrescription.patient_id]}
          isOpen={showReminderModal}
          onClose={() => {
            setShowReminderModal(false);
            setReminderPrescription(null);
          }}
        />
      )}
    </>
  );
}