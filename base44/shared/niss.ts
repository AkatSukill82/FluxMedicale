/** Ne garde que les chiffres : le NISS circule en 85.01.15-123.45 ou brut. */
export const normalizeNiss = (value: unknown): string => String(value || '').replace(/\D/g, '');

/** Contrôle de validité du NISS belge (modulo 97, avec bascule après 2000). */
export function isValidNiss(niss: string): boolean {
  if (!/^\d{11}$/.test(niss)) return false;
  const base = Number(niss.slice(0, 9));
  const check = Number(niss.slice(9, 11));
  return (97 - (base % 97)) === check
    || (97 - ((2_000_000_000 + base) % 97)) === check;
}

/** Les deux façons dont un numéro est écrit dans une fiche : sans signe, ou 85.01.15-123.45. */
export const writtenNiss = (niss: string): string[] =>
  [niss, `${niss.slice(0, 2)}.${niss.slice(2, 4)}.${niss.slice(4, 6)}-${niss.slice(6, 9)}.${niss.slice(9)}`];

// deno-lint-ignore no-explicit-any
export function matchesNiss(patient: Record<string, any>, niss: string): boolean {
  return (patient.identifier || []).some(
    (id: Record<string, string>) =>
      /ssin/i.test(id?.system || '') && normalizeNiss(id.value) === niss,
  );
}
