import { format } from 'date-fns';
import { QUESTIONNAIRES } from '../../data/questionnaires.js';
import { COLON } from '../../i18n/language.js';
import { tr } from '../../i18n/translate.js';

export const timeOf = (date) => format(new Date(date), 'HH:mm');

/** Titre d'un questionnaire, tel que le cabinet le connaît. */
export const kindLabel = (kind) => QUESTIONNAIRES[kind]?.label || 'Questionnaire';

/** Réponses dans l'ordre reçu, avec la question et le choix écrits dans la langue du cabinet. */
export const readableAnswers = ({ kind, answers }) => (answers || []).map(({ id, value }) => {
  const question = QUESTIONNAIRES[kind]?.questions.find((q) => q.id === id);
  const choice = question?.choices?.find((known) => known.id === value);
  return { id, label: tr(question?.label || id), value: choice ? tr(choice.label) : value };
});

/** Questions laissées vides : une absence de réponse n'est pas un « non ». */
export const unanswered = ({ kind, answers }) => (QUESTIONNAIRES[kind]?.questions || [])
  .filter(({ id }) => !(answers || []).some((answer) => answer.id === id)).map(({ label }) => tr(label));

/** Où en est un questionnaire, sans rien dire des réponses. */
export const describeStatus = ({ status, blocked, submitted_at }) => {
  if (status === 'rempli') return `Questionnaire rempli à ${timeOf(submitted_at)}`;
  return blocked ? 'Questionnaire : code bloqué' : 'Questionnaire en attente';
};

const when = (date) => format(new Date(date), 'dd/MM/yyyy HH:mm');

/** Texte à ajouter à l'anamnèse. */
export const noteText = (questionnaire) => [
  tr(`Déclaré par le patient le ${when(questionnaire.submitted_at)}, à vérifier :`),
  ...readableAnswers(questionnaire).map(({ label, value }) => `${label}${COLON}${value}`),
].join('\n');

/** Ces réponses sont-elles déjà dans l'anamnèse ? L'heure d'envoi le dit, dans toutes les langues. */
export const isReusedIn = (anamnesis, { submitted_at }) => anamnesis.includes(when(submitted_at));
