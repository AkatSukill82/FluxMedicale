import { useState, useCallback } from 'react';
import { recordAudit } from '@/lib/auditLog';

const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

// Hook pour gérer MediPrima (CPAS)
export const useMediPrima = (currentUser) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const checkMediPrima = useCallback(async (patient) => {
    setIsLoading(true);
    setError(null);

    const patientNiss = patient.identifier?.find(id => id.system === SSIN_SYSTEM)?.value;

    if (!patientNiss) {
      setIsLoading(false);
      setError('NISS patient requis pour vérifier MediPrima');
      return null;
    }

    try {
      await recordAudit({
        user_email: currentUser?.email,
        action: 'CHECK_MEDIPRIMA',
        target_entity: 'Patient',
        target_id: patient.id,
        details: 'Vérification droits CPAS demandée (MediPrima non connecté)',
        timestamp: new Date().toISOString()
      });

      // Aucun connecteur MediPrima : ne jamais fabriquer une prise en charge
      // CPAS, elle détermine le tiers payant et l'organisme facturé.
      return {
        has_rights: false,
        message: 'Droits CPAS non vérifiés : le service MediPrima n\'est pas encore connecté. Vérifiez auprès du CPAS.'
      };

    } catch (err) {
      console.error('[MediPrima] Erreur vérification:', err);
      setError('Erreur lors de la vérification MediPrima');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  return {
    isLoading,
    error,
    checkMediPrima
  };
};