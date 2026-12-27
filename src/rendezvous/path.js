/** Page publique où un patient prend rendez-vous. Chargée à part, comme le questionnaire : aucun code du dossier médical. */
const BOOKING_PATH = '/rendez-vous';
const CANCEL = 'annuler';

export const isBookingPage = (pathname) => /^\/rendez-vous(\/|$)/i.test(pathname);

/** Ce que demande l'adresse : annuler, ou réserver chez le médecin que désigne ce code. */
export const bookingRoute = (pathname) => {
  const word = pathname.toLowerCase().split('/')[2] || '';
  return word === CANCEL ? { isCancel: true, code: '' } : { isCancel: false, code: word };
};

/** Lien d'annulation. Après « # », le code reste dans le navigateur : il n'arrive dans aucun journal de serveur. */
export const cancelAddress = (origin, cancelCode) => `${origin}${BOOKING_PATH}/${CANCEL}#${cancelCode}`;

/** 256 bits tirés au hasard : ne se devine pas. */
export const newCancelCode = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
