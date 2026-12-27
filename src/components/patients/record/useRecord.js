import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useOnlineStatus } from '../../OfflineIndicator';
import { useReceivedFiles, useWrittenDocuments } from '../../documents/usePatientDocuments';
import { useLabResults } from '../../lab/useLabResults';
import { useCares } from '../../nursing/useNursing';
import { useOfflineConsultations, useOfflinePrescriptions } from '../../offline/useOfflineData';
import { buildEntries } from './entries';

/** Tout ce qui a été fait pour un patient, en une seule liste, et ce qui n'a pas pu être lu. */
export function useRecord(patientId) {
  const isOnline = useOnlineStatus();
  const consultations = useOfflineConsultations(patientId);
  const prescriptions = useOfflinePrescriptions(patientId);
  const electronic = useQuery({
    queryKey: ['ePrescriptions', patientId], enabled: !!patientId,
    queryFn: () => base44.entities.EPrescription.filter({ patient_id: patientId }, '-date_prescription', 200),
  });
  const labs = useLabResults(patientId);
  const documents = useWrittenDocuments(patientId);
  const files = useReceivedFiles(patientId);
  const cares = useCares(patientId);

  const entries = useMemo(
    () => buildEntries({ consultations: consultations.data, reports: labs.reports, prescriptions: prescriptions.data, electronic: electronic.data, documents: documents.data, files: files.data, cares: cares.data }),
    [consultations.data, labs.reports, prescriptions.data, electronic.data, documents.data, files.data, cares.data],
  );
  const sources = [['consultations', consultations], ['labo', labs], ['ordonnances', prescriptions], ...(isOnline ? [['ordonnances électroniques', electronic], ['soins infirmiers', cares]] : []), ['documents', documents], ['fichiers ajoutés', files]];
  // Une lecture en pause sans connexion n'est pas une liste vide.
  const failed = sources.filter(([, query]) => query.isError || (query.isPending && !query.isLoading));
  return {
    entries, labs, isOnline,
    isLoading: sources.some(([, query]) => query.isLoading),
    unread: failed.map(([name]) => name),
    retry: () => failed.forEach(([, query]) => query.refetch()),
  };
}
