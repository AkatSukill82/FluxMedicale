/** Page publique de rendez-vous, pour les essais. */
export const CODE = 'abcdefgh2345';
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7].map((jour) => ({ jour, debut: '08:00', fin: '18:00' }));

/** Page ouverte de ce médecin : tous les jours de 8 h à 18 h, sans délai, sauf avis contraire. */
export const bookingPage = (doctor, fields) => ({
  id: `page-${doctor.id}`, medecin_id: doctor.id, cabinet_id: doctor.cabinet_id || doctor.id, code: CODE, actif: true,
  horaires: EVERY_DAY, duree: 30, delai_minutes: 0, ...fields,
});

/** Code d'annulation, tel que la page du patient le tire au hasard. */
export const newCancelCode = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
