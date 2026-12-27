import { isValidNiss, matchesNiss, normalizeNiss, writtenNiss } from './niss.ts';
import { findAmong } from './records.ts';

/**
 * Retrouve le patient désigné par le titre d'un rendez-vous venu d'un autre agenda.
 *
 * Relié d'office seulement si le titre ne peut désigner personne d'autre : un numéro national valide, ou
 * nom, prénom et date de naissance. Un nom seul ne suffit pas, à cause des homonymes.
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Mots sans majuscules, accents ni signes : « Léa d'Hondt » donne « lea », « d », « hondt ». */
export const wordsOf = (text: unknown): string[] =>
  String(text ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const says = (title: string, name: unknown): boolean => {
  const [words, wanted] = [wordsOf(title), wordsOf(name)];
  return wanted.length > 0 && wanted.every((word) => words.includes(word));
};

const nissIn = (title: string): string | undefined =>
  (title.match(/(?<!\d)\d{2}[ .]?\d{2}[ .]?\d{2}[ -]?\d{3}[ .]?\d{2}(?!\d)/g) || []).map(normalizeNiss).find(isValidNiss);

function birthDateIn(title: string): string | undefined {
  const [, day, month, year] = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/.exec(title) || [];
  return year && `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** Ce titre parle-t-il de ce patient, par son nom de famille ou son numéro ? */
export function isAbout(title: string, patient: Row): boolean {
  const niss = nissIn(title);
  return (!!niss && matchesNiss(patient, niss)) || (patient.name || []).some((name: Row) => says(title, name?.family));
}

/**
 * Patient de chaque titre, quand il n'y en a qu'un possible.
 *
 * @param shared  requête qui ne trouve que les patients partagés dans ce cabinet : ni ceux d'ailleurs,
 *   ni ceux qui refusent le partage
 */
export async function findPatients(db: Row, shared: Row, titles: string[]): Promise<Map<string, string>> {
  const clues = [...new Set(titles)].map((title) => ({ title, niss: nissIn(title), birthDate: birthDateIn(title) }));
  const byNiss = await findAmong(db.Patient, 'identifier.value', clues.flatMap(({ niss }) => (niss ? writtenNiss(niss) : [])), shared);
  const byBirth = await findAmong(db.Patient, 'birthDate', clues.flatMap(({ birthDate }) => birthDate || []), shared);

  const result = new Map<string, string>();
  for (const { title, niss, birthDate } of clues) {
    const candidates = new Set((niss ? byNiss.filter((patient) => matchesNiss(patient, niss))
      : byBirth.filter((patient) => patient.birthDate === birthDate
        && patient.name?.some((name: Row) => says(title, name?.family) && says(title, name?.given?.[0])))).map(({ id }) => id));
    if (candidates.size === 1) result.set(title, [...candidates][0]);
  }
  return result;
}
