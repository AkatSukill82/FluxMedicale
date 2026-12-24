import React, { useMemo, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertTriangle, AlertCircle, Info, XCircle, Stethoscope, Brain } from 'lucide-react';
import { toast } from 'sonner';
import { AiContentNotice } from '@/components/ai/AiGate';
import { AiDisabledError, askAi } from '@/lib/ai';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { LimitedListNotice } from '../clinical/DrugInteractionChecker';
import RealTimeInteractionAlert from '../prescriptions/RealTimeInteractionAlert';
import { usePatientSafetyData } from '../prescriptions/usePatientSafetyData';
import { checkPrescriptionSafety, getDrugName, normalizeText } from '../prescriptions/drugSafety';

const SEVERITY_CONFIG = {
  CONTRAINDICATED: {
    icon: XCircle,
    color: 'bg-red-100 border-red-500 text-red-900',
    badgeColor: 'bg-red-500 text-white',
    label: 'Contre-indiqué'
  },
  MAJOR: {
    icon: AlertTriangle,
    color: 'bg-orange-100 border-orange-500 text-orange-900',
    badgeColor: 'bg-orange-500 text-white',
    label: 'Majeure'
  },
  MODERATE: {
    icon: AlertCircle,
    color: 'bg-yellow-100 border-yellow-500 text-yellow-900',
    badgeColor: 'bg-yellow-500 text-white',
    label: 'Modérée'
  },
  MINOR: {
    icon: Info,
    color: 'bg-blue-100 border-blue-500 text-blue-900',
    badgeColor: 'bg-blue-500 text-white',
    label: 'Mineure'
  }
};

const RISK_LABELS = { LOW: 'faible', MODERATE: 'modéré', HIGH: 'élevé', CRITICAL: 'critique' };

// Vrai si le nom porté par la fiche médicament apparaît comme mot du médicament comparé
const matchesDrug = (drugName, target) => {
  const term = normalizeText(drugName);
  if (term.length < 3) return false;
  const text = normalizeText([getDrugName(target), target?.substance_name].filter(Boolean).join(' '));
  return ` ${text}`.includes(` ${term}`);
};

/**
 * Contrôle d'une prescription : règles internes (interactions, allergies,
 * doublons), interactions portées par la fiche médicament, et analyse IA à la
 * demande.
 *
 * @param {object} [patient] - Fiche patient ; à défaut, elle est lue via patientId
 */
export default function InteractionChecker({ selectedMedications, patientId, patient }) {
  const [aiResult, setAiResult] = useState(null);
  const [loadingAI, setLoadingAI] = useState(false);
  const { features } = useCabinetFeatures();

  const { allergies, currentMeds, isError, isLoading, dataUnavailable } =
    usePatientSafetyData(patient || (patientId ? { id: patientId } : null));

  // Contrôle fait et sans résultat : RealTimeInteractionAlert l'annoncerait en vert.
  const nothingFound = useMemo(() => {
    const safety = checkPrescriptionSafety({ prescribed: selectedMedications, current: currentMeds, allergies });
    return [safety.interactions, safety.allergyAlerts, safety.duplicates, safety.unknownDrugs].every(list => list.length === 0);
  }, [selectedMedications, currentMeds, allergies]);

  // L'analyse IA ne vaut que pour la liste de médicaments qui lui a été soumise
  const selectionKey = selectedMedications.map(m => `${getDrugName(m)}|${m.dosage_prescribed || m.posology || m.frequency || ''}`).join('\n');
  const aiAnalysis = aiResult?.key === selectionKey ? aiResult.data : null;

  // Interactions décrites dans la fiche du médicament (base Drug)
  const interactions = useMemo(() => {
    const found = [];
    selectedMedications.forEach((med, index) => {
      if (!Array.isArray(med.interactions)) return;
      const others = [
        ...currentMeds,
        ...selectedMedications.filter((_, i) => i !== index)
      ];
      for (const other of others) {
        const interaction = med.interactions.find(int => matchesDrug(int?.drug_name, other));
        if (interaction) {
          found.push({
            drug1: getDrugName(med),
            drug2: getDrugName(other),
            severity: SEVERITY_CONFIG[interaction.severity] ? interaction.severity : 'MODERATE',
            description: interaction.description || '',
            recommendation: interaction.recommendation || ''
          });
        }
      }
    });
    return found.filter((f, i) => found.findIndex(g =>
      [g.drug1, g.drug2].sort().join('|') === [f.drug1, f.drug2].sort().join('|')) === i);
  }, [selectedMedications, currentMeds]);

  // Analyse IA avancée
  const analyzeWithAI = async () => {
    if (dataUnavailable) {
      toast.error("Allergies et traitement en cours non chargés : l'analyse serait incomplète");
      return;
    }
    setLoadingAI(true);
    try {
      const medicationList = selectedMedications.map(m => [
        getDrugName(m),
        m.substance_name ? `(${m.substance_name})` : '',
        m.dosage_prescribed || [m.strength, m.unit].filter(Boolean).join(' '),
        m.posology || m.frequency || ''
      ].filter(Boolean).join(' ')).join('\n');

      const currentMedsList = currentMeds.map(getDrugName).join(', ');

      const allergiesList = allergies.map(a =>
        [a.label, a.severity ? `(${a.severity})` : '', a.reaction ? `: ${a.reaction}` : ''].filter(Boolean).join(' ')
      ).join('\n');

      const prompt = `En tant que pharmacologue clinique, analysez cette prescription:

NOUVEAUX MÉDICAMENTS:
${medicationList}

MÉDICAMENTS ACTUELS DU PATIENT:
${currentMedsList || 'Non renseignés dans le dossier'}

ALLERGIES:
${allergiesList || 'Non renseignées dans le dossier (ne pas en conclure qu\'il n\'y en a pas)'}

Fournissez une analyse complète incluant:
1. Interactions médicamenteuses potentielles (même non répertoriées dans la base)
2. Contre-indications pharmacologiques
3. Risques de cumul ou surdosage
4. Recommandations de surveillance clinique
5. Conseils d'optimisation thérapeutique

Soyez précis et basé sur les guidelines médicales belges.`;

      const response = await askAi({
        purpose: 'analyse de prescription',
        prompt,
        patient,
        schema: {
          type: "object",
          properties: {
            risk_level: { type: "string", enum: ["LOW", "MODERATE", "HIGH", "CRITICAL"] },
            summary: { type: "string" },
            interactions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  drugs: { type: "string" },
                  risk: { type: "string" },
                  explanation: { type: "string" }
                }
              }
            },
            monitoring_recommendations: {
              type: "array",
              items: { type: "string" }
            },
            optimization_suggestions: {
              type: "array",
              items: { type: "string" }
            }
          }
        }
      });

      setAiResult({ key: selectionKey, data: response });
      toast.success('Analyse IA terminée');
    } catch (error) {
      toast.error(error instanceof AiDisabledError ? error.message : "L'analyse IA a échoué");
      console.error(error);
    } finally {
      setLoadingAI(false);
    }
  };

  if (selectedMedications.length === 0) return null;

  const hasCriticalInteractions = interactions.some(i => i.severity === 'CONTRAINDICATED');

  // Grouper par sévérité
  const groupedBySeverity = interactions.reduce((acc, interaction) => {
    const severity = interaction.severity || 'MINOR';
    if (!acc[severity]) acc[severity] = [];
    acc[severity].push(interaction);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      {nothingFound && !isLoading && !isError ? <LimitedListNotice /> : (
        <RealTimeInteractionAlert
          prescribedDrugs={selectedMedications}
          patientCurrentMeds={currentMeds}
          patientAllergies={allergies}
          isLoading={isLoading}
          isError={isError}
        />
      )}

      {features.ai_text_enabled && (
        <div className="flex justify-end">
          <Button type="button" onClick={analyzeWithAI} disabled={loadingAI} variant="outline">
            <Brain /> {loadingAI ? 'Analyse en cours…' : "Demander l'avis d'une IA"}
          </Button>
        </div>
      )}

      {interactions.length > 0 && (
      <Card className={`p-4 border-2 ${hasCriticalInteractions ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50'}`}>
        <h3 className="font-bold text-lg flex items-center gap-2 text-amber-900 mb-4">
          <AlertTriangle className="w-5 h-5" />
          Interactions signalées par la fiche du médicament ({interactions.length})
        </h3>
        
        <div className="space-y-3">
          {Object.entries(groupedBySeverity)
            .sort((a, b) => {
              const order = { CONTRAINDICATED: 0, MAJOR: 1, MODERATE: 2, MINOR: 3 };
              return order[a[0]] - order[b[0]];
            })
            .map(([severity, inters]) => {
              const config = SEVERITY_CONFIG[severity];
              const Icon = config.icon;
              
              return (
                <div key={severity}>
                  {inters.map((interaction, idx) => (
                    <Alert key={idx} className={`${config.color} border-2 mb-2`}>
                      <Icon className="w-5 h-5" />
                      <AlertDescription>
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <div className="flex-1">
                            <div className="font-bold text-base mb-1">
                              {interaction.drug1} ↔ {interaction.drug2}
                            </div>
                            <div className="flex gap-2 mt-1">
                              <Badge className={config.badgeColor}>
                                {config.label}
                              </Badge>
                            </div>
                          </div>
                        </div>
                        <p className="text-sm mt-2">{interaction.description}</p>
                        {interaction.recommendation && (
                          <div className="mt-2 p-2 bg-white/50 rounded border">
                            <p className="text-sm font-semibold">Recommandation:</p>
                            <p className="text-sm">{interaction.recommendation}</p>
                          </div>
                        )}
                      </AlertDescription>
                    </Alert>
                  ))}
                </div>
              );
            })}
        </div>
      </Card>
      )}

      {aiAnalysis && (
        <Card className="p-4 border-2 border-purple-300 bg-purple-50">
          <h3 className="font-bold text-lg mb-3 flex items-center gap-2 text-purple-900">
            <Brain className="w-5 h-5" />
            Analyse proposée par une IA
          </h3>
          <div className="mb-3"><AiContentNotice /></div>

          <div className="space-y-3">
            <div className={`p-3 rounded-lg ${
              aiAnalysis.risk_level === 'CRITICAL' ? 'bg-red-100 border-2 border-red-300' :
              aiAnalysis.risk_level === 'HIGH' ? 'bg-orange-100 border-2 border-orange-300' :
              aiAnalysis.risk_level === 'MODERATE' ? 'bg-yellow-100 border-2 border-yellow-300' :
              'bg-slate-100 border-2 border-slate-300'
            }`}>
              <p className="font-semibold text-sm mb-1">Niveau de risque estimé : {RISK_LABELS[aiAnalysis.risk_level] || 'non précisé'}</p>
              <p className="text-sm">{aiAnalysis.summary}</p>
            </div>

            {aiAnalysis.interactions?.length > 0 && (
              <div>
                <p className="font-semibold text-sm mb-2">Interactions détectées par l'IA:</p>
                <div className="space-y-2">
                  {aiAnalysis.interactions.map((int, idx) => (
                    <div key={idx} className="p-2 bg-white rounded border text-sm">
                      <p className="font-semibold">{int.drugs}</p>
                      <p className="text-slate-600 mt-1">Risque : {int.risk}</p>
                      <p className="mt-1">{int.explanation}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {aiAnalysis.monitoring_recommendations?.length > 0 && (
              <div>
                <p className="font-semibold text-sm mb-2 flex items-center gap-1">
                  <Stethoscope className="w-4 h-4" />
                  Surveillance recommandée:
                </p>
                <ul className="space-y-1">
                  {aiAnalysis.monitoring_recommendations.map((rec, idx) => (
                    <li key={idx} className="text-sm flex items-start gap-2">
                      <span className="text-purple-600">•</span>
                      {rec}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {aiAnalysis.optimization_suggestions?.length > 0 && (
              <div>
                <p className="font-semibold text-sm mb-2">Suggestions d'optimisation:</p>
                <ul className="space-y-1">
                  {aiAnalysis.optimization_suggestions.map((sug, idx) => (
                    <li key={idx} className="text-sm flex items-start gap-2">
                      <span className="text-purple-600">•</span>
                      {sug}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}