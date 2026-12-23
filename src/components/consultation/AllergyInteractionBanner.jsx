import React from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertTriangle, ShieldAlert } from 'lucide-react';

/**
 * Allergies et risques majeurs, en tête du plan de soins.
 *
 * L'analyse vient de drugSafety.js, commun à tous les écrans de prescription :
 * elle reconnaît les familles (allergie à la pénicilline et Augmentin), là où la
 * bannière ne comparait que les noms.
 */
export default function AllergyInteractionBanner({ allergies, safety, isLoading, dataUnavailable }) {
  if (dataUnavailable) {
    if (isLoading) return null;
    return (
      <Alert className="border-amber-400 bg-amber-50 mb-4">
        <AlertTriangle className="w-4 h-4 text-amber-600" />
        <AlertDescription className="text-sm text-amber-900">
          Les allergies et le traitement en cours n&apos;ont pas pu être lus. Vérifiez-les avant de prescrire.
        </AlertDescription>
      </Alert>
    );
  }

  if (safety.blocking.length > 0) {
    return (
      <Alert className="border-2 border-red-500 bg-red-50 mb-4">
        <ShieldAlert className="w-5 h-5 text-red-600" />
        <AlertDescription>
          <p className="font-bold text-red-900 text-sm">Risque majeur détecté</p>
          <ul className="mt-1 space-y-1 text-sm text-red-800">
            {safety.blocking.map((message) => <li key={message}>{message}</li>)}
          </ul>
        </AlertDescription>
      </Alert>
    );
  }

  if (allergies.length === 0) return null;

  return (
    <Alert className="border-amber-400 bg-amber-50 mb-4">
      <AlertTriangle className="w-4 h-4 text-amber-600" />
      <AlertDescription className="text-sm text-amber-900">
        <strong>Allergies connues :</strong>{' '}
        {[...new Set(allergies.map((a) => a.label))].join(', ')}
        <span className="text-amber-700 ml-1">— Vérifiez avant de prescrire.</span>
      </AlertDescription>
    </Alert>
  );
}
