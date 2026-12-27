import { add, differenceInCalendarDays, isValid, parseISO, subDays } from 'date-fns';
import { isVaccine } from '../analysis/vocabulary.js';
import { normalizeText } from '../prescriptions/drugSafety.js';

/**
 * Vaccins de base selon l'âge : ce qui est fait, ce qui manque, ce qui vient. Fonctions pures ;
 * les dates sont des textes « yyyy-MM-dd ». Ce sont des propositions, le médecin décide.
 *
 * Chaque communauté a son calendrier (CALENDARS). Celui des adultes vient du Conseil supérieur
 * de la santé (CSS) et vaut partout. Sources lues le 27 décembre 2026 :
 *  - Wallonie-Bruxelles : ONE, calendrier 2026-2027, en vigueur depuis le 1er novembre 2026 ;
 *    2e dose de RRO à 7-8 ans jusqu'en septembre 2027 (professionnels.vaccination-info.be, 25/11/2026) ;
 *  - Flandre : Departement Zorg, schéma de base des enfants et page RRO (transition selon l'année de naissance) ;
 *  - Communauté germanophone : Kaleido, Impfkalender de mai 2026 ;
 *  - adultes : CSS, avis 9761 (calendrier de base), 9897 (grippe 2026-2027) et 9934 (COVID-19 2026-2027) ;
 *  - `min`, âge à partir duquel une dose compte : ONE, « Validation des doses », novembre 2026.
 *
 * Non calculés, et dits à l'écran : la naissance avant 37 semaines, le rattrapage, la grossesse et
 * les maladies chroniques. L'intervalle entre deux doses n'est pas contrôlé. Garçons et filles ont
 * le même calendrier, HPV compris.
 */
const YEAR_18 = { years: 18 };

/** `needs` : ce que le vaccin doit contenir ; `near` : ce qui y ressemble, donc « à vérifier ». */
export const VACCINES = {
  HEXA: { name: 'Hexavalent', needs: ['dtp', 'polio', 'hib', 'hepb'], near: ['dtp', 'dt', 'polio'] },
  PCV: { name: 'Pneumocoques', needs: ['pcv'], near: ['ppsv'] },
  ROTA: { name: 'Rotavirus', needs: ['rota'], near: [] },
  VRS: { name: 'VRS', needs: ['vrs'], near: [] },
  RRO: { name: 'RRO', needs: ['ror'], near: [] },
  ACWY: { name: 'Méningocoques ACWY', needs: ['acwy'], near: ['menc'] },
  TETRA: { name: 'Diphtérie, tétanos, coqueluche, polio', needs: ['dtp', 'polio'], near: ['dtp', 'dt', 'polio'] },
  HPV: { name: 'HPV', needs: ['hpv'], near: [] },
  DTPA: { name: 'Diphtérie, tétanos, coqueluche', needs: ['dtp'], near: ['dt'] },
  GRIPPE: { name: 'Grippe' },
  COVID: { name: 'COVID-19' },
  ZONA: { name: 'Zona' },
};

// ─── Doses : `min` âge où elle compte, `early` âge où une dose trop tôt fait douter, `booster` rappel, `closes` fin du rattrapage ───
const [HEXA_1, HEXA_2, HEXA_BOOSTER] = [
  { vaccine: 'HEXA', dose: 1, min: { weeks: 6 } }, { vaccine: 'HEXA', dose: 2, min: { weeks: 14 } },
  { vaccine: 'HEXA', dose: 3, min: { months: 11 }, early: { months: 8 }, booster: true },
];
/** Schéma flamand en 3 + 1 doses. Deux premières doses espacées de 8 semaines suffisent selon le CSS : la 3e est alors « à vérifier ». */
const HEXA_FOUR = [
  { vaccine: 'HEXA', dose: 1, min: { weeks: 6 } }, { vaccine: 'HEXA', dose: 2, min: { weeks: 10 } },
  { vaccine: 'HEXA', dose: 3, min: { weeks: 14 }, spared: true }, { vaccine: 'HEXA', dose: 4, min: { weeks: 50 }, early: { months: 8 }, booster: true },
];
const FIVE = { years: 5 };
const [PCV_1, PCV_2, PCV_BOOSTER] = [
  { vaccine: 'PCV', dose: 1, min: { weeks: 6 }, closes: FIVE }, { vaccine: 'PCV', dose: 2, min: { weeks: 10 }, closes: FIVE },
  { vaccine: 'PCV', dose: 3, min: { weeks: 50 }, early: { months: 8 }, booster: true, closes: FIVE },
];
// Aucun rattrapage du rotavirus après 24 semaines (Rotarix) ou 32 semaines (RotaTeq, seul à demander 3 doses).
const [ROTA_1, ROTA_2, ROTA_3] = [
  { vaccine: 'ROTA', dose: 1, min: { weeks: 6 }, closes: { weeks: 24 } }, { vaccine: 'ROTA', dose: 2, min: { weeks: 10 }, closes: { weeks: 24 } },
  { vaccine: 'ROTA', dose: 3, min: { weeks: 14 }, closes: { weeks: 32 }, only: 'rotateq' },
];
/** Vaccin de la mère, ou anticorps pour le bébé selon la saison : l'âge seul ne suffit pas. */
const VRS_BABY = { vaccine: 'VRS', dose: 1, min: { days: 0 }, closes: { years: 1 }, unsure: 'Vaccin de la mère pendant la grossesse, ou anticorps pour le bébé selon la saison.' };
const [RRO_1, RRO_2] = [{ vaccine: 'RRO', dose: 1, min: { weeks: 50 }, early: { months: 6 } }, { vaccine: 'RRO', dose: 2, min: { weeks: 54 } }];
/** Un vaccin contre le méningocoque C déjà reçu compte aussi (ONE, « Rattrapage » du vaccin ACWY). */
const ACWY_BABY = (closes) => ({ vaccine: 'ACWY', dose: 1, min: { months: 12 }, anyOf: ['acwy', 'menc'], closes });
const ACWY_TEEN = { vaccine: 'ACWY', dose: 2, min: { years: 14 }, early: { years: 10 }, booster: true };
const TETRA = { vaccine: 'TETRA', dose: 1, min: { years: 4 }, early: { years: 3 } };
const [HPV_1, HPV_2] = [{ vaccine: 'HPV', dose: 1, min: { years: 9 } }, { vaccine: 'HPV', dose: 2, min: { years: 9, months: 5 }, after: { months: 6 } }];
const DTPA = { vaccine: 'DTPA', dose: 1, min: { years: 12 }, early: { years: 8 } };

const FREE = { HEXA: 'Vaxelis', PCV: 'Prevenar 13', RRO: 'M-M-RVAXPRO', ACWY: 'Nimenrix', TETRA: 'Infanrix-IPV', HPV: 'Gardasil 9', DTPA: 'Boostrix' };

/**
 * Âges officiels. Une année d'école (`school`) commence le 1er septembre de l'année des 6 ans pour la
 * 1re primaire. « 5-6 ans » va jusqu'à la veille des 7 ans (CSS 9761), « 12 mois » jusqu'à la veille des 13 mois.
 * `brands` : vaccins fournis par la communauté. `review` : date à laquelle elle a annoncé un changement.
 */
export const CALENDARS = {
  FWB: {
    name: 'Wallonie-Bruxelles', source: 'ONE, calendrier 2026-2027', url: 'https://www.vaccination-info.be/calendrier-de-vaccination/', review: '2027-09-01', brands: FREE,
    ages: [
      ['Naissance à 12 mois', { months: 0, to: 11 }, [VRS_BABY]],
      ['8 semaines', { weeks: 8 }, [HEXA_1, PCV_1, ROTA_1]],
      ['12 semaines', { weeks: 12 }, [ROTA_2]],
      ['16 semaines', { weeks: 16 }, [HEXA_2, PCV_2, ROTA_3]],
      ['12 mois', { months: 12 }, [HEXA_BOOSTER, RRO_1]],
      ['15 mois', { months: 15 }, [PCV_BOOSTER, ACWY_BABY({ years: 8 })]],
      ['5-6 ans', { years: 5, to: 6 }, [TETRA]],
      ['7-8 ans', { years: 7, to: 8 }, [RRO_2]],
      ['13-14 ans', { years: 13, to: 14 }, [HPV_1, HPV_2]],
      ['15-16 ans', { years: 15, to: 16 }, [DTPA, ACWY_TEEN]],
    ],
  },
  VL: {
    name: 'Flandre', source: 'Departement Zorg, décembre 2026', url: 'https://www.departementzorg.be/nl/alles-over-vaccineren/vaccinaties-voor-kinderen', review: '2027-03-01', brands: { ...FREE, HEXA: 'Hexyon' },
    ages: [
      ['8 semaines', { weeks: 8 }, [HEXA_FOUR[0], PCV_1, ROTA_1]],
      ['12 semaines', { weeks: 12 }, [HEXA_FOUR[1], ROTA_2]],
      ['16 semaines', { weeks: 16 }, [HEXA_FOUR[2], PCV_2, ROTA_3]],
      ['12 mois', { months: 12 }, [RRO_1, PCV_BOOSTER]],
      ['15 mois', { months: 15 }, [HEXA_FOUR[3], ACWY_BABY({ years: 14 })]],
      ['24 mois', { months: 24 }, [{ ...RRO_2, born: [2023, 9999] }]],
      ['6 ans ou 1re primaire', { years: 6, school: 6 }, [TETRA]],
      ['2e primaire', { school: 7 }, [{ ...RRO_2, born: [2018, 2022] }]],
      ['4e primaire', { school: 9 }, [{ ...RRO_2, born: [0, 2017] }]],
      ['12 ans ou 1re secondaire', { years: 12, school: 12 }, [HPV_1, HPV_2]],
      ['14 ans ou 3e secondaire', { years: 14, school: 14 }, [DTPA]],
      // Conseillé par le Departement Zorg, mais hors de son schéma de base : à l'écran, jamais dans les rappels.
      ['15 ans', { years: 15 }, [{ ...ACWY_TEEN, isExtra: true }]],
    ],
  },
  DG: {
    name: 'Communauté germanophone', source: 'Kaleido, Impfkalender, mai 2026', url: 'https://www.kaleido-ostbelgien.be/angebote/koerperliche-gesundheit-entwicklung/detail/kostenlose-impfungen', review: '2027-09-01', brands: { PCV: 'Prevenar 13' },
    ages: [
      ['8 semaines', { weeks: 8 }, [HEXA_1, PCV_1, ROTA_1]],
      ['12 semaines', { weeks: 12 }, [ROTA_2]],
      ['16 semaines', { weeks: 16 }, [HEXA_2, PCV_2, ROTA_3]],
      ['12 mois', { months: 12 }, [RRO_1, PCV_BOOSTER]],
      ['13-15 mois', { months: 13, to: 15 }, [HEXA_BOOSTER, ACWY_BABY({ years: 14 })]],
      ['1re primaire', { school: 6 }, [TETRA]],
      ['3e primaire', { school: 8 }, [RRO_2]],
      ['1re secondaire', { school: 12 }, [HPV_1, HPV_2]],
      ['3e secondaire', { school: 14 }, [ACWY_TEEN]],
      ['5e secondaire', { school: 16 }, [DTPA]],
    ],
  },
};
export const ADULTS = {
  source: 'Conseil supérieur de la santé, avis 9761 et 9897', url: 'https://www.hgr-css.be/fr/avis/9761/calendrier-vaccinal-de-base-2025', review: '2027-09-01',
  brands: { DTPA: 'Boostrix', PCV: 'Prevenar 20', ZONA: 'Shingrix' },
};
/** Jour où ces calendriers ont été lus. */
export const READ_ON = '2026-12-27';

/**
 * Calendrier du patient, d'après son code postal. À Bruxelles, où deux communautés vaccinent, et sans
 * adresse belge : d'après sa langue. Le médecin peut en choisir un autre à l'écran.
 */
export function calendarOf(patient) {
  const home = (patient?.address || []).find((a) => a?.postalCode && (!a.country || /^(be|belg)/i.test(a.country)));
  const code = Number(/^\s*(?:B\s*-?\s*)?(\d{4})\s*$/i.exec(String(home?.postalCode ?? ''))?.[1]);
  if (code >= 4700 && code < 4800) return 'DG';
  if ((code >= 1500 && code < 4000) || code >= 8000) return 'VL';
  if (code >= 1300) return 'FWB';
  return patient?.langue === 'nl' ? 'VL' : 'FWB';
}

// ─── Lire un vaccin encodé ───
const HEXAVALENT = VACCINES.HEXA.needs;
/** Noms et marques vers ce que le vaccin contient. Tout ce qui correspond s'additionne. `dt` : sans dire si la coqueluche y est. */
const CONTENTS = [
  [/\bhexa\b|\bhexa ?valent|\bhexyon|\bvaxelis/, HEXAVALENT],
  [/\binfanrix (quinta|ipv hib)|\bpentavac|\bpenta ?valent/, ['dtp', 'polio', 'hib']],
  [/\binfanrix ipv|\bboostrix polio|\brepevax|\btetravac/, ['dtp', 'polio']],
  [/\binfanrix|\bboostrix|\btriaxis|\b(dtpa|dtap|tdap|tdpa|dtcp|dtcap|dtca|dtacp)|\bcoqueluche|\bkinkhoest|\bpertussis/, ['dtp']],
  // En néerlandais, « DTP » comprend la coqueluche ; en français, la polio.
  [/\btedivax|\brevaxis|\btetan|\bdipht|\bdifter|\b(dt|td|dtp)\b/, ['dt']],
  [/\bpolio|\bimovax polio|\brevaxis|\bipv\b|\bvpi\b/, ['polio']],
  [/\bhib\b/, ['hib']],
  [/\b(vhb|hbv|hep b)\b/, ['hepb']],
  [/\bacwy|\ba c w|\b(nimenrix|menquadfi|menveo)/, ['acwy']],
  [/\bmen(ingo\w*|ingit\w*)? c\b|\b(neisvac|menjugate|meningitec)/, ['menc']],
  [/\bpcv/, ['pcv']],
  [/\b(prevenar|pcv) ?20|\bpcv ?21|\b2[01] types|\bapexxnar|\bcapvaxive/, ['pcv', 'pcv20']],
  [/\bpneumovax|\bpneumo ?23|\bpp?s?v ?23|\b23 types/, ['ppsv']],
  [/\brota/, ['rota']],
  [/\brotateq/, ['rotateq']],
  [/\bzostavax/, ['zostavax']],
  // Vaccins connus, hors du calendrier de base.
  [/\bmen(ingo\w*|ingit\w*)? b\b|\bbexsero|\btrumenba|\bvarice|\bvarilrix|\bvarivax|\bprovarivax|\bwaterpokken|\bwindpokken|\bhepatit\w* a\b|\bhavrix|\bvaqta|\bavaxim|\bfievre jaune|\bgele koorts|\bstamaril|\brage\b|\brabi|\bhondsdolheid|\btypho|\btyphim|\btyfus|\bvivotif|\bencephalit|\bencefalit|\bfsme|\bticovac|\bixiaro|\bbcg\b|\btubercul|\bcholera|\bdukoral|\bmpox|\bvariole|\bimvanex|\bjynneos|\bchikungunya|\bixchiq|\bvimkunya|\bdengue|\bqdenga/, ['autre']],
];
/** Ce que l'analyse des patients reconnaît déjà par le nom ou la marque. */
const KNOWN = [['HEPATITE_B', 'hepb'], ['ROR', 'ror'], ['HPV', 'hpv'], ['VRS', 'vrs'], ['ZONA', 'zona'], ['GRIPPE', 'grippe'], ['COVID', 'covid'], ['PNEUMOCOQUE', 'pcv']];
const BY_TYPE = { GRIPPE: 'grippe', COVID: 'covid', PNEUMOCOQUE: 'pcv', HPV: 'hpv', HEPATITE_B: 'hepb', TETANOS: 'dt' };

const TYPES = [['hepb', 'HEPATITE_B'], ['dtp', 'TETANOS'], ['dt', 'TETANOS'], ['pcv', 'PNEUMOCOQUE'], ['ppsv', 'PNEUMOCOQUE'], ['hpv', 'HPV'], ['grippe', 'GRIPPE'], ['covid', 'COVID']];

function readName(record) {
  // « Haemophilus influenzae b » n'est pas la grippe (influenza).
  const name = normalizeText(record.vaccine_name).replace(/\bha?emophilus( influenza\w*)?( de)?( type)?( b)?\b/g, 'hib');
  const contents = new Set([
    ...CONTENTS.flatMap(([form, list]) => (form.test(name) ? list : [])),
    ...KNOWN.flatMap(([id, content]) => (isVaccine({ vaccine_name: name }, id) ? [content] : [])),
  ]);
  if (contents.has('ppsv')) contents.delete('pcv');
  if (!contents.size && BY_TYPE[record.vaccine_type]) contents.add(BY_TYPE[record.vaccine_type]);
  return contents;
}

/** Les mêmes noms reviennent chez tous les patients : chacun n'est lu qu'une fois. */
const known = new Map();

/** Ce qu'un vaccin encodé contient, d'après son nom ou, à défaut, son type. Vide : nom non reconnu. */
export function contentsOf(record) {
  const key = `${record.vaccine_type || ''}|${record.vaccine_name || ''}`;
  if (!known.has(key)) known.set(key, readName(record));
  return known.get(key);
}

/** Type d'une fiche Vaccination, d'après le nom écrit. */
export const typeOf = (name) => { const contents = contentsOf({ vaccine_name: name }); return TYPES.find(([c]) => contents.has(c))?.[1] || 'AUTRE'; };

// ─── Dates : des dizaines par enfant, pour tous les patients du cabinet, donc sans `format` ni `parseISO`, trop lents ───
const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const dateOf = (day) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const readDay = (value) => {
  const text = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
  return text && isValid(parseISO(text)) ? text : '';
};
const after = (day, duration) => iso(add(dateOf(day), duration));
const eve = (day) => iso(subDays(dateOf(day), 1));

/** Premier et dernier jour d'un âge officiel. */
function windowOf(birth, { weeks, months, years, to, school }) {
  const start = weeks ? after(birth, { weeks }) : months !== undefined ? after(birth, { months }) : years ? after(birth, { years }) : '';
  if (school) {
    const year = Number(birth.slice(0, 4)) + school;
    return { from: start && start < `${year}-09-01` ? start : `${year}-09-01`, until: `${year + 1}-08-31` };
  }
  // 8 semaines s'écrit aussi « 2 mois » : jusqu'à la veille des 3 mois.
  const end = weeks ? { months: weeks / 4 + 1 } : months !== undefined ? { months: (to ?? months) + 1 } : { years: (to ?? years) + 1 };
  return { from: start, until: eve(after(birth, end)) };
}

/** Le même vaccin encodé deux fois à quelques jours d'écart compte une fois. */
const distinct = (doses) => doses.reduce((kept, dose) => (kept.length && differenceInCalendarDays(dateOf(dose.date), dateOf(kept.at(-1).date)) < 14 ? kept : [...kept, dose]), []);

/** Attribue les doses d'un même vaccin aux âges prévus : les rappels d'abord, selon l'âge, puis les autres dans l'ordre. */
function place(steps, doses) {
  const left = [...doses];
  const given = new Map();
  const take = (step, list) => {
    const dose = list.find((d) => d.date >= step.minDay);
    if (!dose) return;
    given.set(step.id, dose);
    left.splice(left.indexOf(dose), 1);
  };
  steps.filter((s) => s.booster).forEach((step) => take(step, [...left].reverse()));
  steps.filter((s) => !s.booster).forEach((step) => take(step, left));
  return given;
}

const UNKNOWN = 'Un vaccin encodé a un nom non reconnu.';

function childSteps(birth, records, today, calendar) {
  const { ages, brands } = CALENDARS[calendar];
  const year = Number(birth.slice(0, 4));
  const steps = ages.flatMap(([age, when, list]) => list
    .filter(({ born }) => !born || (year >= born[0] && year <= born[1]))
    .map((step) => ({
      ...step, ...windowOf(birth, when), id: `${step.vaccine}-${step.dose}`, age,
      minDay: after(birth, step.min), earlyDay: step.early && after(birth, step.early), closesOn: after(birth, step.closes || YEAR_18),
      brand: brands[step.vaccine], name: VACCINES[step.vaccine].name,
    })));
  const isFull = (step, { contents }) => (step.anyOf ? step.anyOf.some((c) => contents.has(c)) : VACCINES[step.vaccine].needs.every((c) => contents.has(c)));
  const isNear = (step, { contents }) => VACCINES[step.vaccine].near.some((c) => contents.has(c));
  const dated = records.filter((r) => r.date);
  const first = dated.find((r) => Object.values(VACCINES).some((v) => v.needs?.some((c) => r.contents.has(c))))?.date;

  const order = steps.map((s) => s.id);
  return [...new Set(steps.map((s) => s.vaccine))].flatMap((vaccine) => {
    const series = steps.filter((s) => s.vaccine === vaccine);
    const doses = distinct(dated.filter((r) => series.some((step) => isFull(step, r))));
    const given = place(series, doses);

    /** Pourquoi une dose absente n'est peut-être pas manquante. */
    const doubt = (step) => {
      if (records.some((r) => !r.contents.size && (!r.date || r.date >= step.minDay))) return UNKNOWN;
      if (records.some((r) => !r.date && (isFull(step, r) || isNear(step, r)))) return 'Un vaccin encodé a une date impossible.';
      if (dated.some((r) => r.date >= step.minDay && isNear(step, r) && !isFull(step, r))) return 'Le vaccin encodé ne contient pas tout, ou son nom ne le dit pas.';
      if (step.earlyDay && dated.some((r) => isFull(step, r) && r.date >= step.earlyDay && r.date < step.minDay)) return "Une dose a été donnée avant l'âge minimum.";
      if (series.some((other) => other.dose > step.dose && given.has(other.id))) return 'Une dose plus tardive est encodée, pas celle-ci.';
      if (step.spared && doses.length >= 2 && differenceInCalendarDays(dateOf(doses[1].date), dateOf(doses[0].date)) >= 56) return 'Le schéma en 3 doses est peut-être suivi.';
      if (today > step.until && !first) return 'Aucun vaccin encodé ici.';
      if (step.until < first) return 'Avant le premier vaccin encodé ici.';
      return '';
    };

    return series.flatMap((step) => {
      const done = given.get(step.id);
      const base = { id: step.id, vaccine: step.vaccine, name: step.name, brand: step.brand, age: step.age, from: step.from, until: step.until, isExtra: !!step.isExtra, hasOwnDate: !!doses.at(-1)?.next, ...(series.length > 1 && { dose: step.dose }) };
      if (done) return [{ ...base, status: 'fait', doneAt: done.date }];
      if (today >= step.closesOn) return [];
      if (step.only && !doses.some((d) => d.contents.has(step.only))) return [];
      if (step.unsure) return [{ ...base, status: 'verifier', why: step.unsure }];
      const previous = step.after && given.get(`${step.vaccine}-${step.dose - 1}`)?.date;
      if (previous) {
        base.from = [base.from, after(previous, step.after)].sort().at(-1);
        base.until = [base.until, after(base.from, { months: 1 })].sort().at(-1);
      } else if (step.after && today >= base.from) return []; // la 2e dose se prévoit quand la 1re est faite
      if (today < base.from) return [{ ...base, status: 'avenir' }];
      const why = doubt(step);
      return [{ ...base, status: why ? 'verifier' : today > base.until ? 'manque' : 'proposer', ...(why && { why }) }];
    });
  }).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

/** Saison d'hiver en cours, ou la prochaine. Vaccin compté dès septembre, proposé jusqu'à fin février (CSS 9897 et 9934). */
function seasonOf(today, opening) {
  const year = Number(today.slice(0, 4)) - (today.slice(5) < '03-01' ? 1 : 0);
  return { start: `${year}-09-01`, from: `${year}-${opening}`, until: eve(`${year + 1}-03-01`) };
}

function adultSteps(birth, records, today) {
  const at = (years) => after(birth, { years });
  const dated = records.filter((r) => r.date);
  const having = (...contents) => dated.filter((r) => contents.some((c) => r.contents.has(c)));
  const isUnclear = (since) => records.some((r) => !r.contents.size && (!r.date || r.date >= since));
  const step = (vaccine, age, more) => ({ id: vaccine, vaccine, name: VACCINES[vaccine].name, brand: ADULTS.brands[vaccine], age, ...more });
  const missing = (since, why) => (isUnclear(since) ? { status: 'verifier', why: UNKNOWN } : { status: 'proposer', why });

  /** CSS 9761 : dès 25 ans, puis tous les 10 ans, avec la coqueluche. */
  const tetanus = () => {
    const last = having('dtp').at(-1);
    const any = having('dtp', 'dt').at(-1);
    const due = last ? last.next || after(last.date, { years: 10 }) : '';
    const from = [at(25), due].sort().at(-1);
    const about = { from, ...(any && { doneAt: any.date }), hasOwnDate: !!any?.next };
    if (today < from) return { ...about, status: 'avenir' };
    if (any && any !== last && after(any.date, { years: 10 }) > today) return { ...about, status: 'verifier', why: 'Dernier rappel sans coqueluche, ou sans le dire.' };
    const since = after(today, { years: -10 });
    if (any) return { ...about, ...(isUnclear(since) ? { status: 'verifier', why: UNKNOWN } : { status: 'manque' }) };
    return { ...about, ...missing(since, 'Aucune date encodée ici.') };
  };
  const yearly = (content, opening) => {
    const last = having(content).at(-1);
    const season = { ...seasonOf(today, opening), hasOwnDate: !!last?.next };
    const done = last?.date >= season.start && last;
    if (done) return { ...season, status: 'fait', doneAt: done.date };
    return { ...season, ...(today < season.from ? { status: 'avenir' } : missing(season.start, 'Pas encodé cette saison.')) };
  };
  const once = (content, from, { doses = 1, not = '' } = {}) => {
    const found = distinct(having(content).filter((r) => !r.contents.has(not)));
    if (found.length >= doses) return { from, status: 'fait', doneAt: found.at(-1).date };
    if (found.length) return { from, ...missing(from, 'Une dose encodée sur deux.') };
    return { from, ...missing(from, "Rien d'encodé ici.") };
  };
  const pneumococcal = () => {
    const other = having('pcv', 'ppsv').at(-1);
    if (other && !having('pcv20').length) return { from: at(65), doneAt: other.date, status: 'verifier', why: 'Un autre vaccin est encodé. Calendrier : PCV20 ou PCV21, une seule fois.' };
    return once('pcv20', at(65));
  };
  const shingles = () => (having('zostavax').length && !having('zona').some((r) => !r.contents.has('zostavax'))
    ? { from: at(60), status: 'verifier', why: 'Un ancien vaccin est encodé. Calendrier : vaccin recombinant, deux doses.' }
    : once('zona', at(60), { doses: 2, not: 'zostavax' }));

  return [
    step('DTPA', 'Tous les 10 ans', tetanus()),
    ...(today >= at(65) ? [
      step('GRIPPE', 'Chaque automne dès 65 ans', yearly('grippe', '10-15')),
      step('COVID', 'Chaque automne dès 65 ans', yearly('covid', '10-01')),
      step('PCV', 'Dès 65 ans', pneumococcal()),
    ] : []),
    ...(today >= at(60) ? [step('ZONA', 'Dès 60 ans', shingles())] : []),
    ...(today >= at(75) ? [step('VRS', 'Dès 75 ans', once('vrs', at(75)))] : []),
  ];
}

/**
 * Vaccins de base d'un patient, du premier âge au dernier.
 *
 * @param {object[]} vaccinations  ses fiches Vaccination
 * @returns {null | { isChild: boolean, calendar: string, steps: object[] }}  null : naissance inconnue.
 *   Une étape : { id, vaccine, name, age, from, until, status, doneAt, why, brand, dose, hasOwnDate }
 */
export function vaccineTimeline(patient, vaccinations = [], { today = new Date(), calendar = calendarOf(patient) } = {}) {
  const birth = readDay(patient?.birthDate);
  const now = iso(today);
  if (!birth || birth > now) return null;
  const records = vaccinations.filter((v) => !v.deleted_at).map((v) => {
    const date = readDay(v.vaccination_date);
    // Avant la naissance ou plus tard qu'aujourd'hui : la date est fausse, pas le vaccin.
    return { date: date >= birth && date <= now ? date : '', next: readDay(v.next_dose_date), contents: contentsOf(v) };
  }).sort((a, b) => a.date.localeCompare(b.date));
  const isChild = now < after(birth, YEAR_18);
  return { isChild, calendar, steps: isChild ? childSteps(birth, records, now, calendar) : adultSteps(birth, records, now) };
}
