import { useState, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { isSimulated } from '@/lib/integrationStatus';

// Configuration des Hubs régionaux belges
const REGIONAL_HUBS = {
  RSW: { name: 'Réseau Santé Wallon', region: 'Wallonie', url: 'https://www.reseausantewallon.be' },
  VITALINK: { name: 'Vitalink', region: 'Flandre', url: 'https://www.vitalink.be' },
  COZO: { name: 'CoZo/Abrumet', region: 'Bruxelles', url: 'https://www.abrumet.be' }
};

export function useHubAccess() {
  const [user, setUser] = useState(null);
  const [activeDelegation, setActiveDelegation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hubLoading, setHubLoading] = useState(false);
  const [connectedHubs, setConnectedHubs] = useState([]);

  useEffect(() => {
    loadUserAndDelegation();
  }, []);

  const loadUserAndDelegation = async () => {
    try {
      const userData = await base44.auth.me();
      setUser(userData);

      // Si c'est une secrétaire (role = user), chercher une délégation active
      if (userData.role === 'user') {
        const liaisons = await base44.entities.MedecinSecretaireLiaison.filter({
          secretaire_email: userData.email,
          statut: 'active',
          ehealth_delegation_active: true
        });

        const hubLiaison = liaisons.find(l => l.permissions?.includes('hub_access'));
        setActiveDelegation(hubLiaison || null);
      }
      
      // Simuler les hubs connectés
      setConnectedHubs(['RSW', 'VITALINK', 'COZO']);
    } catch (error) {
      console.error('Error loading user/delegation:', error);
    } finally {
      setLoading(false);
    }
  };

  const canAccessHub = useCallback(() => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return !!activeDelegation;
  }, [user, activeDelegation]);

  const getDelegatingDoctor = useCallback(() => {
    return activeDelegation ? {
      email: activeDelegation.medecin_email,
      nom: activeDelegation.medecin_nom,
      nihii: activeDelegation.medecin_nihii
    } : null;
  }, [activeDelegation]);

  const accessHubForPatient = useCallback(async (patient) => {
    if (!canAccessHub()) {
      toast.error("Vous n'avez pas les droits pour accéder au HUB");
      return null;
    }

    setHubLoading(true);
    try {
      const niss = patient.identifier?.find(
        id => id.system?.includes('ssin')
      )?.value;

      if (!niss) {
        toast.error("NISS du patient non disponible");
        return null;
      }

      // Aucun connecteur hub : ne jamais afficher de données fictives (allergies,
      // traitements) dans un dossier réel.
      if (isSimulated('hub')) {
        toast.info('Consultation du HUB non disponible : la connexion au réseau de santé n\'est pas encore active');
      } else {
        toast.error('Consultation du HUB indisponible');
      }
      return null;

    } catch (error) {
      console.error('Hub access error:', error);
      toast.error("Erreur lors de l'accès au HUB");
      return null;
    } finally {
      setHubLoading(false);
    }
  }, [canAccessHub]);

  return {
    user,
    activeDelegation,
    loading,
    hubLoading,
    connectedHubs,
    regionalHubs: REGIONAL_HUBS,
    canAccessHub,
    getDelegatingDoctor,
    accessHubForPatient,
    refreshDelegation: loadUserAndDelegation
  };
}