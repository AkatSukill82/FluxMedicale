import { useRef } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useOnlineStatus } from '../OfflineIndicator';
import {
  getCachedPatients,
  getCachedPatient,
  getCachedConsultations,
  getCachedPrescriptions,
  getCachedRendezVous,
  getCachedMedicalHistory
} from './OfflineService';

/**
 * `networkMode: 'always'` est indispensable : par défaut react-query met les
 * requêtes en pause sans connexion, donc la lecture du cache local ne
 * s'exécutait jamais et tous les écrans restaient vides hors-ligne.
 */
const OFFLINE_CAPABLE = { networkMode: 'always' };

/** Un dossier suivi depuis trente ans doit se lire en entier. */
const RECORD_LIMIT = 1000;

/** Le cache local n'est pas trié : même ordre (décroissant) que la version en ligne. */
const sortDesc = (items, field) =>
  [...items].sort((a, b) => String(b[field] ?? '').localeCompare(String(a[field] ?? '')));

/** Un dossier jamais téléchargé n'est pas un dossier vide : l'écran doit dire qu'il n'a rien lu. */
async function requireCachedPatient(patientId) {
  if (!(await getCachedPatient(patientId))) throw new Error("Ce dossier n'est pas sur cet appareil");
}

/**
 * Hook to fetch patients — uses API when online, IndexedDB cache when offline.
 */
export function useOfflinePatients(sortField = '-created_date', limit = 500, { enabled = true } = {}) {
  const isOnline = useOnlineStatus();

  return useQuery({
    ...OFFLINE_CAPABLE,
    // La limite fait partie de la clé : le tableau de bord (50) et la liste des
    // patients (100) se partageaient sinon le même résultat tronqué.
    queryKey: ['allPatients', isOnline ? 'online' : 'offline', sortField, limit],
    queryFn: async () => {
      if (isOnline) {
        return await base44.entities.Patient.list(sortField, limit);
      }
      return sortDesc(await getCachedPatients(), sortField.replace(/^-/, ''));
    },
    enabled,
    // « Afficher plus » garde la liste à l'écran pendant le chargement
    placeholderData: keepPreviousData,
    meta: { isOffline: !isOnline }
  });
}

/**
 * Un patient, lu en ligne ou dans la copie du poste.
 *
 * Une coupure du réseau change la source et relance la lecture. Le patient déjà lu reste
 * alors affiché : repasser par « chargement » fermait la consultation en cours de saisie.
 */
export function useOfflinePatient(patientId) {
  const isOnline = useOnlineStatus();
  const last = useRef(null);

  const query = useQuery({
    ...OFFLINE_CAPABLE,
    queryKey: ['patient', patientId, isOnline ? 'online' : 'offline'],
    queryFn: async () => {
      if (isOnline) {
        const patients = await base44.entities.Patient.filter({ id: patientId });
        return patients[0] || null;
      }
      return (await getCachedPatient(patientId)) || null;
    },
    enabled: !!patientId,
    meta: { isOffline: !isOnline }
  });

  if (query.data) last.current = query.data;
  const known = last.current?.id === patientId ? last.current : undefined;
  const isGone = isOnline && query.isSuccess && !query.data;
  return {
    ...query,
    data: isGone ? null : query.data || known,
    isLoading: query.isLoading && !known
  };
}

/**
 * Hook for patient consultations — API or cache.
 */
export function useOfflineConsultations(patientId) {
  const isOnline = useOnlineStatus();

  return useQuery({
    ...OFFLINE_CAPABLE,
    queryKey: ['consultations', patientId, isOnline ? 'online' : 'offline'],
    queryFn: async () => {
      if (isOnline) {
        return await base44.entities.Consultation.filter({ patient_id: patientId }, '-date_consultation', RECORD_LIMIT);
      }
      await requireCachedPatient(patientId);
      return sortDesc(await getCachedConsultations(patientId), 'date_consultation');
    },
    enabled: !!patientId,
    meta: { isOffline: !isOnline }
  });
}

/**
 * Hook for patient prescriptions — API or cache.
 */
export function useOfflinePrescriptions(patientId) {
  const isOnline = useOnlineStatus();

  return useQuery({
    ...OFFLINE_CAPABLE,
    queryKey: ['prescriptions', patientId, isOnline ? 'online' : 'offline'],
    queryFn: async () => {
      if (isOnline) {
        return await base44.entities.Prescription.filter({ patient_id: patientId }, '-date_prescription', RECORD_LIMIT);
      }
      await requireCachedPatient(patientId);
      return sortDesc(await getCachedPrescriptions(patientId), 'date_prescription');
    },
    enabled: !!patientId,
    meta: { isOffline: !isOnline }
  });
}

/**
 * Hook for rendez-vous — API or cache.
 */
export function useOfflineRendezVous(date) {
  const isOnline = useOnlineStatus();

  return useQuery({
    ...OFFLINE_CAPABLE,
    queryKey: ['rdv', date, isOnline ? 'online' : 'offline'],
    queryFn: async () => {
      if (isOnline) {
        if (date) {
          return await base44.entities.RendezVous.filter({ date }, '-heure_debut', 100);
        }
        return await base44.entities.RendezVous.list('-date', 100);
      }
      return sortDesc(await getCachedRendezVous(date), date ? 'heure_debut' : 'date');
    },
    meta: { isOffline: !isOnline }
  });
}

/**
 * Hook for medical history — API or cache.
 */
export function useOfflineMedicalHistory(patientId) {
  const isOnline = useOnlineStatus();

  return useQuery({
    ...OFFLINE_CAPABLE,
    queryKey: ['medicalHistory', patientId, isOnline ? 'online' : 'offline'],
    queryFn: async () => {
      if (isOnline) {
        return await base44.entities.MedicalHistory.filter({ patient_id: patientId }, '-created_date', 200);
      }
      return sortDesc(await getCachedMedicalHistory(patientId), 'created_date');
    },
    enabled: !!patientId,
    meta: { isOffline: !isOnline }
  });
}