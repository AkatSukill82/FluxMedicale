import React, { useState } from 'react';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import AnswerList from './AnswerList';
import { kindLabel } from './answers';
import { useAnswers } from './useQuestionnaires';

/** Questionnaires déjà remplis, dans le dossier. Aucun : rien à l'écran. */
export default function QuestionnaireList({ patientId }) {
  const [openId, setOpenId] = useState(null);
  const { data = [], isError, refetch } = useAnswers(patientId);

  if (isError) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-3 text-orange-900">
        Les questionnaires du patient n&apos;ont pas pu être lus. <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </p>
    );
  }
  if (!data.length) return null;
  return (
    <section className="space-y-2.5 pt-2">
      <h2 className="text-lg font-semibold">Questionnaires du patient</h2>
      {data.map((questionnaire) => {
        const isOpen = openId === questionnaire.id;
        return (
          <Card key={questionnaire.id}>
            <button
              type="button" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : questionnaire.id)}
              className="flex w-full items-center gap-3 rounded-[inherit] px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{kindLabel(questionnaire.kind)}</span>
                <span className="block text-sm text-muted-foreground">Rempli le {format(new Date(questionnaire.submitted_at), 'd MMMM yyyy, HH:mm', { locale: dateLocale })}</span>
              </span>
              <ChevronDown className={cn('h-5 w-5 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
            </button>
            {isOpen && (
              <div className="space-y-2 px-4 pb-4 pt-1">
                <p className="text-sm text-muted-foreground">Réponses déclarées par le patient, à vérifier</p>
                <AnswerList questionnaire={questionnaire} />
              </div>
            )}
          </Card>
        );
      })}
    </section>
  );
}
