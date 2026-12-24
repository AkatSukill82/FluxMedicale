import { QUESTIONNAIRES } from '../../data/questionnaires.js';

export const timeOf = (date) => new Date(date).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });

/** Titre d'un questionnaire, tel que le cabinet le connaît. */
export const kindLabel = (kind) => QUESTIONNAIRES[kind]?.label || 'Questionnaire';

/** Réponses dans l'ordre reçu, avec la question et le choix écrits en français. */
export const readableAnswers = ({ kind, answers }) => (answers || []).map(({ id, value }) => {
  const question = QUESTIONNAIRES[kind]?.questions.find((q) => q.id === id);
  return { id, label: question?.label || id, value: question?.choices?.find((choice) => choice.id === value)?.label || value };
});

/** Questions laissées vides : une absence de réponse n'est pas un « non ». */
export const unanswered = ({ kind, answers }) => (QUESTIONNAIRES[kind]?.questions || [])
  .filter(({ id }) => !(answers || []).some((answer) => answer.id === id)).map(({ label }) => label);

/** Où en est un questionnaire, sans rien dire des réponses. */
export const describeStatus = ({ status, blocked, submitted_at }) => {
  if (status === 'rempli') return `Questionnaire rempli à ${timeOf(submitted_at)}`;
  return blocked ? 'Questionnaire : code bloqué' : 'Questionnaire en attente';
};

const when = (date) => new Date(date).toLocaleString('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Première ligne du texte repris. Elle sert aussi à voir qu'il l'a déjà été. */
export const noteHeading = ({ submitted_at }) => `Déclaré par le patient le ${when(submitted_at)}, à vérifier :`;

/** Texte à ajouter à l'anamnèse. */
export const noteText = (questionnaire) => [
  noteHeading(questionnaire),
  ...readableAnswers(questionnaire).map(({ label, value }) => `${label} : ${value}`),
].join('\n');
