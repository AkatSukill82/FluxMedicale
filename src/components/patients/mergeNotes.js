/**
 * Deux personnes ont écrit dans les mêmes notes. Rien ne se perd : le texte déjà enregistré reste,
 * et les lignes que j'ai ajoutées ou changées suivent.
 *
 * @param {string} base  ce que j'avais lu avant d'écrire
 * @param {string} theirs  ce qui est enregistré maintenant
 * @param {string} mine  ce que j'ai écrit
 */
export function mergeNotes(base, theirs, mine) {
  if (theirs === base || theirs === mine) return mine;
  if (mine === base) return theirs;
  const known = new Set([...base.split('\n'), ...theirs.split('\n')].map((line) => line.trim()));
  const added = mine.split('\n').filter((line) => !known.has(line.trim()));
  return [theirs.trimEnd(), ...added].filter(Boolean).join('\n');
}
