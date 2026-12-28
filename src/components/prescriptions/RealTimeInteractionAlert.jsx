import React, { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  AlertCircle,
  Info,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  HeartPulse
} from 'lucide-react';
import { motion } from 'framer-motion';
import { InteractionBaseNotice, InteractionList, InteractionText, LimitedListNotice } from '../clinical/DrugInteractionChecker';
import { checkPrescriptionSafety, getDrugName, toDrugList } from './drugSafety';
import { useInteractionBase } from './usePatientSafetyData';

const SEVERITY_CONFIG = {
  critical: { label: 'Contre-indication', badgeClass: 'bg-red-600 text-white', alertClass: 'border-red-500 bg-red-50', textClass: 'text-red-800', Icon: AlertCircle },
  high:     { label: 'Majeure', badgeClass: 'bg-orange-600 text-white', alertClass: 'border-orange-400 bg-orange-50', textClass: 'text-orange-800', Icon: AlertTriangle },
  medium:   { label: 'Modérée', badgeClass: 'bg-yellow-500 text-white', alertClass: 'border-yellow-400 bg-yellow-50', textClass: 'text-yellow-800', Icon: Info },
  low:      { label: 'Mineure', badgeClass: 'bg-blue-500 text-white', alertClass: 'border-blue-300 bg-blue-50', textClass: 'text-blue-800', Icon: Info },
};

/**
 * Composant d'alerte d'interactions médicamenteuses en temps réel.
 *
 * @param {Array} prescribedDrugs - Médicaments en cours de prescription [{nom_produit, name, substance_name}]
 * @param {Array} patientCurrentMeds - Traitement en cours du patient (texte libre ou tableau)
 * @param {Array} patientAllergies - Allergies connues du patient (texte ou tableau)
 * @param {boolean} isLoading - Allergies et traitement en cours de chargement
 * @param {boolean} isError - Allergies ou traitement non chargés : contrôle incomplet
 */
export default function RealTimeInteractionAlert({ prescribedDrugs = [], patientCurrentMeds = [], patientAllergies = [], isLoading = false, isError = false }) {
  const [expanded, setExpanded] = useState(true);
  const baseStatus = useInteractionBase();

  const drugNames = useMemo(() => toDrugList(prescribedDrugs).map(getDrugName), [prescribedDrugs]);
  const { interactions, allergyAlerts, duplicates, unknownDrugs, unknownCurrent, partialDrugs } = useMemo(
    () => checkPrescriptionSafety({
      prescribed: prescribedDrugs,
      current: patientCurrentMeds,
      allergies: patientAllergies
    }),
    [prescribedDrugs, patientCurrentMeds, patientAllergies, baseStatus]
  );

  const totalAlerts = interactions.length + allergyAlerts.length + duplicates.length;

  if (drugNames.length === 0) return null;

  const hasCritical = interactions.some(i => i.severity === 'critical') || allergyAlerts.length > 0;
  const hasHigh = [...interactions, ...duplicates].some(i => i.severity === 'high');

  // Ce que le contrôle n'a pas pu vérifier : ne jamais l'afficher comme une absence de risque
  const unverified = isError || isLoading || unknownDrugs.length > 0 || unknownCurrent.length > 0;
  const limits = (
    <div className="space-y-2">
      <InteractionBaseNotice />
      {unverified && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-sm" role="status">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="space-y-0.5">
            {isError && <p><strong>Contrôle incomplet :</strong> les allergies ou le traitement en cours n'ont pas pu être chargés. Vérifiez-les dans le dossier.</p>}
            {!isError && isLoading && <p>Chargement des allergies et du traitement en cours…</p>}
            {unknownDrugs.length > 0 && <p><strong>Non vérifié :</strong> {unknownDrugs.join(', ')} {unknownDrugs.length > 1 ? 'ne figurent' : 'ne figure'} pas dans le thésaurus de l'ANSM, ou le nom n'est pas reconnu.</p>}
            {unknownCurrent.length > 0 && <p><strong>Traitement en cours non vérifié :</strong> {unknownCurrent.join(', ')}.</p>}
          </div>
        </div>
      )}
      {partialDrugs.length > 0 && (
        <p className="px-3 text-sm text-muted-foreground">Vérifié en partie, une substance est absente du thésaurus : {partialDrugs.join(', ')}.</p>
      )}
    </div>
  );

  // Pas d'alerte
  if (totalAlerts === 0) {
    return (
      <div className="space-y-2">
        {!isError && !isLoading && baseStatus === 'ready' && <LimitedListNotice />}
        {limits}
      </div>
    );
  }

  const count = (level) => interactions.filter((i) => level.includes(i.severity)).length;
  const summary = [
    [allergyAlerts.length, 'allergie', 'allergies'],
    [count(['critical']), 'contre-indication', 'contre-indications'],
    [count(['high']), 'interaction majeure', 'interactions majeures'],
    [count(['medium', 'low']), 'précaution', 'précautions'],
    [duplicates.length, 'doublon', 'doublons'],
  ].filter(([number]) => number > 0).map(([number, one, many]) => `${number} ${number > 1 ? many : one}`).join(', ');
  const titleClass = hasCritical ? 'text-red-800' : hasHigh ? 'text-orange-800' : 'text-yellow-900';
  const borderClass = hasCritical ? 'border-red-500' : hasHigh ? 'border-orange-400' : 'border-yellow-400';
  const bgClass = hasCritical ? 'bg-red-50' : hasHigh ? 'bg-orange-50' : 'bg-yellow-50';

  return (
    <div className="space-y-2">
      <motion.div
        role="alert"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-lg border-2 ${borderClass} ${bgClass} overflow-hidden`}
      >
        {/* Header */}
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center justify-between p-3 hover:bg-foreground/5 transition-colors"
        >
          <span className="flex min-w-0 items-start gap-2 text-left">
            <HeartPulse className={`mt-0.5 h-5 w-5 shrink-0 ${titleClass}`} />
            <span className={`font-semibold ${titleClass}`}>{summary}</span>
          </span>
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {/* Details */}
        {expanded && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            className="px-3 pb-3 space-y-2"
          >
            {/* Allergies */}
            {allergyAlerts.map((a, idx) => (
              <div key={`a-${idx}`} className="flex items-start gap-2 p-2.5 rounded-lg bg-red-100 border border-red-400">
                <ShieldAlert className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
                <div>
                  <span className="text-sm font-semibold text-red-900">Allergie : </span>
                  <span className="text-sm text-red-800">{a.message}</span>
                </div>
              </div>
            ))}

            {/* Interactions */}
            <InteractionList interactions={interactions} renderItem={(inter) => {
              const cfg = SEVERITY_CONFIG[inter.severity];
              const Icon = cfg.Icon;
              return (
                <div key={`${inter.drug1Name}+${inter.drug2Name}`} className={`p-2.5 rounded-lg border ${cfg.alertClass}`}>
                  <div className="flex items-start gap-2">
                    <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${cfg.textClass}`} />
                    <div className="flex-1 min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="font-semibold">{inter.drug1Name} + {inter.drug2Name}</p>
                        <Badge className={`text-xs ${cfg.badgeClass}`}>{inter.levelLabel || cfg.label}</Badge>
                        {(inter.isNewVsCurrent || inter.isCurrentOnly) && (
                          <span className="text-sm text-muted-foreground">{inter.isCurrentOnly ? 'déjà dans le traitement en cours' : 'avec le traitement en cours'}</span>
                        )}
                      </div>
                      <div className={cfg.textClass}><InteractionText interaction={inter} /></div>
                    </div>
                  </div>
                </div>
              );
            }} />

            {/* Doublons */}
            {duplicates.map((dup, idx) => (
              <div key={`d-${idx}`} className="p-2.5 rounded-lg border border-purple-300 bg-purple-50 text-sm text-purple-900">
                <p className="font-semibold">{dup.drug1Name} + {dup.drug2Name}{dup.isNewVsCurrent ? ' (traitement en cours)' : ''}</p>
                <p>{dup.desc}</p>
                <p>{dup.action}</p>
              </div>
            ))}
          </motion.div>
        )}
      </motion.div>
      {limits}
    </div>
  );
}