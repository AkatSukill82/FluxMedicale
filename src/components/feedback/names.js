/** « Van den Berghe », « VAN-DEN-BERGHE » et « van den berghe » donnent la même clé. */
const keyOf = (name) => String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim();
const MAX_WORDS = 4;

/** Un à quatre mots qui se suivent, dont un avec une majuscule : ce qui peut être un nom de famille. */
export function possibleNames(text) {
  const words = String(text ?? '').normalize('NFC').match(/\p{L}+/gu) || [];
  const names = new Set();
  words.forEach((_, start) => {
    for (let end = start + 1; end <= Math.min(start + MAX_WORDS, words.length); end += 1) {
      const group = words.slice(start, end);
      if (group.some((word) => /\p{Lu}/u.test(word))) names.add(keyOf(group.join(' ')));
    }
  });
  return names;
}

/** Patients dont le nom de famille est écrit avec une majuscule. « Un petit bouton » n'est pas M. Petit. */
export const patientsNamed = (names, patients) =>
  patients.filter((patient) => (patient.name || []).some(({ family } = {}) => keyOf(family).length > 1 && names.has(keyOf(family))));

/** Remplace les mots à majuscule, sauf en début de phrase. */
export const maskCapitals = (text) => String(text ?? '').replace(/(?<=[\p{L}\p{N},;:)][ \u00a0]+)\p{Lu}[\p{L}'’-]+/gu, '[nom]');
