import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Sparkles, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { AiContentNotice, AiGate, aiMention } from '@/components/ai/AiGate';
import { askAi, IN_LANGUAGE, isAiRefusal } from '@/lib/ai';
import { recordPatientAccess } from '@/lib/auditLog';

// medicaments_actuels est un tableau JSON (MedicationManager) ou un ancien texte
// libre : concaténer du texte à du JSON rendrait la liste illisible.
const appendMedications = (current, names) => {
  let list = [];
  if (current) {
    try {
      const parsed = JSON.parse(current);
      if (Array.isArray(parsed)) list = parsed;
      else throw new Error('format texte');
    } catch {
      return `${current}, ${names.join(', ')}`;
    }
  }
  return JSON.stringify([
    ...list,
    ...names.map((name, idx) => ({
      id: `med-ia-${Date.now()}-${idx}`,
      name, dosage: '', frequency: '', startDate: '', endDate: '',
      notes: aiMention(),
      archived: false, isCustom: false, interactionCategory: ''
    }))
  ]);
};

// Les balises d'abord, puis les entités : « Andr&eacute; » doit être reconnu comme un nom à retirer.
const textOf = (html) => {
  const parsed = new DOMParser().parseFromString(String(html || '').replace(/<[^>]*>/g, ' '), 'text/html');
  return parsed.body.textContent.replace(/\s+/g, ' ').trim();
};

const STATUS_LABELS = { CONFIRME: 'confirmé', SUSPECTE: 'suspecté', ECARTE: 'écarté' };
const HISTORY_LABELS = {
  maladie_passee: 'Maladie passée',
  maladie_chronique: 'Maladie chronique',
  chirurgie: 'Chirurgie'
};

const list = (values) => (Array.isArray(values) ? values : []);

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    diagnoses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          condition: { type: 'string' },
          status: { type: 'string', enum: Object.keys(STATUS_LABELS) }
        }
      }
    },
    test_results: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          test_name: { type: 'string' },
          value: { type: 'string' },
          unit: { type: 'string' },
          reference_range: { type: 'string' }
        }
      }
    },
    recommendations: { type: 'array', items: { type: 'string' } },
    history: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          type: { type: 'string', enum: Object.keys(HISTORY_LABELS) }
        }
      }
    },
    allergies: { type: 'array', items: { type: 'string' } },
    medications: { type: 'array', items: { type: 'string' } }
  },
  required: ['summary']
};

/** Éléments que le médecin peut reprendre dans le dossier. */
const proposalsOf = (result) => [
  { key: 'summary', kind: 'summary', label: 'Résumé, gardé avec le document' },
  ...list(result.history).filter((h) => h?.title).map((h, i) => {
    const type = HISTORY_LABELS[h.type] ? h.type : 'maladie_passee';
    return { key: `history-${i}`, kind: 'history', label: `${HISTORY_LABELS[type]} : ${h.title}`, value: { title: h.title, type } };
  }),
  ...list(result.allergies).filter(Boolean).map((name, i) => (
    { key: `allergy-${i}`, kind: 'allergy', label: `Allergie : ${name}`, value: name })),
  ...list(result.medications).filter(Boolean).map((name, i) => (
    { key: `medication-${i}`, kind: 'medication', label: `Médicament en cours : ${name}`, value: name }))
];

/** Relève ce qui est écrit dans un document. Rien n'entre au dossier sans que le médecin l'ait coché. */
export default function AIDocumentAnalyzer({ document, patient, onAnalysisComplete, onClose }) {
  const queryClient = useQueryClient();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState([]);

  const analyzeDocument = async () => {
    const documentText = textOf(document.content_html);
    // Sans texte, l'IA inventerait un contenu : on refuse l'analyse
    if (!documentText) {
      toast.error('Ce document ne contient pas de texte analysable');
      return;
    }
    setIsAnalyzing(true);
    try {
      const answer = await askAi({
        purpose: 'analyse de document',
        patient,
        schema: RESPONSE_SCHEMA,
        prompt: `Relève, ${IN_LANGUAGE}, ce qui est écrit dans ce document médical.

Règles :
- ne reprends que ce qui figure dans le texte, avec les mêmes mots et les mêmes valeurs ;
- n'ajoute ni diagnostic, ni interprétation, ni dose, ni conseil venant de toi ;
- laisse une liste vide si le document n'en parle pas.

À remplir :
- summary : résumé en trois à cinq phrases ;
- diagnoses : diagnostics cités, avec leur statut selon le texte ;
- test_results : résultats d'examens cités, avec leur valeur, leur unité et la norme indiquée ;
- recommendations : suites demandées par l'auteur du document ;
- history : antécédents du patient cités dans le texte ;
- allergies : allergies du patient citées dans le texte ;
- medications : noms des médicaments que le patient prend selon le texte, sans dose.

Type de document : ${document.type || 'non précisé'}
Titre : ${document.title || 'sans titre'}

Texte :
${documentText}`
      });
      if (!answer?.summary?.trim()) throw new Error('réponse vide');
      setResult(answer);
    } catch (error) {
      toast.error(isAiRefusal(error)
        ? error.message
        : "L'analyse n'a pas abouti. Rien n'a été ajouté au dossier.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const proposals = result ? proposalsOf(result) : [];
  const toggle = (key) => setSelected((keys) => (
    keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));

  const saveSelection = async () => {
    const chosen = proposals.filter((p) => selected.includes(p.key));
    const saved = [];
    setIsSaving(true);
    try {
      for (const item of chosen.filter((p) => p.kind === 'history' || p.kind === 'allergy')) {
        const isAllergy = item.kind === 'allergy';
        await base44.entities.MedicalHistory.create({
          patient_id: patient.id,
          ...(patient.created_by && { dossier_medecin: patient.created_by }),
          type: isAllergy ? 'allergie' : item.value.type,
          title: isAllergy ? item.value : item.value.title,
          is_active: isAllergy || item.value.type === 'maladie_chronique',
          notes: aiMention()
        });
        saved.push(item.key);
      }

      const medications = chosen.filter((p) => p.kind === 'medication');
      if (medications.length > 0) {
        // Relu juste avant d'écrire : la liste a pu changer depuis l'ouverture de l'écran.
        const current = await base44.entities.Patient.get(patient.id);
        await base44.entities.Patient.update(patient.id, {
          medicaments_actuels: appendMedications(current.medicaments_actuels, medications.map((p) => p.value))
        });
        saved.push(...medications.map((p) => p.key));
      }

      if (chosen.some((p) => p.kind === 'summary')) {
        await base44.entities.Document.update(document.id, {
          ai_analysis: {
            analyzed_at: new Date().toISOString(),
            summary: `${result.summary.trim()}\n${aiMention()}`
          }
        });
        saved.push('summary');
      }

      recordPatientAccess({ patientId: patient.id, action: 'UPDATE', resourceType: 'Document', resourceId: document.id });
      toast.success('Éléments ajoutés au dossier');
      onAnalysisComplete?.(result);
      onClose?.();
    } catch (error) {
      console.error('Reprise de l\'analyse :', error);
      toast.error(saved.length > 0
        ? "Une partie seulement a été ajoutée au dossier. Les éléments restants sont encore cochés."
        : "Rien n'a été ajouté au dossier. Réessayez.");
      // Ce qui est déjà enregistré ne doit pas l'être une seconde fois.
      setSelected((keys) => keys.filter((key) => !saved.includes(key)));
    } finally {
      queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['medicalHistory', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['patient-safety', patient.id] });
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="w-6 h-6 text-primary" aria-hidden="true" />
          Analyse du document par IA
          {onClose && (
            <Button variant="ghost" className="ml-auto" onClick={onClose}>Fermer</Button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <AiGate>
          {!result ? (
            <>
              <p className="text-sm text-muted-foreground">
                Le nom, le numéro national et les coordonnées du patient sont retirés du texte avant l&apos;envoi.
              </p>
              <Button onClick={analyzeDocument} disabled={isAnalyzing} className="w-full">
                {isAnalyzing ? <Loader2 className="animate-spin" /> : <Sparkles />}
                {isAnalyzing ? 'Analyse en cours...' : 'Analyser le texte'}
              </Button>
            </>
          ) : (
            <div className="space-y-5">
              <AiContentNotice />
              <p className="whitespace-pre-line text-sm">{result.summary}</p>

              {list(result.diagnoses).length > 0 && (
                <div className="space-y-2">
                  <h5 className="font-semibold text-sm">Diagnostics cités dans le document</h5>
                  <ul className="space-y-2">
                    {result.diagnoses.map((diag, idx) => (
                      <li key={idx} className="flex flex-wrap items-center gap-2 rounded-2xl bg-blue-50 p-3 text-sm">
                        <span className="font-medium">{diag.condition}</span>
                        {STATUS_LABELS[diag.status] && <Badge variant="outline">{STATUS_LABELS[diag.status]}</Badge>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {list(result.test_results).length > 0 && (
                <div className="space-y-2">
                  <h5 className="font-semibold text-sm">Résultats cités dans le document</h5>
                  <ul className="space-y-2">
                    {result.test_results.map((test, idx) => (
                      <li key={idx} className="rounded-2xl bg-green-50 p-3 text-sm">
                        <span className="font-medium">{test.test_name}</span> : {test.value} {test.unit}
                        {test.reference_range && ` (norme indiquée : ${test.reference_range})`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {list(result.recommendations).length > 0 && (
                <div className="space-y-2">
                  <h5 className="font-semibold text-sm">Suites demandées dans le document</h5>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {result.recommendations.map((text, idx) => <li key={idx}>{text}</li>)}
                  </ul>
                </div>
              )}

              <fieldset className="space-y-1">
                <legend className="mb-1 font-semibold text-sm">À reprendre dans le dossier</legend>
                <p className="text-sm text-muted-foreground">
                  Comparez avec le document avant de cocher. Rien n&apos;est ajouté sans votre accord.
                </p>
                {proposals.map((item) => (
                  <label key={item.key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl px-2 text-sm hover:bg-accent">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0"
                      checked={selected.includes(item.key)}
                      onChange={() => toggle(item.key)}
                      disabled={isSaving}
                    />
                    {item.label}
                  </label>
                ))}
              </fieldset>

              <Button onClick={saveSelection} disabled={selected.length === 0 || isSaving} className="w-full">
                {isSaving && <Loader2 className="animate-spin" />}
                Ajouter la sélection au dossier
              </Button>
            </div>
          )}
        </AiGate>
      </CardContent>
    </Card>
  );
}
