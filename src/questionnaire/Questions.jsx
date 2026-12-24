import React, { useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { QUESTIONNAIRES } from '@/data/questionnaires';
import { cn } from '@/lib/utils';
import { callServer } from './send';

const SHORT = 200;

export const Problem = ({ children }) => (children
  ? <p role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-lg font-medium text-red-800">{children}</p> : null);

/** Une question par bloc, en gros caractères. Un choix se retire en le touchant à nouveau. */
function Question({ question, language, texts, value, onChange, isMissing }) {
  const [title, example] = question[language];
  const id = `q-${question.id}`;
  const notes = [
    question.required && texts.required,
    example,
    value.length >= question.max && texts.full,
    isMissing && texts.answerFirst,
  ].filter(Boolean);
  const noteId = notes.length ? `${id}-note` : undefined;
  const heading = <span className="text-xl font-semibold sm:text-2xl">{title}</span>;
  const note = notes.length > 0 && (
    <p id={noteId} className="mb-3 mt-1 text-lg text-muted-foreground">
      {notes.map((text) => <span key={text} className={cn('block', text === texts.answerFirst && 'font-medium text-red-700')}>{text}</span>)}
    </p>
  );

  if (question.choices) {
    return (
      <fieldset id={id}>
        <legend>{heading}</legend>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {question.choices.map((choice) => (
            <button
              key={choice.id} type="button" aria-pressed={value === choice.id} onClick={() => onChange(value === choice.id ? '' : choice.id)}
              className={cn('min-h-16 rounded-2xl border border-input bg-card px-5 text-left text-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', value === choice.id && 'border-primary bg-primary font-semibold text-primary-foreground')}
            >{choice[language]}</button>
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="block">{heading}</label>
      {note || <div className="h-3" />}
      <Textarea
        id={id} value={value} onChange={(event) => onChange(event.target.value)} maxLength={question.max} rows={question.max > SHORT ? 3 : 1}
        // Un correcteur ou une saisie automatique du navigateur garderait ou enverrait ailleurs ce qui est écrit.
        autoComplete="off" spellCheck={false} aria-invalid={isMissing || undefined} aria-describedby={noteId}
        className={cn('min-h-16 resize-none rounded-2xl px-5 py-4 text-xl leading-snug [field-sizing:content]', question.max > SHORT && 'min-h-28')}
      />
    </div>
  );
}

/**
 * Les questions et l'envoi. Les réponses restent à l'écran tant que le serveur n'a pas confirmé :
 * le même envoi répété porte la même référence et n'est enregistré qu'une fois.
 */
export default function Questions({ session, language, texts, onSent }) {
  const { questions, ...questionnaire } = QUESTIONNAIRES[session.kind];
  const [answers, setAnswers] = useState({});
  const [missing, setMissing] = useState(null); // identifiant de la question à remplir
  const [problem, setProblem] = useState(null); // clé de TEXTS
  const [isSending, setIsSending] = useState(false);
  const form = useRef(null);

  const answer = (id) => (value) => {
    setAnswers((current) => ({ ...current, [id]: value }));
    setMissing((current) => (current === id ? null : current));
    setProblem((current) => (current === 'answerOne' ? null : current));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (isSending) return;
    const given = Object.fromEntries(Object.entries(answers).map(([id, value]) => [id, value.trim()]).filter(([, value]) => value));
    const empty = questions.find(({ id, required }) => required && !given[id]);
    setMissing(empty?.id || null);
    setProblem(null);
    if (empty) {
      const field = form.current.querySelector(`#q-${empty.id}`);
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: 'center' });
      return;
    }
    if (!Object.keys(given).length) {
      setProblem('answerOne');
      return;
    }
    setIsSending(true);
    try {
      const result = await callServer({
        action: 'submit', code: session.code, birth_date: session.birthDate, ref: session.ref, language, answers: given,
      });
      if (result?.success !== true) throw new Error('Réponse inattendue');
      onSent();
    } catch (error) {
      setIsSending(false);
      setProblem(error.status === 403 ? 'tooLate' : 'notSent');
    }
  };

  return (
    <form ref={form} onSubmit={submit} noValidate autoComplete="off" className="space-y-9">
      <div className="space-y-4">
        <h1 className="text-3xl font-semibold">{questionnaire[language]}</h1>
        <p className="rounded-2xl bg-orange-100 px-5 py-4 text-xl font-semibold text-orange-950">{texts.urgent}</p>
        <div className="space-y-2 rounded-2xl bg-secondary px-5 py-4 text-lg">
          <p>{texts.use}</p>
          <p className="text-muted-foreground">{session.practice && `${texts.responsible(session.practice)} `}{texts.rights}</p>
        </div>
        <p className="text-xl">{texts.optional}</p>
      </div>
      {questions.map((question) => (
        <Question
          key={question.id} question={question} language={language} texts={texts}
          value={answers[question.id] || ''} onChange={answer(question.id)} isMissing={missing === question.id}
        />
      ))}
      <div className="space-y-4">
        <Problem>{problem && texts[problem]}</Problem>
        <Button type="submit" className="h-16 w-full rounded-2xl text-xl" disabled={isSending} aria-busy={isSending}>
          {isSending && <Loader2 className="animate-spin" />} {isSending ? texts.sending : texts.send}
        </Button>
      </div>
    </form>
  );
}
