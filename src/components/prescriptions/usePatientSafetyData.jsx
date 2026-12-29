import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { WHOLE_RECORD } from '@/lib/steadyReads';
import { ask } from '@/components/ask';
import {
  checkPrescriptionSafety,
  getDrugName,
  isPrescriptionCurrent,
  normalizeText,
  ongoingMedicines,
  mergeAllergies,
  safetyWarnings,
  toDrugList
} from './drugSafety';
import { renewableMedicines, withoutRenewed } from './renewals';
import { getInteractionBaseStatus, loadInteractionBase, subscribeInteractionBase } from './interactionBase';

/**
 * Charge le thésaurus des interactions et suit son état ('loading', 'ready', 'error').
 * Tout calcul d'interactions mémorisé doit dépendre de cet état : le même appel
 * donne plus d'alertes une fois la base arrivée.
 */
export function useInteractionBase() {
  useEffect(() => { loadInteractionBase(); }, []);
  return useSyncExternalStore(subscribeInteractionBase, getInteractionBaseStatus);
}

/** Traitement déclaré et ordonnances en cours, sans doublon de nom. */
function collectCurrentMeds(freeText, prescriptions, excludePrescriptionId) {
  const fromPrescriptions = (prescriptions || [])
    .filter(p => p.id !== excludePrescriptionId && isPrescriptionCurrent(p))
    .flatMap(p => p.medicaments || []);
  const seen = new Set();
  return toDrugList([...toDrugList(freeText), ...fromPrescriptions]).filter(m => {
    const key = normalizeText(getDrugName(m));
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Allergies et traitement en cours d'un patient, toutes sources confondues :
 * fiche patient (texte libre), module allergies, antécédents et ordonnances.
 *
 * `isError` / `isLoading` doivent être affichés : un chargement en échec ne
 * signifie pas « aucune allergie ».
 *
 * @param {object} patient - Patient, ou { id } si la fiche n'est pas chargée (elle est alors lue)
 */
export function usePatientSafetyData(patient) {
  const patientId = patient?.id;
  const needsRecord = !!patientId && !patient.name;
  const query = useQuery({
    queryKey: ['patient-safety', patientId, needsRecord],
    queryFn: async () => {
      const [records, allergies, histories, prescriptions, ePrescriptions] = await Promise.all([
        needsRecord ? base44.entities.Patient.filter({ id: patientId }) : [],
        base44.entities.Allergy.filter({ patient_id: patientId }),
        base44.entities.MedicalHistory.filter({ patient_id: patientId }, '-created_date', WHOLE_RECORD),
        base44.entities.Prescription.filter({ patient_id: patientId }, '-date_prescription', WHOLE_RECORD),
        base44.entities.EPrescription.filter({ patient_id: patientId }, '-date_prescription', WHOLE_RECORD)
      ]);
      return {
        record: records?.[0],
        allergies: allergies || [],
        histories: (histories || []).filter(({ type }) => type === 'allergie'),
        // Les e-prescriptions finalisées font aussi partie du traitement en cours
        prescriptions: [
          ...(prescriptions || []),
          ...(ePrescriptions || []).filter(p => ['signe', 'envoye', 'delivre'].includes(p.statut))
        ]
      };
    },
    enabled: !!patientId
  });
  const { data, isError, isLoading } = query;
  const baseStatus = useInteractionBase();
  const freeTextAllergies = patient?.allergies ?? data?.record?.allergies;
  const freeTextMeds = patient?.medicaments_actuels ?? data?.record?.medicaments_actuels;

  const allergies = useMemo(() => mergeAllergies({
    freeText: freeTextAllergies,
    allergies: data?.allergies,
    histories: data?.histories
    // `baseStatus` : ces listes changent d'identité quand la base arrive, ce qui relance
    // les analyses mémorisées des écrans qui les reçoivent.
  }), [freeTextAllergies, data, baseStatus]);

  const currentMeds = useMemo(
    () => collectCurrentMeds(freeTextMeds, data?.prescriptions),
    [freeTextMeds, data, baseStatus]
  );

  /** À afficher : le traitement réellement en cours, sans les cures terminées. */
  const ongoingMeds = useMemo(
    () => collectCurrentMeds(freeTextMeds, data?.prescriptions?.map((p) => ({ ...p, medicaments: ongoingMedicines(p) }))),
    [freeTextMeds, data]
  );

  /** Traitement de fond, prêt à renouveler avec sa dernière posologie. */
  const renewableMeds = useMemo(() => renewableMedicines(data?.prescriptions), [data]);

  // Contrôle ponctuel, par exemple au clic sur « Renouveler » : l'ordonnance
  // renouvelée ne doit pas être comptée comme un traitement concomitant.
  const checkSafety = useCallback((prescribed, excludePrescriptionId) => checkPrescriptionSafety({
    prescribed,
    current: collectCurrentMeds(freeTextMeds, data?.prescriptions, excludePrescriptionId),
    allergies
  }), [freeTextMeds, data, allergies]);

  return { allergies, currentMeds, ongoingMeds, renewableMeds, checkSafety, isError, isLoading, baseStatus, dataUnavailable: !!patientId && !data };
}

/** Analyse de sécurité des médicaments prescrits pour ce patient. */
export function usePrescriptionSafety(patient, prescribed) {
  const data = usePatientSafetyData(patient);
  const safety = useMemo(
    () => checkPrescriptionSafety({ prescribed, current: withoutRenewed(data.currentMeds, prescribed), allergies: data.allergies }),
    [prescribed, data.currentMeds, data.allergies, data.baseStatus]
  );
  return { ...data, safety };
}

/**
 * Demande confirmation si l'analyse relève un risque majeur ou si elle n'a pas pu être
 * faite. Donne true si l'enregistrement peut continuer. Toujours avec `await` : sans lui,
 * la promesse compte comme un oui.
 */
export async function confirmPrescriptionSafety(safety, options) {
  const items = safetyWarnings(safety, options);
  if (items.length === 0) return true;
  return ask({
    title: 'Prescrire quand même ?',
    text: 'À relire avant de prescrire :',
    items,
    confirm: 'Prescrire quand même',
    danger: safety.blocking.length > 0,
  });
}

/** Rafraîchit toutes les listes qui affichent des ordonnances. */
export function invalidatePrescriptionQueries(queryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey }) => {
      const key = String(queryKey?.[0] ?? '');
      return /prescription|patient-medications|patient-safety|current-meds/i.test(key)
        && !/reminder|template/i.test(key);
    }
  });
}
