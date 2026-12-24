import { useState, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { isSimulated } from '@/lib/integrationStatus';
import { recordAudit } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';

// Hook pour vérification IdSupport (carte d'identité)
export const useIdSupport = () => {
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState(null);

  // Vérifier la validité d'une carte via IdSupport
  const verifyCard = useCallback(async (cardData) => {
    setIsVerifying(true);
    setVerificationResult(null);

    try {
      const currentUser = await base44.auth.me();

      // Aucun connecteur IdSupport : ne jamais fabriquer un verdict (« carte
      // valide », « carte révoquée ») sur une pièce d'identité réelle.
      const response = {
        status: 'UNAVAILABLE',
        message: isSimulated('idSupport')
          ? 'Vérification non disponible : le service IdSupport n\'est pas encore connecté'
          : 'Vérification IdSupport indisponible',
        timestamp: new Date().toISOString()
      };

      setVerificationResult(response);

      // Audit log
      await recordAudit({
        user_email: currentUser.email,
        action: 'IDSUPPORT_VERIFICATION',
        target_entity: 'Patient',
        target_id: cardData.patientId,
        details: `IdSupport: ${response.status} - ${response.message}`,
        timestamp: new Date().toISOString()
      });

      return response;

    } catch (error) {
      console.error('[IdSupport] Erreur vérification:', error);
      
      const errorResult = {
        status: 'ERROR',
        message: `La carte n'a pas été vérifiée. ${plainError(error)}`,
        timestamp: new Date().toISOString()
      };

      setVerificationResult(errorResult);
      return errorResult;

    } finally {
      setIsVerifying(false);
    }
  }, []);

  return {
    isVerifying,
    verificationResult,
    verifyCard
  };
};
