/**
 * Recherche d'interactions dans le thésaurus de l'ANSM (src/data/interactions/).
 * Fonctions pures, sans React ; la base est chargée à la demande.
 *
 * Un médicament est ramené à ses substances, une substance aux protagonistes du
 * thésaurus dont elle fait partie (elle-même et ses classes), puis on cherche les
 * couples de protagonistes. Un nom non reconnu n'est jamais passé sous silence :
 * `identify` le signale et l'écran doit le dire.
 */

// ─── Noms ───
export const norm = (value) => String(value ?? '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Rapproche les écritures française, néerlandaise et anglaise d'une DCI : « phénytoïne », « fenytoïne », « phenytoin ». */
const wordShape = (w) => (w.length < 5 ? w : w.replace(/y/g, 'i').replace(/ph/g, 'f').replace(/th/g, 't')
  .replace(/[ao]e/g, 'e').replace(/([a-z])\1/g, '$1').replace(/e$/, ''));
export const shape = (value) => norm(value).split(' ').map(wordShape).join(' ');

/** Sels minéraux d'apport ; avec tout autre anion (« clavulanate de potassium »), le minéral n'est qu'un contre-ion. */
const MINERAL_SALT = /^(chlorure|chloride|carbonate|carbonaat|bicarbonate|gluconate|gluconaat|lactate|citrate|citraat|phosphate|glycerophosphate|sulfate|aspartate|pidolate|oxyde|hydroxyde|glubionate|acetate|lactogluconate)$/;
const LOCAL_FORM = /\b(creme|cream|pommade|zalf|gel|emulgel|hydrogel|lotion|collyre|collyrium|oogdruppels|oogzalf|oordruppels|shampooing|shampoo|vernis|gouttes (ophtalmiques|oculaires|auriculaires))\b/;
const NOT_LOCAL = /\b(oral|orale|buccal|buccale|intestinal|rectal|vaginal|gelules?|caps|comprimes?|tabletten|transdermique)\b/;
const IV_FORM = /\b(iv|intraveineu\w*|intraveneu\w*|perfusion|infuus|infusie|inj|injectable|injection)\b/;
/** « Asaflow 80 mg », « Cardioaspirine 100 » : 50 à 375 mg, dose antiagrégante selon le thésaurus. */
const isLowDose = (text) => {
  const doses = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(mg|g)\b/gi)].map((m) => parseFloat(m[1].replace(',', '.')) * (m[2].toLowerCase() === 'g' ? 1000 : 1));
  const list = doses.length ? doses : [Number(/^\D+\s(\d{2,4})\b/.exec(text)?.[1])];
  return list.every((dose) => dose >= 50 && dose <= 375);
};
/** Mots d'une posologie ou d'une forme, après « / » ou « + » : pas une seconde substance. */
const NOT_A_DRUG = /^(comprim|gelule|sachet|ampoule|goutte|bouffee|dose|jour|semaine|heure|mois|matin|midi|soir|coucher|prise|inhal|patch|sirop|solution|suspension|poudre|unite|tablet|capsule|week|maand|stuk|druppel|besoin|codis|forte|retard|retar|junior|enfant|adulte|solub|efferv|matinal|repas|flacon|spray|mcg|mmol|suppo|dag|uur|ochtend|morgen|middag|avond|nacht|maaltijd|inname|puf|zakje|ampul|zetpil|pleister|siroop|oplossing|poeder|eenhe)/;

const MAX_WORDS = 6;

/** Plus long groupe de mots connu à partir du rang `i`. */
function longest(words, i, known) {
  for (let n = Math.min(MAX_WORDS, words.length - i); n > 0; n--) {
    const hit = known.get(words.slice(i, i + n).join(' '));
    if (hit) return { hit, n };
  }
  return null;
}

// ─── Niveaux ───
/** Codes du fichier de données, du plus grave au moins grave. */
const LEVELS = [
  { severity: 'critical', label: 'Contre-indication' },
  { severity: 'high', label: 'Association déconseillée' },
  { severity: 'medium', label: "Précaution d'emploi" },
  { severity: 'low', label: 'À prendre en compte' },
];

/** « 02 » : contre-indication ou précaution d'emploi, selon la dose, la voie ou le patient. Le plus grave décide. */
const describeLevel = (codes) => ({
  severity: LEVELS[codes[0]].severity,
  levelLabel: [...codes].map((c, i) => (i ? LEVELS[c].label.toLowerCase() : LEVELS[c].label)).join(' ou ')
    + (codes.length > 1 ? ' selon le cas' : ''),
});

/**
 * @param {object} data `thesaurus` et `noms` : contenu des deux fichiers de src/data/interactions/
 */
export function createInteractionBase({ thesaurus, noms }) {
  const { SOURCE, SUBSTANCES, PROTAGONISTES, TEXTES, INTERACTIONS, EXTENSIONS, MINERAUX, VOIES_LOCALES, ASPIRINE } = thesaurus;
  const minerals = new Set(MINERAUX);
  const concernedLocally = new Set(VOIES_LOCALES);

  const names = new Map();
  SUBSTANCES.forEach((name, id) => name && names.set(shape(name), [id]));
  noms.SYNONYMES.forEach(([name, ids]) => names.set(shape(name), ids));
  const brands = new Map(noms.MARQUES.map(([name, ids, flags = '']) => [name, { ids, flags }]));

  const rolesOf = new Map();
  PROTAGONISTES.forEach(([, ids], p) => ids.forEach((id) => {
    if (!rolesOf.has(id)) rolesOf.set(id, []);
    rolesOf.get(id).push(p);
  }));
  const pairKey = (a, b) => (a < b ? a * 10000 + b : b * 10000 + a);
  const pairs = new Map(INTERACTIONS.map((row) => [pairKey(row[0], row[1]), row]));
  const openRows = INTERACTIONS.filter((row) => PROTAGONISTES[row[1]][2] === 'ouvert');

  /** Protagonistes d'un médicament → substances qui l'y rattachent. */
  const rolesFor = (ids) => {
    const roles = new Map();
    for (const id of ids) {
      for (const p of rolesOf.get(id) ?? []) {
        const [, members, mode] = PROTAGONISTES[p];
        if (mode === 'ensemble' && !members.every((m) => ids.has(m))) continue;
        roles.set(p, [...(roles.get(p) ?? []), id]);
      }
    }
    return roles;
  };

  /** Substances citées par leur nom dans un morceau de texte ; un minéral qui n'est qu'un sel est écarté. */
  function readNames(segment, plain) {
    const parts = shape(segment).split(' ').filter(Boolean);
    const words = norm(segment).split(' ');
    const found = [];
    for (let i = 0; i < parts.length; i++) {
      const match = longest(parts, i, names);
      if (!match) continue;
      const previous = /^de?$/.test(words[i - 1] ?? '') ? words[i - 2] : words[i - 1];
      const word = parts.slice(i, i + match.n).join(' ');
      // « or » est aussi une conjonction, le trométamol le sel de la fosfomycine : seulement s'ils sont seuls ou en tête.
      if (!/^(sans|zonder|gout|smaak|arome|parfum|saveur)$/.test(previous ?? '') && (word.length > 2 || plain === word) && (word !== 'trometamol' || i === 0)) found.push({ ids: match.hit, previous });
      i += match.n - 1;
    }
    const isMineral = (ids) => ids.every((id) => minerals.has(id));
    const hasOther = found.some(({ ids }) => !isMineral(ids));
    return found.filter(({ ids, previous = '' }) => !isMineral(ids) || MINERAL_SALT.test(previous) || !(hasOther || /(ate|aat|ure|ide)$/.test(previous)))
      .flatMap(({ ids }) => ids);
  }

  /**
   * Substances d'un médicament écrit en clair (nom de marque belge, DCI, dosage…).
   *
   * @param {string} text
   * @param {string[]} [hints] DCI déjà connues par ailleurs
   * @param {string} [details] dosage, forme et voie, quand ils sont dans d'autres champs
   * @returns {{ids: Set<number>, known: boolean, partial: boolean, local: boolean, iv: boolean, roles: Map}}
   */
  function identify(text, hints = [], details = '') {
    const ids = new Set();
    const plain = norm(text);
    const words = plain.split(' ');
    let partial = false;
    let localBrand = false;
    let brandFound = false;

    for (let i = 0; i < words.length; i++) {
      // Un mot court ou courant au milieu du texte n'est pas une marque.
      if (i > 0 && words[i].length < 5) continue;
      const found = longest(words, i, brands);
      if (!found) continue;
      found.hit.ids.forEach((id) => ids.add(id));
      brandFound = true;
      partial ||= found.hit.flags.includes('p');
      localBrand ||= found.hit.flags.includes('l');
      i += found.n - 1;
    }

    // « Metformine / empagliflozine » : chaque partie doit contenir une substance connue, sinon le contrôle est partiel.
    const components = String(text ?? '').split(/[+/&]/);
    for (const component of components) {
      let read = false;
      for (const segment of component.split(/[;,()]|\s(?:et|en|avec|met)\s/i)) {
        const here = readNames(segment, plain);
        here.forEach((id) => ids.add(id));
        read ||= here.length > 0;
      }
      const first = norm(component).split(' ').find((w) => /^[a-z]{5,}$/.test(w) && w !== 'acide');
      if (!read && !brandFound && components.length > 1 && first && !NOT_A_DRUG.test(first)) partial = true;
    }

    for (const hint of hints) (names.get(shape(hint)) ?? []).forEach((id) => ids.add(id));

    const described = `${text} ${details}`;
    const form = norm(described);
    return {
      ids,
      known: ids.size > 0,
      partial: ids.size > 0 && partial,
      local: localBrand || (LOCAL_FORM.test(form) && !NOT_LOCAL.test(form)),
      iv: IV_FORM.test(form),
      lowAspirin: ids.has(ASPIRINE) && isLowDose(described),
      roles: rolesFor(ids),
    };
  }

  /** Niveau pour x (médicament a) et y (médicament b), ou null si le texte officiel exclut ce couple. */
  function levelFor(row, x, y, a, b) {
    const [, , , level, , , rules, withLowAspirin] = row;
    if (withLowAspirin && ((x === ASPIRINE && a.lowAspirin) || (y === ASPIRINE && b.lowAspirin))) return withLowAspirin;
    for (const [left, right, code, codeWithoutIv] of rules || []) {
      const direct = left.includes(x) && (!right || right.includes(y));
      const reverse = left.includes(y) && (!right || right.includes(x));
      if (!direct && !reverse) continue;
      return codeWithoutIv !== undefined && !(direct ? a : b).iv ? codeWithoutIv : code;
    }
    return level;
  }

  const entry = (row, code, extra) => ({
    ...describeLevel(code),
    desc: TEXTES[row[4]],
    action: TEXTES[row[5]],
    official: `${PROTAGONISTES[row[0]][0]} + ${PROTAGONISTES[row[1]][0]}`,
    page: row[2],
    ...extra,
  });

  const rank = { critical: 0, high: 1, medium: 2, low: 3 };
  const sorted = (list) => list.sort((a, b) => rank[a.severity] - rank[b.severity]
    || a.levelLabel.length - b.levelLabel.length || a.page - b.page);

  const extensionNote = (ids) => [...new Set(ids)].filter((id) => EXTENSIONS[id])
    .map((id) => `${SUBSTANCES[id]} ne figure pas dans le thésaurus : interactions de sa classe, ${EXTENSIONS[id]}.`).join(' ');

  /** Toutes les interactions entre deux médicaments identifiés, la plus grave d'abord. */
  function findBetween(a, b) {
    const best = new Map();
    for (const [p, xs] of a.roles) {
      for (const [q, ys] of b.roles) {
        const row = pairs.get(pairKey(p, q));
        if (!row) continue;
        for (const x of xs) {
          for (const y of ys) {
            // Même association prise deux fois : un doublon, signalé ailleurs, pas une interaction.
            if (x === y || (a.ids.has(y) && b.ids.has(x))) continue;
            const code = levelFor(row, x, y, a, b);
            if (code === null) continue;
            const local = (a.local && !concernedLocally.has(x)) || (b.local && !concernedLocally.has(y));
            const candidate = local
              ? entry(row, '3', { levelLabel: `Voie locale (par voie générale : ${describeLevel(code).levelLabel.toLowerCase()})`, note: ['Le thésaurus ne retient en général pas les interactions des voies locales.', extensionNote([x, y])].filter(Boolean).join(' ') })
              : entry(row, code, { note: extensionNote([x, y]) });
            const previous = best.get(row);
            if (!previous || sorted([candidate, previous])[0] === candidate) best.set(row, candidate);
          }
        }
      }
    }
    return sorted([...best.values()]);
  }

  /** Interactions avec « les médicaments pris par voie orale », etc. : sans second médicament précis. */
  const findOpen = (drug) => (drug.local ? [] : sorted(openRows.filter((row) => drug.roles.has(row[0])).map((row) =>
    entry(row, row[3], { others: PROTAGONISTES[row[1]][3], note: extensionNote(drug.roles.get(row[0])) }))));

  return { source: SOURCE, substances: SUBSTANCES, identify, findBetween, findOpen };
}

// ─── Chargement ───
let base = null;
let status = 'idle';
let pending = null;
const listeners = new Set();

const setStatus = (next) => {
  status = next;
  listeners.forEach((listener) => listener());
};

/** Base chargée, ou null. */
export const getInteractionBase = () => base;
/** 'idle' (jamais demandée), 'loading', 'ready' ou 'error'. */
export const getInteractionBaseStatus = () => status;

export function subscribeInteractionBase(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const readFiles = async () => {
  const [thesaurus, noms] = await Promise.all([
    import('../../data/interactions/thesaurus.js'),
    import('../../data/interactions/noms.js'),
  ]);
  return { thesaurus, noms };
};

/** Charge la base une seule fois. Un échec n'est pas gardé : l'appel suivant réessaie. */
export function loadInteractionBase(read = readFiles) {
  if (base) return Promise.resolve(base);
  if (!pending) {
    setStatus('loading');
    pending = read().then((data) => {
      base = createInteractionBase(data);
      setStatus('ready');
      return base;
    }).catch((error) => {
      console.error("Base d'interactions non chargée", error);
      setStatus('error');
      return null;
    }).finally(() => { pending = null; });
  }
  return pending;
}
