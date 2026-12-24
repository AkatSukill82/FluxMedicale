import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sparkles,
  TrendingUp,
  Target,
  Loader2,
  Lightbulb,
  ListChecks,
  Plus
} from 'lucide-react';
import { toast } from 'sonner';
import { differenceInDays, subDays } from 'date-fns';
import { AiContentNotice, AiGate } from '@/components/ai/AiGate';
import { askAi, IN_LANGUAGE, isAiRefusal } from '@/lib/ai';

const list = (values) => (Array.isArray(values) ? values : []);

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    progress_summary: { type: 'string' },
    points_to_check: { type: 'array', items: { type: 'string' } },
    adherence_ideas: { type: 'array', items: { type: 'string' } },
    suggested_objectives: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, rationale: { type: 'string' } }
      }
    }
  },
  required: ['progress_summary']
};

// Calculer tendance humeur
const calculateMoodTrend = (entries) => {
  const moodValues = { excellent: 5, bien: 4, moyen: 3, difficile: 2, tres_difficile: 1 };
  // Du plus ancien au plus récent (les mesures arrivent dans l'ordre inverse)
  const moodsWithValue = entries.filter(e => e.mood)
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map(e => moodValues[e.mood] || 3);
  if (moodsWithValue.length < 2) return 'non mesurée';

  const firstHalf = moodsWithValue.slice(0, Math.floor(moodsWithValue.length / 2));
  const secondHalf = moodsWithValue.slice(Math.floor(moodsWithValue.length / 2));
  const avgFirst = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
  const avgSecond = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;

  if (avgSecond > avgFirst + 0.5) return 'en amélioration';
  if (avgSecond < avgFirst - 0.5) return 'en baisse';
  return 'stable';
};

// Chiffres du dossier, calculés ici : l'IA les reçoit, elle ne les produit pas
const statsOf = (plan, progressEntries) => {
  const recentEntries = progressEntries.filter(e => new Date(e.date) >= subDays(new Date(), 30));
  // Une mesure sans score n'est pas une adhérence de 0 %
  const adherenceScores = recentEntries.map(e => e.adherence_score).filter(s => typeof s === 'number');
  return {
    adherence: adherenceScores.length > 0
      ? `${Math.round(adherenceScores.reduce((sum, s) => sum + s, 0) / adherenceScores.length)} %`
      : 'non mesurée',
    mood: calculateMoodTrend(recentEntries),
    completedSteps: list(plan.steps).filter(s => s.status === 'termine').length,
    totalSteps: list(plan.steps).length,
    days: differenceInDays(new Date(), new Date(plan.start_date)),
    recentCount: recentEntries.length
  };
};

const buildPrompt = (plan, progressEntries, stats) => `Voici les données de suivi d'un plan de traitement. Résume-les ${IN_LANGUAGE} pour le médecin qui le suit.

Règles :
- appuie-toi seulement sur les données ci-dessous et dis ce qui manque ;
- ne pose aucun diagnostic, ne propose ni médicament, ni dose, ni changement de traitement ;
- ne donne ni pronostic, ni pourcentage de réussite, ni niveau de risque ;
- ne propose aucune valeur cible : le médecin la fixe.

À remplir :
- progress_summary : l'évolution en deux ou trois phrases ;
- points_to_check : ce que le médecin devrait vérifier, d'après les données ;
- adherence_ideas : idées pratiques pour aider à suivre le plan ;
- suggested_objectives : deux ou trois objectifs possibles (title) et la raison (rationale).

Plan : ${plan.title}
Affection suivie : ${plan.condition || 'non précisée'}
Durée : ${stats.days} jours
Progression notée : ${plan.overall_progress || 0} %

Objectifs :
${list(plan.objectives).map(o => `- ${o.title} : ${o.current_value || 'non mesuré'}, cible ${o.target_value || 'non fixée'} ${o.unit || ''} (${o.status})`).join('\n') || '- aucun'}

Étapes (${stats.completedSteps} terminées sur ${stats.totalSteps}) :
${list(plan.steps).map(s => `- ${s.title} : ${s.status}`).join('\n') || '- aucune'}

Trente derniers jours : ${stats.recentCount} mesures, adhérence ${stats.adherence}, humeur ${stats.mood}

Dernières mesures :
${progressEntries.slice(0, 10).map(e => `- ${e.date} : ${e.type}${e.numeric_value !== null && e.numeric_value !== undefined ? ` = ${e.numeric_value} ${e.unit || ''}` : ''}`).join('\n') || '- aucune'}`;

export default function AIFollowUpAssistant({ plan, progressEntries = [], onSuggestObjective }) {
  const [analysis, setAnalysis] = useState(null);
  const [targets, setTargets] = useState({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const stats = statsOf(plan, progressEntries);

  const runAnalysis = async () => {
    setIsAnalyzing(true);
    try {
      // Fiche complète : sans elle, on ne saurait pas quels noms retirer du texte
      const patient = await base44.entities.Patient.get(plan.patient_id);
      if (!patient) throw new Error('fiche illisible');
      const answer = await askAi({
        purpose: 'résumé de suivi de traitement',
        patient,
        prompt: buildPrompt(plan, progressEntries, stats),
        schema: RESPONSE_SCHEMA
      });
      if (!answer?.progress_summary?.trim()) throw new Error('réponse vide');
      setAnalysis(answer);
      setTargets({});
    } catch (error) {
      toast.error(isAiRefusal(error)
        ? error.message
        : "L'analyse n'a pas abouti. Réessayez plus tard.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <AiGate>
      <div className="space-y-4">
        <Card>
          <CardContent className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">Résumé du suivi par IA</h3>
                <p className="text-sm text-muted-foreground">
                  Le nom et les coordonnées du patient sont retirés avant l&apos;envoi.
                </p>
              </div>
              <Button onClick={runAnalysis} disabled={isAnalyzing}>
                {isAnalyzing ? <Loader2 className="animate-spin" /> : <Sparkles />}
                {analysis ? 'Refaire le résumé' : 'Résumer le suivi'}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Dossier : {stats.days} jours de traitement, {stats.completedSteps} étapes terminées sur {stats.totalSteps}, adhérence {stats.adherence}, humeur {stats.mood}.
            </p>
          </CardContent>
        </Card>

        {analysis && (
          <>
            <AiContentNotice />

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-blue-600" />
                  Évolution
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-sm">{analysis.progress_summary}</p>
              </CardContent>
            </Card>

            {list(analysis.points_to_check).length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <ListChecks className="w-5 h-5 text-orange-600" />
                    Points à vérifier
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {analysis.points_to_check.map((text, i) => <li key={i}>{text}</li>)}
                  </ul>
                </CardContent>
              </Card>
            )}

            {list(analysis.adherence_ideas).length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Lightbulb className="w-5 h-5 text-green-600" />
                    Idées pour aider à suivre le plan
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {analysis.adherence_ideas.map((text, i) => <li key={i}>{text}</li>)}
                  </ul>
                </CardContent>
              </Card>
            )}

            {list(analysis.suggested_objectives).length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Target className="w-5 h-5 text-primary" />
                    Objectifs possibles
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {analysis.suggested_objectives.map((obj, i) => (
                    <div key={i} className="space-y-3 rounded-2xl bg-sidebar p-4">
                      <div>
                        <p className="font-medium">{obj.title}</p>
                        <p className="text-sm text-muted-foreground">{obj.rationale}</p>
                      </div>
                      {onSuggestObjective && (
                        <div className="flex flex-wrap items-end gap-3">
                          <div className="min-w-[12rem] flex-1 space-y-1">
                            <Label htmlFor={`cible-${i}`}>Cible fixée par le médecin</Label>
                            <Input
                              id={`cible-${i}`}
                              value={targets[i] || ''}
                              onChange={(e) => setTargets({ ...targets, [i]: e.target.value })}
                            />
                          </div>
                          <Button
                            variant="outline"
                            onClick={() => onSuggestObjective({ title: obj.title, target_value: (targets[i] || '').trim() })}
                          >
                            <Plus />
                            Ajouter au plan
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </AiGate>
  );
}
