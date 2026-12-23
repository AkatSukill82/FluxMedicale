import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  Loader2, 
  RefreshCw,
  Building2,
  Train,
  Globe,
  CreditCard,
  HelpCircle
} from 'lucide-react';
import { toast } from 'sonner';
import { formatDateSafe } from './invoiceUtils';

// Configuration des régimes d'assurance
const INSURANCE_REGIMES = {
  MUTUELLE_BE: {
    name: 'Mutuelle belge',
    icon: Building2,
    color: 'bg-blue-100 text-blue-800',
    reimbursementRate: 75,
    description: 'Système belge standard (MyCareNet)'
  },
  RCAM: {
    name: 'RCAM (Fonctionnaires UE)',
    icon: Globe,
    color: 'bg-purple-100 text-purple-800',
    reimbursementRate: 85,
    description: 'Régime Commun Assurance Maladie - Commission Européenne'
  },
  SNCB: {
    name: 'HR Rail / SNCB',
    icon: Train,
    color: 'bg-orange-100 text-orange-800',
    reimbursementRate: 100,
    description: 'Cheminots et ayants droit'
  },
  CAAMI: {
    name: 'CAAMI / HZIV',
    icon: Building2,
    color: 'bg-teal-100 text-teal-800',
    reimbursementRate: 75,
    description: 'Caisse Auxiliaire d\'Assurance Maladie-Invalidité'
  },
  OSSOM: {
    name: 'OSSOM',
    icon: Globe,
    color: 'bg-indigo-100 text-indigo-800',
    reimbursementRate: 80,
    description: 'Office de Sécurité Sociale d\'Outre-Mer'
  },
  ASSURANCE_PRIVEE: {
    name: 'Assurance privée',
    icon: CreditCard,
    color: 'bg-green-100 text-green-800',
    reimbursementRate: 100,
    description: 'DKV, AG, Ethias, etc.'
  },
  INCONNU: {
    name: 'Couverture non renseignée',
    icon: HelpCircle,
    color: 'bg-slate-100 text-slate-800',
    reimbursementRate: null,
    description: 'Aucune mutuelle ni assurance dans le dossier du patient'
  },
  AUCUN: {
    name: 'Aucune couverture',
    icon: XCircle,
    color: 'bg-red-100 text-red-800',
    reimbursementRate: 0,
    description: 'Patient non assuré'
  }
};

const STATUS_CONFIG = {
  EN_ORDRE: { label: 'En ordre', color: 'bg-green-500', icon: CheckCircle2 },
  ACTIF: { label: 'Actif', color: 'bg-green-500', icon: CheckCircle2 },
  PAS_EN_ORDRE: { label: 'Pas en ordre', color: 'bg-red-500', icon: XCircle },
  SUSPENDU: { label: 'Suspendu', color: 'bg-orange-500', icon: AlertTriangle },
  EXPIRE: { label: 'Expiré', color: 'bg-red-500', icon: XCircle },
  NON_VERIFIE: { label: 'Non vérifié', color: 'bg-slate-400', icon: HelpCircle }
};

/**
 * Couverture d'après le dossier du patient. Aucun organisme n'est interrogé :
 * le statut est celui qui a été encodé, « Non vérifié » par défaut.
 */
const readCoverage = (patient) => {
  const details = patient.insurance_details || {};
  const mutuelle = patient.mutuelle?.trim();
  const isCaami = /caami|hziv/i.test(mutuelle || '');

  let regime = 'INCONNU';
  if (patient.insurance_regime === 'AUCUN' && !mutuelle) regime = 'AUCUN';
  else if (details.rcam_number) regime = 'RCAM';
  else if (details.sncb_number) regime = 'SNCB';
  else if (isCaami) regime = 'CAAMI';
  else if (mutuelle) regime = 'MUTUELLE_BE';
  else if (details.private_insurer) regime = 'ASSURANCE_PRIVEE';

  return {
    found: !['INCONNU', 'AUCUN'].includes(regime),
    regime,
    status: patient.insurance_status || 'NON_VERIFIE',
    details: {
      mutuelle: mutuelle || details.private_insurer,
      numero: patient.numero_mutuelle || details.private_policy_number,
      rcam_number: details.rcam_number,
      rcam_category: details.rcam_category,
      sncb_number: details.sncb_number
    },
    verifiedAt: patient.insurance_verified_at,
    reimbursementRate: details.reimbursement_rate ?? INSURANCE_REGIMES[regime].reimbursementRate
  };
};

export default function InsuranceVerification({ patient, onVerified, autoCheck = true }) {
  const [verificationResult, setVerificationResult] = useState(null);
  const [isChecking, setIsChecking] = useState(false);

  // Vérification automatique à l'ouverture si activée
  useEffect(() => {
    if (autoCheck && patient) {
      checkInsurance();
    }
  // Une seule lecture par patient, pas à chaque rendu du parent.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient?.id]);

  // La vérification se limite à relire le dossier : elle n'écrit rien sur le
  // patient, un résultat simulé ne doit pas devenir une donnée du dossier.
  const checkInsurance = async () => {
    if (!patient) return;
    
    setIsChecking(true);
    let record = patient;
    try {
      const [fresh] = await base44.entities.Patient.filter({ id: patient.id });
      if (fresh) record = fresh;
    } catch (error) {
      console.error('Erreur lecture du dossier patient:', error);
      toast.error('Dossier non actualisé : la couverture affichée est celle déjà chargée');
    } finally {
      const result = readCoverage(record);
      setVerificationResult(result);
      setIsChecking(false);
      onVerified?.(result);
    }
  };

  const currentRegime = verificationResult?.regime || patient?.insurance_regime || 'INCONNU';
  const currentStatus = verificationResult?.status || patient?.insurance_status || 'NON_VERIFIE';
  const regimeConfig = INSURANCE_REGIMES[currentRegime] || INSURANCE_REGIMES.INCONNU;
  const statusConfig = STATUS_CONFIG[currentStatus] || STATUS_CONFIG.NON_VERIFIE;
  const StatusIcon = statusConfig.icon;
  const RegimeIcon = regimeConfig.icon;

  return (
    <div className="space-y-3">
      {/* Bouton de vérification */}
      <Button
        onClick={checkInsurance}
        disabled={isChecking}
        variant="outline"
        className="w-full"
      >
        {isChecking ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Lecture du dossier...
          </>
        ) : (
          <>
            <RefreshCw className="w-4 h-4 mr-2" />
            Relire la couverture du dossier
          </>
        )}
      </Button>

      {/* Résultat de la vérification */}
      {(verificationResult || patient?.insurance_regime) && (
        <Alert className={`${
          currentStatus === 'EN_ORDRE' || currentStatus === 'ACTIF'
            ? 'bg-green-50 border-green-200'
            : currentStatus === 'PAS_EN_ORDRE' || currentStatus === 'EXPIRE'
            ? 'bg-red-50 border-red-200'
            : 'bg-orange-50 border-orange-200'
        }`}>
          <div className="flex items-start gap-3">
            <StatusIcon className={`w-5 h-5 mt-0.5 ${
              currentStatus === 'EN_ORDRE' || currentStatus === 'ACTIF'
                ? 'text-green-600'
                : currentStatus === 'PAS_EN_ORDRE' || currentStatus === 'EXPIRE'
                ? 'text-red-600'
                : 'text-orange-600'
            }`} />
            
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge className={regimeConfig.color}>
                  <RegimeIcon className="w-3 h-3 mr-1" />
                  {regimeConfig.name}
                </Badge>
                <Badge variant={
                  currentStatus === 'EN_ORDRE' || currentStatus === 'ACTIF' 
                    ? 'default' 
                    : 'destructive'
                }>
                  {statusConfig.label}
                </Badge>
              </div>

              <p className="text-xs text-muted-foreground">
                {regimeConfig.description}
              </p>
              <p className="text-xs text-orange-800">
                Données du dossier, non vérifiées auprès de l'organisme assureur (MyCareNet n'est pas connecté).
                {verificationResult?.verifiedAt && ` Statut encodé le ${formatDateSafe(verificationResult.verifiedAt)}.`}
              </p>

              {/* Détails spécifiques au régime */}
              {verificationResult?.details && (
                <div className="text-xs space-y-1 pt-1 border-t border-slate-200">
                  {verificationResult.details.mutuelle && (
                    <p><strong>Mutuelle:</strong> {verificationResult.details.mutuelle}</p>
                  )}
                  {verificationResult.details.numero && (
                    <p><strong>N°:</strong> {verificationResult.details.numero}</p>
                  )}
                  {verificationResult.details.rcam_number && (
                    <p><strong>N° RCAM:</strong> {verificationResult.details.rcam_number}</p>
                  )}
                  {verificationResult.details.rcam_category && (
                    <p><strong>Catégorie:</strong> {verificationResult.details.rcam_category}</p>
                  )}
                  {verificationResult.details.sncb_number && (
                    <p><strong>N° HR Rail:</strong> {verificationResult.details.sncb_number}</p>
                  )}

                </div>
              )}

              {/* Taux de remboursement */}
              {(verificationResult?.reimbursementRate ?? regimeConfig.reimbursementRate) !== null && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs font-medium">Taux de remboursement indicatif:</span>
                  <Badge variant="outline" className="text-xs">
                    {verificationResult?.reimbursementRate ?? regimeConfig.reimbursementRate}%
                  </Badge>
                </div>
              )}

              {/* Alerte si pas en ordre */}
              {(currentStatus === 'PAS_EN_ORDRE' || currentStatus === 'EXPIRE' || currentStatus === 'SUSPENDU') && (
                <AlertDescription className="text-xs text-red-700 font-medium mt-2 p-2 bg-red-100 rounded">
                  ⚠️ Le patient n'est pas en ordre d'assurance. La facturation sera à charge du patient.
                </AlertDescription>
              )}

              {currentRegime === 'AUCUN' && (
                <AlertDescription className="text-xs text-red-700 font-medium mt-2 p-2 bg-red-100 rounded">
                  ⚠️ Patient encodé sans couverture. Il devra payer l'intégralité des soins.
                </AlertDescription>
              )}
            </div>
          </div>
        </Alert>
      )}
    </div>
  );
}