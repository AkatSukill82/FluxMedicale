/** Page donnée au patient. Chargée à part, comme la connexion : aucun code du dossier médical. */
export const QUESTIONNAIRE_PATH = '/questionnaire';

export const isQuestionnairePage = (pathname) => pathname.toLowerCase().replace(/\/+$/, '') === QUESTIONNAIRE_PATH;
