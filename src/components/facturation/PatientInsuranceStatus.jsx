import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { AlertCircle, CheckCircle, Shield, Loader2 } from 'lucide-react';

/** Vrai si l'un des droits spéciaux contient un des termes cherchés. */
export const hasSpecialRight = (rights, ...terms) =>
  Array.isArray(rights) && rights.some(right =>
    terms.some(term => String(right ?? '').toLowerCase().includes(term)));

export default function PatientInsuranceStatus({ patient }) {
  // Fetch latest insurance data
  const { data: assurabilite, isLoading } = useQuery({
    queryKey: ['assurabilite', patient.id],
    queryFn: async () => {
      const niss = patient.identifier?.find(id => id.system?.includes('ssin'))?.value;
      if (!niss) return null;
      
      const results = await base44.entities.Assurabilite.filter({ 
        patient_niss: niss 
      }, '-last_checked_at', 1);
      
      return results[0] || null;
    },
    enabled: !!patient.id
  });

  // Dérivé, jamais mémorisé : le statut d'un autre patient ne peut pas rester affiché.
  const insuranceStatus = useMemo(() => assurabilite ? {
    hasBIM: hasSpecialRight(assurabilite.special_rights, 'bim', 'omnio', 'increased'),
    hasMAF: hasSpecialRight(assurabilite.special_rights, 'maf', 'maximum'),
    hasTiersPayant: assurabilite.tiers_payant_allowed || false,
    oaName: assurabilite.oa_name || patient.mutuelle || 'Non renseignée'
  } : null, [assurabilite, patient.mutuelle]);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Vérification assurabilité...</span>
      </div>
    );
  }

  if (!insuranceStatus) {
    return (
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-orange-500" />
        <span className="text-sm text-slate-600">Assurabilité non vérifiée</span>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Organisme assureur */}
      <div className="flex items-center gap-2">
        <Shield className="w-4 h-4 text-blue-500" />
        <span className="text-sm font-medium">{insuranceStatus.oaName}</span>
      </div>

      {/* Status badges */}
      <div className="flex flex-wrap gap-2">
        {insuranceStatus.hasBIM && (
          <Badge className="bg-purple-100 text-purple-800 border-purple-300">
            <CheckCircle className="w-3 h-3 mr-1" />
            BIM / OMNIO
          </Badge>
        )}

        {insuranceStatus.hasMAF && (
          <Badge className="bg-orange-100 text-orange-800 border-orange-300">
            <CheckCircle className="w-3 h-3 mr-1" />
            MàF atteint
          </Badge>
        )}

        {insuranceStatus.hasTiersPayant && (
          <Badge className="bg-green-100 text-green-800 border-green-300">
            <CheckCircle className="w-3 h-3 mr-1" />
            Tiers payant
          </Badge>
        )}

        {!insuranceStatus.hasBIM && !insuranceStatus.hasMAF && !insuranceStatus.hasTiersPayant && (
          <Badge variant="outline" className="text-slate-600">
            Régime standard
          </Badge>
        )}
      </div>

      {/* Last checked */}
      {assurabilite?.last_checked_at && (
        <p className="text-xs text-slate-500">
          Vérifié le {new Date(assurabilite.last_checked_at).toLocaleDateString('fr-BE')}
        </p>
      )}
    </div>
  );
}

// Export helper to calculate adjusted prices based on BIM status (montants en centimes)
export function calculateBIMPrices(basePrice, reimbursed, patientShare, hasBIM) {
  if (!hasBIM) {
    return { reimbursed, patientShare };
  }

  // BIM patients have reduced ticket modérateur
  // Typical reduction: ticket modérateur reduced by 40-75%
  const bimReduction = 0.6; // 60% reduction on patient share
  const adjustedPatientShare = Math.round(patientShare * (1 - bimReduction));
  const adjustedReimbursed = basePrice - adjustedPatientShare;

  return {
    reimbursed: adjustedReimbursed,
    patientShare: adjustedPatientShare
  };
}