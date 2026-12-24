import { useMemo } from 'react';
import { priceLine } from '../facturation/tarifs';
import { usePatientStatus } from '../facturation/usePatientStatus';
import { isCodeValid, useNomenclature } from '../nomenclature/useNomenclature';

/** Prestation ajoutée à la consultation, avec son tarif de départ. */
export const billingLine = (code) => {
  const honorarium = code.honorarium || 0;
  return {
    ...code,
    honorarium,
    original_honorarium: honorarium,
    custom_honorarium: honorarium,
    is_custom_price: false,
  };
};

/** Situation enregistrée au dossier, tant que le médecin n'a rien changé. */
export const knownSituation = ({ preferential, hasDmg, hasGpDmg }) => ({ preferential, hasDmg, hasGpDmg });

/**
 * Prestations que le médecin a choisi de proposer à chaque consultation. Seuls les codes
 * sont gardés dans son compte : le tarif vient toujours de la nomenclature du jour, et la part
 * remboursée du statut du patient (BIM, DMG).
 *
 * @returns {{codes: object[], payment?: string} | null}  null tant que rien n'est choisi ou lu
 */
export function useUsualBilling(user, patient) {
  const wanted = user?.prestations_habituelles;
  const { data: nomenclature } = useNomenclature({ enabled: !!wanted?.length });
  const { status, isReady } = usePatientStatus(patient, { doctorInami: user?.numero_inami });
  return useMemo(() => {
    if (!wanted?.length || !nomenclature || !isReady) return null;
    const codes = wanted
      .map((code) => nomenclature.find((c) => c.code === code && isCodeValid(c)))
      .filter(Boolean)
      .map((code) => priceLine(billingLine(code), knownSituation(status), { birthDate: patient?.birthDate }));
    return codes.length ? { codes, payment: user.mode_paiement_habituel } : null;
  }, [wanted, nomenclature, status, isReady, patient?.birthDate, user?.mode_paiement_habituel]);
}
