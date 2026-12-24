import React from 'react';
import { format } from 'date-fns';
import { Check, ClipboardList, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AnswerList from './AnswerList';
import { noteHeading, noteText, timeOf } from './answers';
import { useAnswers } from './useQuestionnaires';

function FilledCard({ questionnaire, anamnesis, onReuse }) {
  const isReused = anamnesis.includes(noteHeading(questionnaire));
  const titleId = `questionnaire-${questionnaire.id}`;
  return (
    <section aria-labelledby={titleId} className="space-y-3 rounded-2xl bg-secondary p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h3 id={titleId} className="flex items-center gap-2 font-semibold">
            <ClipboardList className="h-5 w-5 shrink-0" /> Questionnaire du patient, rempli à {timeOf(questionnaire.submitted_at)}
          </h3>
          <p className="text-sm text-muted-foreground">Réponses déclarées par le patient, à vérifier</p>
        </div>
        <Button variant="outline" disabled={isReused} onClick={() => onReuse(noteText(questionnaire))}>
          {isReused ? <><Check /> Repris dans l&apos;anamnèse</> : <><Plus /> Reprendre dans l&apos;anamnèse</>}
        </Button>
      </div>
      <AnswerList questionnaire={questionnaire} />
    </section>
  );
}

/**
 * Questionnaires remplis le jour de la consultation. Rien à lire : rien à l'écran.
 *
 * @param {string} day        jour de la consultation, `yyyy-MM-dd`
 * @param {string} anamnesis  texte actuel de l'anamnèse
 * @param {(text: string) => void} onReuse  ajoute un texte à la suite de l'anamnèse
 */
export default function QuestionnaireCard({ patientId, day, anamnesis = '', onReuse }) {
  const ofDay = (list = []) => list.filter(({ submitted_at }) => format(new Date(submitted_at), 'yyyy-MM-dd') === day);
  const { data, isError, refetch } = useAnswers(patientId, {
    // Le patient peut envoyer ses réponses alors que la consultation est déjà ouverte.
    refetchInterval: (query) => (ofDay(query.state.data).length ? false : 60_000),
  });
  if (isError && !data) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-orange-50 px-4 py-2 text-orange-950">
        Le questionnaire du patient n&apos;a pas pu être lu. <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </p>
    );
  }
  return ofDay(data).map((questionnaire) => (
    <FilledCard key={questionnaire.id} questionnaire={questionnaire} anamnesis={anamnesis} onReuse={onReuse} />
  ));
}
