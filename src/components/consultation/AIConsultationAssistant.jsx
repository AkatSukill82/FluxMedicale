import React, { useState } from 'react';
import { differenceInYears } from 'date-fns';
import { AlertTriangle, Loader2, Plus, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { AiContentNotice, AiGate } from '@/components/ai/AiGate';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { askAi, IN_LANGUAGE } from '@/lib/ai';
import { findSpecialty } from '../../data/specialites';
import { describeAllergies, getDrugName, toDate } from '../prescriptions/drugSafety';

const SCHEMA = {
  type: 'object',
  properties: {
    anamnese: { type: 'string' },
    diagnostic: { type: 'string' },
    traitement: { type: 'string' },
    points_a_verifier: { type: 'array', items: { type: 'string' } },
    signes_d_alerte: { type: 'array', items: { type: 'string' } },
  },
  required: ['anamnese', 'diagnostic', 'traitement', 'points_a_verifier', 'signes_d_alerte'],
};

/** Rubriques reprises dans la note. L'examen clinique n'y est pas : seul le médecin sait ce qu'il a constaté. */
const SECTIONS = [
  ['anamnese', 'Anamnèse mise en forme'],
  ['diagnostic', 'Hypothèses à discuter'],
  ['traitement', 'Conseils à envisager'],
];

const SEXES = { male: 'homme', female: 'femme' };

function buildPrompt({ patient, doctor, notes, currentData, vitals, safetyData }) {
  const birth = toDate(patient.birthDate);
  const specialty = findSpecialty(doctor?.specialite);
  const { label: allergies } = describeAllergies({ ...safetyData, freeText: patient.allergies });
  const treatments = safetyData.dataUnavailable
    ? 'non lus'
    : safetyData.currentMeds.map(getDrugName).join(', ') || 'non renseignés';

  return `Tu aides un médecin belge${specialty ? ` (${specialty.label.toLowerCase()})` : ''} à relire ses notes de consultation. Il décide seul.

Patient : ${birth ? `${differenceInYears(new Date(), birth)} ans` : 'âge non précisé'}, ${SEXES[patient.gender] || 'sexe non précisé'}
Allergies : ${allergies}
Traitement en cours : ${treatments}

Notes du médecin
Motif : ${currentData.motif || 'non noté'}
Anamnèse : ${currentData.anamnese || 'non notée'}
Examen clinique : ${currentData.examen_clinique || 'non noté'}
Constantes : ${vitals || 'non notées'}
Diagnostic : ${currentData.diagnostic || 'non noté'}
Autres notes : ${notes || 'aucune'}

Réponds ${IN_LANGUAGE}, en phrases courtes :
- anamnese : l'anamnèse mise en forme à partir des seules notes ci-dessus.
- diagnostic : deux ou trois hypothèses à discuter, présentées comme des hypothèses.
- traitement : conseils non médicamenteux et suivi à envisager. Aucun nom de médicament, aucune dose.
- points_a_verifier : questions à poser et éléments d'examen à rechercher, sous forme de questions.
- signes_d_alerte : signes qui doivent faire reconsulter.

Règles strictes : n'invente aucun symptôme, aucun résultat d'examen, aucune mesure, aucun antécédent. Ce qui n'est pas
noté n'a pas été constaté : ne l'écris pas comme normal ni comme absent. « Non renseigné » ne veut pas dire « aucun ».
Si les notes ne suffisent pas pour une rubrique, laisse-la vide.`;
}

/**
 * Relecture des notes par l'IA. Chaque rubrique est une proposition, ajoutée à la
 * suite de la saisie sur demande du médecin (voir onApply), jamais toutes à la fois.
 *
 * @param {string} vitals  constantes notées, en texte
 * @param {object} safetyData  allergies et traitement en cours (usePrescriptionSafety)
 */
export default function AIConsultationAssistant({ isOpen, onClose, patient, doctor, currentData, vitals, safetyData, onApply }) {
  const [notes, setNotes] = useState('');
  const [proposal, setProposal] = useState(null);
  const [applied, setApplied] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const hasNotes = [notes, currentData.motif, currentData.anamnese].some((text) => text?.trim());

  const generate = async () => {
    setIsGenerating(true);
    setProposal(null);
    setApplied([]);
    try {
      setProposal(await askAi({
        purpose: 'relecture de consultation',
        patient,
        prompt: buildPrompt({ patient, doctor, notes, currentData, vitals, safetyData }),
        schema: SCHEMA,
      }));
    } catch (error) {
      console.error('IA de consultation :', error?.message);
      toast.error(error.name === 'AiDisabledError' ? error.message : "L'IA n'a pas répondu. Vos notes sont inchangées.");
    } finally {
      setIsGenerating(false);
    }
  };

  const apply = (field) => {
    onApply(field, proposal[field].trim());
    setApplied((done) => [...done, field]);
    toast.success('Ajouté à la suite de vos notes, à relire');
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Sparkles className="h-6 w-6 text-primary" /> Relire mes notes avec l&apos;IA
          </DialogTitle>
          <DialogDescription>
            Vos notes, l&apos;âge, le sexe, les allergies et le traitement sont envoyés. Le nom noté dans la fiche est retiré ; évitez d&apos;écrire un surnom.
          </DialogDescription>
        </DialogHeader>

        <AiGate feature="ai_text_enabled">
          <div className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="ia-notes" className="text-base font-semibold">Ajouter une précision pour l&apos;IA (facultatif)</Label>
              <Textarea
                id="ia-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contexte, plainte, question à vous poser"
                className="min-h-24 text-base"
              />
              {!hasNotes && <p className="text-sm text-muted-foreground">Notez d&apos;abord un motif ou une anamnèse.</p>}
            </div>

            <Button size="lg" onClick={generate} disabled={isGenerating || !hasNotes} className="w-full sm:w-auto">
              {isGenerating ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {isGenerating ? 'Lecture en cours' : proposal ? 'Relancer' : 'Demander une proposition'}
            </Button>

            {proposal && (
              <div className="space-y-4 border-t pt-4">
                <AiContentNotice />

                <ProposalList title="Signes d'alerte à garder en tête" items={proposal.signes_d_alerte} alert />
                <ProposalList title="Points à vérifier avec le patient" items={proposal.points_a_verifier} />

                {SECTIONS.filter(([field]) => proposal[field]?.trim()).map(([field, title]) => (
                  <section key={field} className="space-y-3 rounded-2xl bg-secondary p-4">
                    <h4 className="font-bold">{title}</h4>
                    <p className="whitespace-pre-wrap break-words">{proposal[field]}</p>
                    <Button variant="outline" onClick={() => apply(field)} disabled={applied.includes(field)}>
                      <Plus /> {applied.includes(field) ? 'Ajouté' : 'Ajouter à mes notes'}
                    </Button>
                  </section>
                ))}
              </div>
            )}
          </div>
        </AiGate>
      </DialogContent>
    </Dialog>
  );
}

function ProposalList({ title, items, alert = false }) {
  if (!items?.length) return null;
  return (
    <section className={`rounded-2xl p-4 ${alert ? 'bg-orange-50 text-orange-950' : 'bg-secondary'}`}>
      <h4 className="mb-1 flex items-center gap-2 font-bold">
        {alert && <AlertTriangle className="h-5 w-5 shrink-0" />} {title}
      </h4>
      <ul className="list-disc space-y-1 pl-5">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </section>
  );
}
