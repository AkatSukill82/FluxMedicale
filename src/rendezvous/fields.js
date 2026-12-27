/** Coordonnées demandées. Mêmes formes que base44/shared/booking.ts, qui décide ; un essai vérifie qu'elles concordent. */
export const RE_NAME = /^[\p{L}\p{M}\s'’-]{1,60}$/u;
export const RE_PHONE = /^[+0-9][0-9\s./-]{7,19}$/;
export const MAX_REASON = 300;

/** `missing` : clé de TEXTS à montrer si le champ est vide ou illisible. */
export const FIELDS = [
  { id: 'patient_prenom', label: 'firstName', missing: 'firstNameMissing', pattern: RE_NAME, autoComplete: 'given-name', maxLength: 60 },
  { id: 'patient_nom', label: 'lastName', missing: 'lastNameMissing', pattern: RE_NAME, autoComplete: 'family-name', maxLength: 60 },
  { id: 'patient_telephone', label: 'phone', missing: 'phoneMissing', pattern: RE_PHONE, autoComplete: 'tel', maxLength: 20, type: 'tel' },
];
