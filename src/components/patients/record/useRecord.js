import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { WHOLE_RECORD } from '@/lib/steadyReads';
import { useOnlineStatus } from '../../OfflineIndicator';
import { useReceivedFiles, useWrittenDocuments } from '../../documents/usePatientDocuments';
import { useLabResults } from '../../lab/useLabResults';
import { useCares } from '../../nursing/useNursing';
import { useOfflineConsultations, useOfflinePrescriptions } from '../../offline/useOfflineData';
import { buildEntries } from './entries';

/** Au-delà, ce qui est déjà lu se montre, avec le nom de ce qui manque encore. */
const PATIENCE = 2_500;

/** Tout ce qui a été fait pour un patient, en une seule liste, et ce qui n'a pas pu être lu. */
export function useRecord(patientId) {
  const isOnline = useOnlineStatus();
  const consultations = useOfflineConsultations(patientId);
  const prescriptions = useOfflinePrescriptions(patientId);
  const electronic = useQuery({
    queryKey: ['ePrescriptions', patientId], enabled: !!patientId,
    queryFn: () => base44.entities.EPrescription.filter({ patient_id: patientId }, '-date_prescription', WHOLE_RECORD),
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
  const reading = sources.filter(([, query]) => query.isLoading).map(([name]) => name);
  const isReading = reading.length > 0;
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    setIsSlow(false);
    if (!isReading) return undefined;
    const timer = setTimeout(() => setIsSlow(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [isReading, patientId]);
  const isLoading = isReading && !(isSlow && entries.length > 0);
  return {
    entries, labs, isOnline, isLoading,
    late: isLoading ? [] : reading,
    unread: failed.map(([name]) => name),
    retry: () => failed.forEach(([, query]) => query.refetch()),
  };
}
