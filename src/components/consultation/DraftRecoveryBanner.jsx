import React from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDate } from '../prescriptions/drugSafety';
import { atTime } from '@/i18n/dateLocale';

/**
 * Consultation non terminée trouvée sur ce poste. Le choix passe avant la saisie :
 * commencer à écrire sans répondre effaçait l'ancien brouillon.
 */
export default function DraftRecoveryBanner({ draftData, onRestore, onDiscard, discardLabel = 'Commencer une nouvelle' }) {
  const motif = draftData.consultationData?.motif;
  const inRecord = !!draftData.saved?.consultationId;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-4 rounded-2xl bg-orange-50 p-5 text-orange-950">
        <h3 className="text-xl font-bold">Une consultation n&apos;est pas terminée</h3>
        <p>
          Saisie du {formatDate(draftData._savedAt && new Date(draftData._savedAt), atTime('dd/MM/yyyy'), 'date inconnue')}
          {motif && <>, motif : « {motif} »</>}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button size="lg" onClick={onRestore}><RotateCcw /> La reprendre</Button>
          <Button size="lg" variant="outline" onClick={onDiscard}>{discardLabel}</Button>
        </div>
        <p className="text-sm">
          {inRecord
            ? 'Sinon, elle reste dans le dossier, en texte.'
            : "Sinon, elle est effacée : elle n'existe que sur cet appareil."}
        </p>
      </div>
    </div>
  );
}
