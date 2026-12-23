import React, { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  AlertCircle,
  Info,
  ChevronDown,
  ChevronUp,
  Pill,
  ShieldCheck,
  ShieldAlert,
  HeartPulse
} from 'lucide-react';
import { motion } from 'framer-motion';
import { checkPrescriptionSafety, getDrugName, toDrugList } from './drugSafety';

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

  const drugNames = useMemo(() => toDrugList(prescribedDrugs).map(getDrugName), [prescribedDrugs]);
  const currentMedNames = useMemo(() => toDrugList(patientCurrentMeds).map(getDrugName), [patientCurrentMeds]);
  const { interactions, allergyAlerts, duplicates, unknownDrugs } = useMemo(
    () => checkPrescriptionSafety({
      prescribed: prescribedDrugs,
      current: patientCurrentMeds,
      allergies: patientAllergies
    }),
    [prescribedDrugs, patientCurrentMeds, patientAllergies]
  );

  const totalAlerts = interactions.length + allergyAlerts.length + duplicates.length;

  if (drugNames.length === 0) return null;

  const hasCritical = interactions.some(i => i.severity === 'critical') || allergyAlerts.length > 0;
  const hasHigh = [...interactions, ...duplicates].some(i => i.severity === 'high');

  // Ce que le contrôle n'a pas pu vérifier : ne jamais l'afficher comme une absence de risque
  const limits = (isError || isLoading || unknownDrugs.length > 0) && (
    <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-sm" role="status">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
      <div className="space-y-0.5">
        {isError && <p><strong>Contrôle incomplet :</strong> les allergies ou le traitement en cours n'ont pas pu être chargés. Vérifiez-les dans le dossier.</p>}
        {!isError && isLoading && <p>Chargement des allergies et du traitement en cours…</p>}
        {unknownDrugs.length > 0 && <p><strong>Non vérifié :</strong> {unknownDrugs.join(', ')} {unknownDrugs.length > 1 ? 'ne figurent' : 'ne figure'} pas dans la base interne d'interactions.</p>}
      </div>
    </div>
  );

  // Pas d'alerte
  if (totalAlerts === 0) {
    if (limits) return limits;
    return (
      <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-green-50 border border-green-200 text-green-700 text-sm" role="status">
        <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          Aucune interaction trouvée dans la base interne{currentMedNames.length > 0 ? ` (incl. ${currentMedNames.length} traitement${currentMedNames.length > 1 ? 's' : ''} en cours)` : ''}
          <span className="block text-xs text-green-800">Base limitée aux interactions courantes : elle ne remplace pas la consultation du RCP.</span>
        </span>
      </div>
    );
  }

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
          className="w-full flex items-center justify-between p-3 hover:bg-black/5 transition-colors"
        >
          <div className="flex items-center gap-2">
            <HeartPulse className={`w-5 h-5 ${hasCritical ? 'text-red-600 animate-pulse' : hasHigh ? 'text-orange-600' : 'text-yellow-600'}`} />
            <span className={`font-semibold text-sm ${hasCritical ? 'text-red-800' : hasHigh ? 'text-orange-800' : 'text-yellow-800'}`}>
              {hasCritical ? 'ALERTE CRITIQUE' : 'Alertes de prescription'}
            </span>
            <div className="flex gap-1">
              {allergyAlerts.length > 0 && <Badge className="bg-red-700 text-white text-xs">{allergyAlerts.length} allergie{allergyAlerts.length > 1 ? 's' : ''}</Badge>}
              {interactions.filter(i => i.severity === 'critical').length > 0 && <Badge className="bg-red-600 text-white text-xs">{interactions.filter(i => i.severity === 'critical').length} CI</Badge>}
              {interactions.filter(i => i.severity === 'high').length > 0 && <Badge className="bg-orange-600 text-white text-xs">{interactions.filter(i => i.severity === 'high').length} majeure{interactions.filter(i => i.severity === 'high').length > 1 ? 's' : ''}</Badge>}
              {interactions.filter(i => i.severity === 'medium' || i.severity === 'low').length > 0 && <Badge className="bg-yellow-500 text-white text-xs">{interactions.filter(i => i.severity === 'medium' || i.severity === 'low').length} modérée{interactions.filter(i => i.severity === 'medium' || i.severity === 'low').length > 1 ? 's' : ''}</Badge>}
              {duplicates.length > 0 && <Badge className="bg-purple-600 text-white text-xs">{duplicates.length} doublon{duplicates.length > 1 ? 's' : ''}</Badge>}
            </div>
          </div>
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
                  <span className="text-sm font-bold text-red-900">ALLERGIE : </span>
                  <span className="text-sm text-red-800">{a.message}</span>
                </div>
              </div>
            ))}

            {/* Interactions */}
            {interactions.map((inter, idx) => {
              const cfg = SEVERITY_CONFIG[inter.severity];
              const Icon = cfg.Icon;
              return (
                <div key={`i-${idx}`} className={`p-2.5 rounded-lg border ${cfg.alertClass}`}>
                  <div className="flex items-start gap-2">
                    <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${cfg.textClass}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <Badge variant="outline" className="text-xs gap-1">
                          <Pill className="w-3 h-3" />
                          {inter.drug1Name}
                        </Badge>
                        <span className="text-slate-400 text-xs">+</span>
                        <Badge variant="outline" className="text-xs gap-1">
                          <Pill className="w-3 h-3" />
                          {inter.drug2Name}
                        </Badge>
                        <Badge className={`text-xs ${cfg.badgeClass}`}>{cfg.label}</Badge>
                        {inter.isNewVsCurrent && (
                          <Badge variant="outline" className="text-xs border-purple-300 text-purple-700 bg-purple-50">
                            vs traitement en cours
                          </Badge>
                        )}
                        {inter.isCurrentOnly && (
                          <Badge variant="outline" className="text-xs">dans le traitement en cours</Badge>
                        )}
                      </div>
                      <p className={`text-xs ${cfg.textClass}`}>{inter.desc}</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        <strong>→</strong> {inter.action}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Doublons */}
            {duplicates.map((dup, idx) => (
              <div key={`d-${idx}`} className="p-2.5 rounded-lg border border-purple-300 bg-purple-50 text-xs text-purple-900">
                <p className="font-semibold">{dup.drug1Name} + {dup.drug2Name}{dup.isNewVsCurrent ? ' (traitement en cours)' : ''}</p>
                <p>{dup.desc}</p>
                <p className="text-slate-600"><strong>→</strong> {dup.action}</p>
              </div>
            ))}
          </motion.div>
        )}
      </motion.div>
      {limits}
    </div>
  );
}