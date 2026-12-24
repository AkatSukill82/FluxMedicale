const BY_STATUS = {
  400: 'Une information manque ou n\'est pas correcte.',
  401: 'Votre session a expiré. Reconnectez-vous.',
  403: 'Vous n\'avez pas accès à cette action.',
  404: 'Cet élément n\'existe plus. Rechargez la page.',
  409: 'Quelqu\'un l\'a modifié entre-temps. Rechargez la page.',
  413: 'Le fichier est trop lourd.',
  422: 'Une information manque ou n\'est pas correcte.',
  429: 'Trop de demandes à la fois. Attendez une minute, puis réessayez.',
};
const SERVER = 'Le serveur a un souci, ce n\'est pas vous. Réessayez dans un instant.';
const CODE_ERRORS = ['TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'InternalError'];
/** Erreur née dans le navigateur ou dans le code : son texte est technique, souvent en anglais. */
const isTechnical = (error) => CODE_ERRORS.includes(error.name)
  || (typeof DOMException !== 'undefined' && error instanceof DOMException);

/** Statut HTTP d'une erreur, `undefined` si le serveur n'a pas répondu ou si l'erreur vient de l'app. */
export const statusOf = (error) => error?.status ?? error?.response?.status;

/** La demande est partie, mais aucune réponse n'est revenue : on ne sait pas si elle a abouti. */
export const isUnanswered = (error) => !statusOf(error) && (error?.name === 'Base44Error' || error?.name === 'AxiosError' || Boolean(error?.isAxiosError));

/**
 * Ce qui s'est passé, en une phrase qu'un médecin comprend.
 *
 * Une phrase écrite par l'app ou par ses fonctions serveur passe telle quelle ; le
 * vocabulaire technique, souvent en anglais, est remplacé.
 */
export function plainError(error) {
  const status = statusOf(error);
  const said = error?.response?.data?.error ?? error?.data?.error;
  if (status === 401) return BY_STATUS[401];
  if (typeof said === 'string' && said.trim()) return said;
  if (status) return BY_STATUS[status] || SERVER;
  if (isUnanswered(error)) {
    return globalThis.navigator?.onLine === false
      ? 'Pas de connexion internet. Réessayez dès qu\'elle revient.'
      : 'La connexion a été coupée. Réessayez.';
  }
  if (!error?.message || isTechnical(error)) return 'L\'application a eu un souci. Réessayez ; s\'il revient, touchez « Feedback ».';
  return error.message;
}
