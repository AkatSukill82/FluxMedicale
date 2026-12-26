/**
 * Un texte de consultation, découpé pour se lire d'un coup d'œil. Fonctions pures : rien n'est interprété,
 * ajouté ni résumé, et chaque mot du médecin reste, dans son ordre.
 *
 * Une partie : { title, items }. Un élément :
 *  - { type: 'point', text }        une phrase courte, ou une ligne de liste ;
 *  - { type: 'fact', label, value } « Fièvre : non », « Poumons : clairs » ;
 *  - { type: 'text', text }         un paragraphe, laissé tel quel.
 */
const SHORT = 140;
const TITLE = /^(.{2,90}?)\s?:$/;
const FACT = /^(\p{L}[^:.\n]{0,44}?)\s?:\s+(\S.*)$/u;
const BULLET = /^[-•*–]\s+/;

/** Titres que la consultation écrit sur la ligne même de leur texte (consultationPayload.js), dans les trois langues. */
const INLINE_TITLE = new RegExp(`^((?:${[
  'Suivi', 'Opvolging', 'Follow-up', 'Certificat', 'Attest', 'Certificate',
  'Renvoi vers un spécialiste', 'Verwijzing naar een specialist', 'Referral to a specialist',
  'Diagnostic différentiel', 'Differentiële diagnose', 'Differential diagnosis',
  'Antécédents pertinents', 'Relevante voorgeschiedenis', 'Relevant medical history', 'Constantes', 'Parameters', 'Vital signs',
].join('|')})(?: \\([^)]*\\))?)\\s?:\\s+(\\S.*)$`);

function readFact(text) {
  const [, label, value] = FACT.exec(text) || [];
  if (!label || label.split(/\s+/).length > 7) return null;
  return { type: 'fact', label, value: /^[^.]*\.$/.test(value) ? value.slice(0, -1) : value };
}

/** Un point après une initiale ou une abréviation ne finit pas la phrase : « Dr. Dupont ». */
const ABBREVIATION = /(?:^|[\s('’])(?:\p{Lu}|[Dd]rs?|[PM]r|[Pp]rof|Mmes?|Mlle|Ste?|[Dd]hr|[Mm]evr|[Mm]w|cf|ex|env|nr|vs|resp)\.$/u;

/** Phrases d'une ligne. */
const sentencesOf = (line) => {
  const sentences = [];
  for (const piece of line.split(/(?<=[.!?])\s+(?=[\p{Lu}[])/u)) {
    const previous = sentences.at(-1);
    if (previous && ABBREVIATION.test(previous)) sentences[sentences.length - 1] = `${previous} ${piece}`;
    else sentences.push(piece);
  }
  return sentences;
};

function itemsOf(line) {
  if (BULLET.test(line)) return [{ type: 'point', text: line.replace(BULLET, '') }];
  // « PA : 130/80, FC : 70 » : seulement si chaque morceau a son nom, sinon une réponse irait au voisin.
  const listed = line.split(/,\s+/).map(readFact);
  if (listed.length > 1 && listed.every(Boolean)) return listed;
  const sentences = sentencesOf(line);
  const facts = sentences.map(readFact);
  if (facts.some(Boolean)) return sentences.map((text, index) => facts[index] || { type: 'point', text });
  return sentences.length > 1 && sentences.every((text) => text.length <= SHORT)
    ? sentences.map((text) => ({ type: 'point', text })) : [{ type: 'text', text: line }];
}

/** Des lignes courtes qui se suivent forment une liste, sauf un paragraphe coupé en pleine phrase. */
const asList = (items) => {
  const isLine = (item) => item?.type === 'text' && item.text.length <= SHORT && /^[\p{Lu}\d[]/u.test(item.text);
  return items.every((item) => item.type !== 'text' || isLine(item))
    ? items.map((item, index) => (isLine(item) && (isLine(items[index - 1]) || isLine(items[index + 1])) ? { ...item, type: 'point' } : item)) : items;
};

export function readNote(text) {
  const sections = [];
  let section = null; // ouverte jusqu'à la prochaine ligne vide
  const open = (title, isInline = false) => { section = { title, isInline, items: [] }; sections.push(section); };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    const [, title] = TITLE.exec(line) || [];
    const [, inlineTitle, rest] = INLINE_TITLE.exec(line) || [];
    if (!line) section = null;
    else if (title) open(title);
    else if (inlineTitle) { open(inlineTitle, true); section.items.push(...itemsOf(rest)); }
    else {
      const items = itemsOf(line);
      if (!section || (section.isInline && items.every((item) => item.type === 'fact'))) open('');
      section.items.push(...items);
    }
  }
  return sections.map(({ title, items }) => ({ title, items: asList(items) }));
}

/** « oui » ou « non » écrit seul ; undefined pour toute autre réponse. */
export function answerOf(value) {
  if (/^(oui|ja|yes)$/i.test(value)) return 'yes';
  return /^(non|nee|no)$/i.test(value) ? 'no' : undefined;
}

/** Codes ajoutés sous un diagnostic : « K86 Hypertension (ICPC2) ». Le reste garde sa mise en page. */
export function readDiagnosis(text) {
  const codes = [];
  const lines = String(text || '').split(/\r?\n/).filter((line) => {
    const [, code, label, system] = /^([A-Z]\d{2}(?:\.\w+)?) (.+) \(([A-Z][A-Z0-9-]{2,9})\)$/.exec(line.trim()) || [];
    if (code) codes.push({ code, label, system });
    return !code;
  });
  return { text: lines.join('\n').trim(), codes };
}

const MOMENTS = ['matin', 'midi', 'soir', 'coucher'];
const MOMENT = `(?:${MOMENTS.join('|')})`;
const EACH = new RegExp(`^\\d+ ${MOMENT}(?:, \\d+ ${MOMENT})*(?:, (?:avant|pendant|après) repas)?$`);
const SAME = new RegExp(`^(\\d+) (?:le |au )?(${MOMENT}(?:(?:, | et )(?:le |au )?${MOMENT})*)$`);

/**
 * Quantité à chaque moment de la journée, seulement quand toute la posologie se lit sans aucun doute
 * (« 1 matin, 2 soir », « 1 matin et soir »). Sinon null : le texte suffit.
 *
 * @returns {Record<string, string> | null}
 */
export function momentsOf(posology) {
  const text = String(posology || '').trim().toLowerCase().replace(/^1x\/jour \((\d+ \w+)\)/, '$1');
  const pairs = EACH.test(text) ? [...text.matchAll(new RegExp(`(\\d+) (${MOMENT})`, 'g'))].map(([, count, moment]) => [moment, count])
    : SAME.test(text) ? (([, count, list]) => list.match(new RegExp(MOMENT, 'g')).map((moment) => [moment, count]))(SAME.exec(text)) : [];
  const isClear = pairs.length > 0 && new Set(pairs.map(([moment]) => moment)).size === pairs.length;
  return isClear ? Object.fromEntries(pairs) : null;
}
