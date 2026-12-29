import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { WHOLE_RECORD } from '@/lib/steadyReads';

/** Documents écrits dans l'app pour ce patient : lettres, certificats, demandes. */
export const useWrittenDocuments = (patientId) => useQuery({
  queryKey: ['documents', patientId],
  queryFn: () => base44.entities.Document.filter({ patient_id: patientId }, '-created_date', WHOLE_RECORD),
  enabled: !!patientId,
});

/** Fichiers reçus, scannés ou ajoutés au dossier. */
export const useReceivedFiles = (patientId) => useQuery({
  queryKey: ['patientDocuments', patientId, 'all'],
  queryFn: () => base44.entities.PatientDocument.filter({ patient_id: patientId }, '-document_date', WHOLE_RECORD),
  select: (all) => all.filter((file) => !file.deleted_at),
  enabled: !!patientId,
});
