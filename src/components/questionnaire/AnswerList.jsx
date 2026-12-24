import React, { useEffect } from 'react';
import { LANGUAGES } from '@/data/questionnaires';
import { LANG } from '@/i18n/language';
import { recordAudit } from '@/lib/auditLog';
import { readableAnswers, unanswered } from './answers';

/** Réponses du patient, telles quelles. Les afficher note l'accès au journal. */
export default function AnswerList({ questionnaire }) {
  const { id, patient_id: patientId, language } = questionnaire;
  useEffect(() => {
    recordAudit({
      action: 'VIEW_VISIT_QUESTIONNAIRE', target_entity: 'VisitQuestionnaire', target_id: id,
      patient_id: patientId, access_action: 'VIEW', resource_type: 'Questionnaire du patient', resource_id: id,
    });
  }, [id, patientId]);

  const empty = unanswered(questionnaire);
  return (
    <div className="space-y-2">
      <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-[11.5rem_minmax(0,1fr)]">
        {readableAnswers(questionnaire).map((answer) => (
          <React.Fragment key={answer.id}>
            <dt className="text-muted-foreground max-sm:mt-1">{answer.label}</dt>
            <dd lang={language} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{answer.value}</dd>
          </React.Fragment>
        ))}
      </dl>
      {empty.length > 0 && <p className="text-sm text-muted-foreground">Sans réponse : {empty.join(', ')}.</p>}
      {language !== LANG && <p className="text-sm text-muted-foreground">Le patient a répondu {LANGUAGES.find(({ id: code }) => code === language)?.label}.</p>}
    </div>
  );
}
