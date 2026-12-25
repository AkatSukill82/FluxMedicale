/** Champ d'un modèle laissé à remplir, comme [temp]. La mention d'IA et [inaudible] n'en sont pas. */
const GAP = /\[(?!Proposé par une IA|Voorgesteld door een AI|Suggested by an AI|inaudible)[^\]\n]{1,60}\]/g;

export const templateGaps = (data) => [...new Set(Object.values(data).join('\n').match(GAP) || [])];

/** Premier champ à remplir après cette position : { start, end }, ou null. */
export function nextGap(text, from = 0) {
  for (const match of String(text).matchAll(GAP)) {
    if (match.index >= from) return { start: match.index, end: match.index + match[0].length };
  }
  return null;
}
