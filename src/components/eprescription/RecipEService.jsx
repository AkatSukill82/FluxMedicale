/**
 * Service Recip-e - Gestion des prescriptions électroniques belges
 *
 * STATUT : MODE SIMULATION — NE PAS UTILISER EN PRODUCTION
 *
 * Pour l'intégration réelle Recip-e (Farmaflux / eHealth platform) :
 *  1. Déployer une fonction backend sécurisée avec :
 *     - Certificat eHealth du médecin (keystore PKCS#12)
 *     - Authentification SAML auprès du STS eHealth
 *     - Appel au webservice wsPrescriberService (SOAP)
 *  2. Configurer les variables d'environnement backend :
 *     - RECIP_E_ENDPOINT (https://services.ehealth.fgov.be/... )
 *     - RECIP_E_KEYSTORE_BASE64
 *     - RECIP_E_KEYSTORE_PASSWORD
 *  3. Ce fichier doit appeler la fonction backend, pas le webservice directement
 *
 * FAIL-SECURE : en cas d'erreur, la prescription est rejetée (pas acceptée par défaut)
 */

import { base44 } from '@/api/base44Client';
import { isSimulated } from '@/lib/integrationStatus';

// Une seule source de vérité pour l'état du connecteur : src/lib/integrationStatus.js
const SIMULATION_MODE = isSimulated('recipE');
const SIMULATED_DELAY = 800;

// Connecteur annoncé actif mais appel réel non câblé : on refuse, jamais de succès par défaut
const NOT_CONNECTED = { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: "Recip-e n'est pas connecté" } };

const simulateNetworkDelay = () =>
  new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY));

/**
 * Crée et envoie une prescription à Recip-e
 */
export async function createPrescription(prescriptionData, nihii) {
  if (SIMULATION_MODE) {
    await simulateNetworkDelay();
    
    if (!prescriptionData.medicaments?.length) {
      return {
        success: false,
        error: {
          code: "NO_MEDICATIONS",
          message: "La prescription doit contenir au moins un médicament",
          details: null
        }
      };
    }

    // Aucun RID inventé : il serait imprimé ou recopié sans exister chez Recip-e
    return {
      success: true,
      data: {
        rid: null,
        barcode: null,
        status: "NOT_SENT",
        message: "[SIMULATION] Prescription non transmise à Recip-e"
      }
    };
  }

  return NOT_CONNECTED;

  // Code pour l'intégration réelle (à activer quand les secrets sont configurés)
  // try {
  //   const response = await base44.functions.invoke('recipECreatePrescription', {
  //     prescription: prescriptionData,
  //     nihii
  //   });
  //   return response.data;
  // } catch (error) {
  //   return handleRecipEError(error);
  // }
}

/**
 * Récupère le statut d'une prescription depuis Recip-e
 */
export async function getPrescriptionStatus(rid) {
  if (SIMULATION_MODE) {
    await simulateNetworkDelay();

    if (!rid) {
      return {
        success: false,
        error: {
          code: "INVALID_RID",
          message: "RID de prescription invalide",
          details: null
        }
      };
    }

    // En simulation : retourner CREATED (statut initial réel Recip-e)
    // En production, interroger le webservice wsPrescriberService côté backend
    const randomStatus = "CREATED";

    return {
      success: true,
      data: {
        rid,
        status: randomStatus,
        lastUpdate: new Date().toISOString(),
        deliveryInfo: randomStatus.includes("DELIVERED") ? {
          pharmacyName: "Pharmacie Centrale (Simulation)",
          pharmacyNihii: "1-23456-78-901",
          deliveryDate: new Date().toISOString()
        } : null,
        message: `[SIMULATION] Statut: ${randomStatus}`
      }
    };
  }

  return NOT_CONNECTED;

  // Code pour l'intégration réelle
  // try {
  //   const response = await base44.functions.invoke('recipEGetStatus', { rid });
  //   return response.data;
  // } catch (error) {
  //   return handleRecipEError(error);
  // }
}

/**
 * Annule une prescription dans Recip-e
 */
export async function cancelPrescription(rid, reason = "Annulation médecin") {
  if (SIMULATION_MODE) {
    await simulateNetworkDelay();

    if (!rid) {
      return {
        success: false,
        error: {
          code: "INVALID_RID",
          message: "RID de prescription invalide",
          details: null
        }
      };
    }

    return {
      success: true,
      data: {
        rid,
        status: "REVOKED",
        revokedDate: new Date().toISOString(),
        revokedReason: reason,
        message: "[SIMULATION] Prescription annulée avec succès"
      }
    };
  }

  return NOT_CONNECTED;
}

/**
 * Recherche de médicaments dans le référentiel SAM (fonction backend samV2Search).
 * `isFallback` : liste interne réduite, codes CNK non garantis.
 */
export async function searchMedications(query, options = {}) {
  const { data } = await base44.functions.invoke('samV2Search', {
    action: 'search', query, limit: options.limit || 20
  });
  if (!Array.isArray(data?.results)) throw new Error(data?.error || 'Réponse invalide');
  return {
    isFallback: data.source === 'fallback',
    medications: data.results.map(med => ({
      name: med.product_name,
      cnk: med.cnk ? String(med.cnk) : '',
      dci: med.substance_name || '',
      dosage: [med.strength, med.unit].filter(Boolean).join(' '),
      forme: med.form || ''
    }))
  };
}

/**
 * Vérifie la connexion à Recip-e
 */
export async function checkConnection() {
  if (SIMULATION_MODE) {
    await simulateNetworkDelay();
    return {
      success: true,
      data: {
        connected: true,
        mode: "SIMULATION",
        message: "Mode simulation actif. Configurez les certificats eHealth pour une connexion réelle.",
        serverTime: new Date().toISOString()
      }
    };
  }
}

/**
 * Récupère l'historique des prescriptions d'un patient depuis Recip-e
 */
export async function getPatientPrescriptionHistory(patientNiss, options = {}) {
  if (SIMULATION_MODE) {
    await simulateNetworkDelay();

    if (!patientNiss) {
      return {
        success: false,
        error: {
          code: "INVALID_NISS",
          message: "NISS du patient requis",
          details: null
        }
      };
    }

    // Historique simulé vide (les vraies données viendraient de Recip-e)
    return {
      success: true,
      data: {
        prescriptions: [],
        total: 0,
        message: "[SIMULATION] Historique Recip-e non disponible en mode simulation"
      }
    };
  }
}

/**
 * Traduit les codes d'erreur Recip-e en messages utilisateur
 */
export function getErrorMessage(errorCode) {
  const errorMessages = {
    // Erreurs patient
    "INVALID_PATIENT": "Données patient invalides ou incomplètes",
    "INVALID_NISS": "Numéro NISS invalide ou non reconnu",
    "PATIENT_NOT_FOUND": "Patient non trouvé dans le registre national",
    
    // Erreurs prescription
    "INVALID_RID": "Identifiant de prescription invalide",
    "PRESCRIPTION_NOT_FOUND": "Prescription non trouvée dans Recip-e",
    "PRESCRIPTION_ALREADY_DELIVERED": "Cette prescription a déjà été délivrée",
    "PRESCRIPTION_EXPIRED": "Cette prescription est expirée",
    "PRESCRIPTION_REVOKED": "Cette prescription a été annulée",
    "NO_MEDICATIONS": "Aucun médicament dans la prescription",
    
    // Erreurs médicament
    "INVALID_CNK": "Code CNK du médicament invalide",
    "MEDICATION_NOT_FOUND": "Médicament non trouvé dans la base SAM",
    "MEDICATION_UNAVAILABLE": "Médicament temporairement indisponible",
    
    // Erreurs prescripteur
    "INVALID_NIHII": "Numéro INAMI du prescripteur invalide",
    "PRESCRIBER_NOT_AUTHORIZED": "Prescripteur non autorisé pour ce type de prescription",
    "CERTIFICATE_EXPIRED": "Certificat eHealth expiré",
    "CERTIFICATE_INVALID": "Certificat eHealth invalide",
    
    // Erreurs réseau
    "NETWORK_ERROR": "Erreur de connexion au serveur Recip-e",
    "TIMEOUT": "Délai de réponse dépassé",
    "SERVICE_UNAVAILABLE": "Service Recip-e temporairement indisponible",
    
    // Erreur générique
    "UNKNOWN": "Erreur inconnue. Veuillez réessayer."
  };

  return errorMessages[errorCode] || errorMessages["UNKNOWN"];
}

/**
 * Vérifie si le mode simulation est actif
 */
export function isSimulationMode() {
  return SIMULATION_MODE;
}

const STATUS_CONFIG = {
  brouillon: { label: "Brouillon", color: "bg-gray-100 text-gray-700" },
  // Sans connecteur, ni signature électronique ni envoi n'ont eu lieu
  signe: { label: SIMULATION_MODE ? "Finalisée, non transmise" : "Signée", color: "bg-blue-100 text-blue-700" },
  envoye: SIMULATION_MODE
    ? { label: "Envoi simulé", color: "bg-amber-100 text-amber-800" }
    : { label: "Envoyée", color: "bg-green-100 text-green-700" },
  delivre: { label: "Délivrée", color: "bg-purple-100 text-purple-700" },
  annule: { label: "Annulée", color: "bg-red-100 text-red-700" },
  expire: { label: "Expirée", color: "bg-orange-100 text-orange-700" },
};

/** Libellés et couleurs des statuts d'une e-prescription, communs aux écrans. */
export const EPRESCRIPTION_STATUS = STATUS_CONFIG;