import { isValidNiss, normalizeNiss, writtenNiss } from './niss.ts';
import { adminChanges, contactsOf, officialName, SSIN_SYSTEM, streetOf } from './patientAdmin.ts';
import { wordsOf } from './patientMatch.ts';
import { keeperOf, OFFICE_ENTITIES } from './practice.ts';
import { holdsPatient } from './retention.ts';

/**
 * Réunir deux dossiers du même patient : ce qui est permis, et ce que devient la fiche gardée.
 *
 * Rien ne se perd : une case vide prend la valeur de l'autre dossier, les allergies, antécédents, traitements et notes
 * des deux restent, et une valeur écartée est recopiée dans les notes. Un essai compare la liste des champs au schéma.
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const low = (value: unknown): string => String(value ?? '').trim().toLowerCase();
const plain = (value: unknown): string => wordsOf(value).join(' ');
const isEmpty = (value: unknown): boolean => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
export const frenchDay = (day: unknown): string => String(day || '').slice(0, 10).split('-').reverse().join('/');

export const nameText = (patient: Row): string => {
  const name = officialName(patient);
  return [...(name?.given || []), name?.family].filter(Boolean).join(' ');
};
const placeText = (address?: Row): string => [
  streetOf(address), [address?.postalCode, address?.city].filter(Boolean).join(' '), address?.country && address.country !== 'BE' ? address.country : '',
].filter(Boolean).join(', ');
const yesNo = (value: unknown): string => (typeof value === 'boolean' ? (value ? 'Oui' : 'Non') : '');
/** Sans signe ni indicatif : 0470 00 00 10 et +32470000010 sont le même numéro. */
const contactKey = (value: unknown): string => (String(value ?? '').includes('@') ? low(value) : String(value ?? '').replace(/\D/g, '').replace(/^(0032|32)/, '0'));
export const nissOf = (patient: Row): string => normalizeNiss((patient.identifier || []).find((id: Row) => /ssin/i.test(id?.system || ''))?.value);

/** Sans majuscules, accents, espaces ni signes : « Van den Berg » et « VANDENBERG » sont le même nom. */
const letters = (text: unknown): string => String(text ?? '').normalize('NFD').toLowerCase().replace(/[^\p{L}]/gu, '');
const sameFilled = (one: string, other: string): boolean => !!one && one === other;
/** Même rue et numéro, et même code postal : « Bruxelles » et « Brussel » sont la même commune. */
function isSamePlace(one?: Row, other?: Row): boolean {
  if (!sameFilled(plain(streetOf(one)), plain(streetOf(other)))) return false;
  const [code, otherCode] = [plain(one?.postalCode), plain(other?.postalCode)];
  return code && otherCode ? code === otherCode : sameFilled(plain(one?.city), plain(other?.city));
}
const isSameButNumber = (one: Row, other: Row): boolean => {
  const [name, otherName] = [officialName(one), officialName(other)];
  // Le premier prénom seulement : un dossier sur deux ne garde pas les suivants.
  const first = (n?: Row) => letters((n?.given || []).join(' ').trim().split(/\s+/)[0]);
  return sameFilled(letters(name?.family), letters(otherName?.family)) && sameFilled(first(name), first(otherName))
    && isSamePlace(one.address?.[0], other.address?.[0]) && sameFilled(low(one.birthDate).slice(0, 10), low(other.birthDate).slice(0, 10));
};
const hasTwoNumbers = (one: Row, other: Row): boolean => nissOf(one) !== nissOf(other) && isValidNiss(nissOf(one)) && isValidNiss(nissOf(other));

/**
 * Les quatre points sont pareils : nom, prénom, numéro national valide et adresse. L'app réunit alors ces dossiers
 * sans rien demander. Une naissance ou un sexe différents, ou un « ce sont deux personnes » du médecin, l'en empêchent.
 * Même règle à l'écran, dans src/components/patients/duplicates.js ; un essai vérifie qu'elles concordent.
 */
export const isSurelySame = (one: Row, other: Row): boolean => isValidNiss(nissOf(one)) && nissOf(one) === nissOf(other) && isSameButNumber(one, other)
  && (!GENDERS[one.gender] || !GENDERS[other.gender] || one.gender === other.gender)
  && !one.dossiers_distincts?.includes(other.id) && !other.dossiers_distincts?.includes(one.id);

/** Une ligne que le médecin peut trancher. `isCode` : valeur d'une liste, qui se traduit à l'écran. */
type Part = {
  key: string; label: string; read: (patient: Row) => string; same?: (one: string, other: string) => boolean; isCode?: boolean;
  /** Champs recopiés tels quels, ou façon de ranger la valeur dans la fiche gardée. */
  fields?: string[]; take?: (into: Row, from: Row) => Row;
};
const samePlain = (one: string, other: string) => plain(one) === plain(other);
const GENDERS: Record<string, string> = { female: 'Femme', male: 'Homme', other: 'Autre' };
const LANGUAGES: Record<string, string> = { fr: 'Français', nl: 'Nederlands', en: 'English' };
const contact = (key: 'mobile' | 'phone' | 'email', label: string): Part => ({
  key, label, read: (patient) => contactsOf(patient)[key]?.value || '', same: (one, other) => contactKey(one) === contactKey(other),
  take: (into, from) => adminChanges(into, { [key]: contactsOf(from)[key]!.value }),
});

const PARTS: Part[] = [
  { key: 'name', label: 'Nom', read: nameText, same: samePlain, take: (into, from) => ({ name: into.name?.length ? into.name.map((n: Row) => (n === officialName(into) ? officialName(from) : n)) : from.name }) },
  { key: 'birthDate', label: 'Date de naissance', read: (p) => frenchDay(p.birthDate), fields: ['birthDate'] },
  { key: 'gender', label: 'Sexe', read: (p) => GENDERS[p.gender] || '', fields: ['gender'], isCode: true },
  { key: 'address', label: 'Adresse', read: (p) => placeText(p.address?.[0]), same: samePlain, take: (into, from) => ({ address: [from.address[0], ...(into.address || []).slice(1)] }) },
  contact('mobile', 'GSM'), contact('phone', 'Autre téléphone'), contact('email', 'E-mail'),
  { key: 'langue', label: 'Langue des e-mails', read: (p) => LANGUAGES[p.langue] || '', fields: ['langue'] },
  { key: 'mutuelle', label: 'Mutuelle', read: (p) => [p.mutuelle, p.numero_mutuelle].filter(Boolean).join(', '), same: samePlain, fields: ['mutuelle', 'numero_mutuelle'] },
  { key: 'bim', label: 'Intervention majorée (BIM)', read: (p) => yesNo(p.bim), fields: ['bim', 'bim_note_le'], isCode: true },
  { key: 'dmg_au_cabinet', label: 'DMG au cabinet', read: (p) => yesNo(p.dmg_au_cabinet), fields: ['dmg_au_cabinet', 'dmg_medecin_id'], isCode: true },
  { key: 'dmg_generaliste', label: 'DMG chez un généraliste', read: (p) => yesNo(p.dmg_generaliste), fields: ['dmg_generaliste'], isCode: true },
  { key: 'attending_physician', label: 'Médecin traitant', read: (p) => p.attending_physician || '', same: samePlain, fields: ['attending_physician'] },
  { key: 'trusted_person', label: 'Personne de confiance', read: (p) => [p.trusted_person?.name, p.trusted_person?.relation, p.trusted_person?.phone].filter(Boolean).join(', '), fields: ['trusted_person'] },
  { key: 'groupe_sanguin', label: 'Groupe sanguin', read: (p) => p.groupe_sanguin || '', fields: ['groupe_sanguin'] },
  { key: 'statut', label: 'Statut', read: (p) => p.statut || '', fields: ['statut'], isCode: true },
];
export const PART_KEYS = [...PARTS.map(({ key }) => key), 'identifier'];

/** Le second texte suit le premier, sauf s'il y est déjà mot pour mot. */
const joinTexts = (one = '', other = ''): string => {
  const contains = (all: string, part: string) => `\n${low(all)}\n`.includes(`\n${low(part)}\n`);
  if (!other.trim() || contains(one, other)) return one;
  return !one.trim() || contains(other, one) ? other : `${one.trimEnd()}\n${other.trim()}`;
};
/** Éléments séparés : ceux que la fiche gardée n'a pas encore. */
const joinItems = (split: RegExp | string, glue: string) => (one = '', other = ''): string => {
  const items = (text: string) => text.split(split).map((item) => item.trim()).filter(Boolean);
  const known = new Set(items(one).map(low));
  const added = items(other).filter((item) => !known.has(low(item)));
  if (!one.trim()) return other.trim();
  return added.length ? [one.trim(), ...added].join(glue) : one;
};
/** Comme src/components/prescriptions/drugSafety.js : ni entre parenthèses, ni dans un nombre. */
const ALLERGY_SEPARATORS = /(?:[;\n]|,(?!\d)|(?<!\d),)+(?![^()]*\))/;

/** Traitement en cours : une liste en JSON, ou un ancien texte. */
const drugsIn = (value = ''): Row[] | null => {
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? list.filter(Boolean).map((drug) => (typeof drug === 'string' ? { name: drug } : drug)) : null;
  } catch { return null; }
};
const drugKey = ({ id: _, ...drug }: Row): string => JSON.stringify(Object.entries(drug).filter(([, value]) => !isEmpty(value) && value !== false).map(([key, value]) => [key, low(value)]).sort());
function joinDrugs(one = '', other = ''): string {
  const [kept, added] = [drugsIn(one), drugsIn(other)];
  if (!kept && !added) return joinTexts(one, other);
  const listed = (list: Row[] | null, text: string): Row[] => list || (text.trim() ? [{ id: 'fiche', name: text.trim() }] : []);
  const drugs = listed(kept, one);
  const known = new Set(drugs.map(drugKey));
  const ids = new Set(drugs.map(({ id }) => id));
  const fresh = listed(added, other).filter((drug) => !known.has(drugKey(drug))).map((drug) => (ids.has(drug.id) ? { ...drug, id: `${drug.id}-2` } : drug));
  return fresh.length ? JSON.stringify([...drugs, ...fresh]) : one;
}
const drugsText = (value = ''): string => (drugsIn(value)?.map((drug) => [drug.name, drug.dosage, drug.frequency, drug.archived && '(arrêté)'].filter(Boolean).join(' ')).join('\n') ?? value);

/** Gardé des deux dossiers, sans rien demander. */
const JOINED: { key: string; label: string; join: (one?: string, other?: string) => string; show?: (value?: string) => string }[] = [
  { key: 'allergies', label: 'Allergies', join: joinItems(ALLERGY_SEPARATORS, ', ') },
  { key: 'antecedents_medicaux', label: 'Antécédents', join: joinItems('\n', '\n') },
  { key: 'medicaments_actuels', label: 'Traitement en cours', join: joinDrugs, show: drugsText },
  { key: 'care_wishes', label: 'Volontés de soins', join: joinTexts },
  { key: 'notes_importantes', label: 'Notes', join: joinTexts },
];

/** Textes réunis des deux dossiers, à ne jamais écraser. */
export const JOINED_FIELDS = JOINED.map(({ key }) => key);

const CONSENTS = ['hub_access_consent', 'communication_consent', 'research_consent', 'ai_text_consent', 'ai_media_consent', 'ai_listening_consent'];
/** Pour chaque accord, le choix le plus récent. Sans date pour les départager, un seul refus suffit. */
function joinConsents(one?: Row, other?: Row): Row | undefined {
  if (!one || !other) return one || other;
  const [older, latest] = [one, other].sort((a, b) => String(a.consent_date || '').localeCompare(String(b.consent_date || '')));
  const answer = (consent: Row, key: string) => ({
    yes: !consent.revoked && consent[key] === true && !(key === 'hub_access_consent' && consent.expires_at && Date.parse(consent.expires_at) < Date.now()),
    on: String((consent.revoked ? consent.revoked_date : consent.consent_dates?.[key]) || ''),
  });
  const kept: Row = {};
  const dates: Row = {};
  for (const key of CONSENTS) {
    const [a, b] = [answer(one, key), answer(other, key)];
    kept[key] = a.on === b.on ? a.yes && b.yes : (a.on > b.on ? a : b).yes;
    if (a.on || b.on) dates[key] = a.on > b.on ? a.on : b.on;
  }
  for (const key of ['has_consented', 'data_sharing_consent']) kept[key] = kept.hub_access_consent || (!one.revoked && !other.revoked && !!one[key] && !!other[key]);
  const [expiry] = [one, other].filter((consent) => answer(consent, 'hub_access_consent').yes && consent.expires_at).map((consent) => consent.expires_at).sort();
  return { ...older, ...latest, ...kept, expires_at: (kept.hub_access_consent && expiry) || null, consent_dates: dates, revoked: !!one.revoked && !!other.revoked };
}

const latestOf = (values: unknown[]): string => values.map((value) => String(value || '').slice(0, 10)).sort().at(-1)!;
/** Point de départ des 30 ans de conservation : le plus récent des deux, jour de création compris s'il est né dans FluxMed. */
const contactDays = (patient: Row): unknown[] => [patient.last_contact_at, !patient.import_ref && patient.created_date];

/** Champs de la mutuelle qu'aucun écran ne montre. Leur valeur par défaut ne dit rien. */
const HIDDEN: Record<string, { label: string; blank?: string }> = {
  insurance_regime: { label: "Régime d'assurance", blank: 'MUTUELLE_BE' }, insurance_status: { label: 'Assurabilité', blank: 'NON_VERIFIE' },
  insurance_verified_at: { label: 'Assurabilité vérifiée le' }, insurance_details: { label: "Détails de l'assurance" },
};
/** Champs réunis ici, pour l'essai qui les compare au schéma. */
export const MERGED_FIELDS = [
  ...PARTS.flatMap(({ key, fields }) => fields || [{ mobile: 'telecom', phone: 'telecom', email: 'telecom' }[key] || key]), ...JOINED.map(({ key }) => key), ...Object.keys(HIDDEN),
  'identifier', 'gdpr_consent', 'objections', 'therapeutic_link', 'last_contact_at', 'data_retention_until', 'import_ref', 'dossiers_distincts',
];

type Line = { key: string; label: string; keep: string; other: string; isCode?: boolean };

/**
 * La fiche gardée, une fois l'autre rangée dedans.
 *
 * @param choices  lignes où le médecin prend la valeur de l'autre dossier ; ailleurs, celle de la fiche gardée reste
 * @returns `changes` à écrire ; `differences` à trancher ; `joined` gardé des deux ; `filled` repris de l'autre dossier
 */
export function joinPatients(keep: Row, other: Row, choices: Set<string>, today: string): { changes: Row; differences: Line[]; joined: Line[]; filled: Line[] } {
  const into: Row = { ...keep };
  const differences: Line[] = [];
  const filled: Line[] = [];
  const dropped: string[] = [];

  for (const { key, label, read, same = (a, b) => low(a) === low(b), isCode, fields, take } of PARTS) {
    const [mine, theirs] = [read(keep), read(other)];
    if (!theirs) continue;
    const isSame = !!mine && same(mine, theirs);
    // Déjà noté sur la fiche, comme second numéro par exemple.
    if (['mobile', 'phone', 'email'].includes(key) && (into.telecom || []).some((c: Row) => contactKey(c?.value) === contactKey(theirs))) continue;
    const missing = (fields || []).filter((field) => isEmpty(keep[field]) && !isEmpty(other[field]));
    const isCompatible = !!fields && fields.every((field) => isEmpty(keep[field]) || isEmpty(other[field]) || low(JSON.stringify(keep[field])) === low(JSON.stringify(other[field])));
    const line = { key, label, keep: mine, other: theirs, ...(isCode && { isCode }) };
    if (!mine || isSame || isCompatible) {
      if (!mine || (missing.length && !isSame)) filled.push(line);
      if (fields) (mine ? missing : fields).forEach((field) => { into[field] = other[field] ?? null; });
      else if (!mine) Object.assign(into, take!(into, other));
      continue;
    }
    differences.push(line);
    if (choices.has(key)) {
      if (fields) fields.forEach((field) => { into[field] = other[field] ?? null; });
      else Object.assign(into, take!(into, other));
    }
    dropped.push(`${label} : ${choices.has(key) ? mine : theirs}`);
  }

  for (const [field, { label, blank }] of Object.entries(HIDDEN)) {
    const isBlank = (value: unknown) => isEmpty(value) || value === blank;
    if (isBlank(other[field]) || JSON.stringify(keep[field]) === JSON.stringify(other[field])) continue;
    if (isBlank(keep[field])) into[field] = other[field];
    else dropped.push(`${label} : ${typeof other[field] === 'string' ? other[field] : Object.values(other[field]).filter(Boolean).join(', ')}`);
  }

  // Autres noms, adresses et numéros : la fiche en garde plusieurs.
  const addMissing = (field: string, extra: Row[], keyOf: (item: Row) => string) => {
    const known = new Set((into[field] || []).map(keyOf));
    const added = extra.filter((item) => item && keyOf(item) && !known.has(keyOf(item)));
    if (added.length) into[field] = [...(into[field] || []), ...added];
  };
  addMissing('name', (other.name || []).filter((n: Row) => n !== officialName(other)), (n) => plain([...(n?.given || []), n?.family].join(' ')));
  addMissing('address', (other.address || []).slice(1), (a) => plain(placeText(a)));
  addMissing('telecom', contactsOf(other).others, (c) => contactKey(c?.value));
  addMissing('identifier', (other.identifier || []).filter((id: Row) => !/ssin/i.test(id?.system || '')), (id) => `${id?.system}|${id?.value}`);

  const [mine, theirs] = [nissOf(keep), nissOf(other)];
  if (theirs && mine !== theirs) {
    // Un des deux manque ou est mal écrit : le bon reste. Deux numéros valides : le médecin choisit.
    const isOpen = hasTwoNumbers(keep, other);
    if (isOpen) differences.unshift({ key: 'identifier', label: 'Numéro national', keep: writtenNiss(mine)[1], other: writtenNiss(theirs)[1] });
    const takesOther = isOpen ? choices.has('identifier') : !mine || (isValidNiss(theirs) && !isValidNiss(mine));
    if (takesOther) into.identifier = [{ system: SSIN_SYSTEM, value: theirs }, ...(into.identifier || []).filter((id: Row) => !/ssin/i.test(id?.system || ''))];
    if (takesOther && !isOpen) filled.push({ key: 'identifier', label: 'Numéro national', keep: '', other: theirs });
    if (mine) dropped.push(`Numéro national : ${takesOther ? mine : theirs}`);
  }

  const joined: Line[] = [];
  for (const { key, label, join, show = (value = '') => value } of JOINED) {
    into[key] = join(keep[key], other[key]);
    if (into[key] && into[key] !== keep[key]) joined.push({ key, label, keep: show(keep[key]), other: show(other[key]) });
  }
  if (dropped.length) into.notes_importantes = joinTexts(into.notes_importantes, [`Gardé de l'autre dossier, réuni le ${frenchDay(today)} :`, ...dropped].join('\n'));

  into.gdpr_consent = joinConsents(keep.gdpr_consent, other.gdpr_consent);
  const subjects = new Set((keep.objections || []).map((o: Row) => o.subject));
  into.objections = [...(keep.objections || []), ...(other.objections || []).filter((o: Row) => !subjects.has(o.subject))];
  into.therapeutic_link = [keep.therapeutic_link, other.therapeutic_link].filter((link) => link?.active)
    .sort((a, b) => String(b.expires_at || '').localeCompare(String(a.expires_at || '')))[0] || keep.therapeutic_link || other.therapeutic_link;
  into.last_contact_at = latestOf([...contactDays(keep), ...contactDays(other)]);
  into.data_retention_until = latestOf([keep.data_retention_until, other.data_retention_until]);
  into.import_ref = keep.import_ref || other.import_ref;
  into.dossiers_distincts = [...new Set([...(keep.dossiers_distincts || []), ...(other.dossiers_distincts || [])])].filter((id) => id !== keep.id && id !== other.id);

  const changes = Object.fromEntries(Object.entries(into).filter(([field, value]) => (isEmpty(value) ? !isEmpty(keep[field]) : JSON.stringify(value) !== JSON.stringify(keep[field]))));
  return { changes, differences, joined, filled };
}

/**
 * Pourquoi ces deux dossiers ne peuvent pas être réunis, en une phrase ; vide s'ils le peuvent. Une fois l'autre
 * dossier archivé, la réunion se termine toujours : s'arrêter au milieu laisserait un dossier incomplet.
 */
export function mergeRefusal(user: Row, keep: Row, other: Row, isArchived = false): string {
  const both = [keep, other];
  if (!both.every((patient) => holdsPatient(user, patient))) return 'Un de ces dossiers est suivi par un autre médecin ou un autre cabinet : ils ne peuvent pas être réunis.';
  if (isArchived) return '';
  if (both.some((patient) => patient.fusionne_dans)) return 'Un de ces dossiers est déjà réuni avec un autre. Rechargez la page.';
  if (both.some((patient) => patient.fusion_avec)) return "Une autre réunion de dossiers n'est pas terminée pour ce patient. Terminez-la d'abord.";
  if (both.some((patient) => patient.processing_restricted)) return "Le patient a demandé de limiter l'usage d'un de ces dossiers : ils ne peuvent pas être réunis.";
  if (both.some((patient) => patient.partage_en_cours)) return "Le partage d'un de ces dossiers est en train de changer. Terminez-le d'abord, sous « Identité ».";
  if ((keep.cabinet_id === '') !== (other.cabinet_id === '')) return "Le patient refuse le partage dans un seul de ces dossiers. Notez d'abord le même choix dans les deux, sous « Identité ».";
  const [home, otherHome] = both.map((patient) => patient.cabinet_id || keeperOf(patient) || user.id);
  if (home !== otherHome) return "Un de ces dossiers n'est pas encore rattaché au cabinet. L'administrateur le fait dans Utilisateurs, onglet Cabinets.";
  // Un numéro provisoire (« bis »), puis le vrai : tout le reste est alors pareil, adresse et naissance comprises.
  if (hasTwoNumbers(keep, other) && !isSameButNumber(keep, other)) return 'Ces dossiers ont deux numéros nationaux différents : ce sont deux personnes.';
  return '';
}

const INVERSE: Record<string, string> = { PARENT: 'ENFANT', ENFANT: 'PARENT', GRAND_PARENT: 'PETIT_ENFANT', PETIT_ENFANT: 'GRAND_PARENT', TUTEUR: 'SOUS_TUTELLE', SOUS_TUTELLE: 'TUTEUR' };

/**
 * Liens de famille des deux dossiers. À effacer : ceux qui lieraient le patient à lui-même, et ceux qui diraient deux
 * fois la même chose de la même personne. À déplacer : les autres liens de l'autre dossier.
 */
export function sortLinks(links: Row[], keepId: string, otherId: string): { drop: Row[]; move: Row[] } {
  const isOurs = (id: unknown) => id === keepId || id === otherId;
  const isSelf = (link: Row) => isOurs(link.patient_id) && isOurs(link.related_patient_id);
  /** Qui est l'autre personne, et ce qu'elle est pour ce patient. */
  const meaning = (link: Row): string => (isOurs(link.patient_id)
    ? [link.related_patient_id || `${low(link.related_name)} ${contactKey(link.related_phone)}`, link.relation, low(link.relation_note)]
    : [link.patient_id, INVERSE[link.relation] || link.relation, low(link.relation_note)]).join('|');
  const [drop, others] = [links.filter(isSelf), links.filter((link) => !isSelf(link))];
  const isKept = (link: Row) => link.patient_id === keepId || link.related_patient_id === keepId;
  const known = new Set(others.filter(isKept).map(meaning));
  const move: Row[] = [];
  for (const link of others.filter((one) => !isKept(one))) {
    if (known.has(meaning(link))) drop.push(link);
    else { known.add(meaning(link)); move.push(link); }
  }
  return { drop, move };
}

/** Listes à relire d'un coup d'œil : la même allergie n'y figure pas deux fois. Ailleurs, deux fiches pareilles sont deux moments. */
export const FACTS = ['Allergy', 'MedicalHistory', 'Vaccination', 'CareTrajectory', 'Pregnancy'];
const TECHNICAL = ['id', 'patient_id', 'cabinet_id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'import_ref', 'creation_ref', 'dossier_medecin', 'medecin_email'];
const contentKey = (record: Row): string => JSON.stringify(Object.entries(record)
  .filter(([field, value]) => !TECHNICAL.includes(field) && !isEmpty(value)).map(([field, value]) => [field, typeof value === 'string' ? low(value) : value]).sort());
/** Fiches dont la fiche gardée a déjà la copie exacte. Elles restent dans le dossier archivé. */
export const twinsIn = (kept: Row[], others: Row[]): Row[] => {
  const known = new Set(kept.map(contentKey));
  return others.filter((record) => known.has(contentKey(record)));
};

const KINDS: [string, string[]][] = [
  ['Consultations', ['Consultation', 'ConsultationNote', 'ClinicalNote']],
  ['Ordonnances', ['Prescription', 'EPrescription', 'PrescriptionReminder', 'PrescriptionRenewalRequest', 'ChapterIVRequest']],
  ['Allergies et antécédents', ['Allergy', 'MedicalHistory']],
  ['Vaccins', ['Vaccination']],
  ['Résultats de labo', ['LabResult']],
  ['Mesures', ['VitalSigns', 'GrowthMeasurement']],
  ['Soins infirmiers', ['NursingCare', 'NursingOrder']],
  ['Documents', ['Document', 'PatientDocument', 'SecureDocument', 'MedicalReport', 'MedexCertificate', 'Annexe82', 'GeneratedReport', 'FollowUpReport', 'Sumehr']],
  ['Rendez-vous', ['RendezVous']],
  ['Factures et paiements', OFFICE_ENTITIES.filter((name) => name !== 'PatientRightsRequest')],
  ['Liens de famille', ['FamilyLink']],
];
export const OTHER_KIND = 'Autres fiches';
export const KIND_LABELS = [...KINDS.map(([label]) => label), OTHER_KIND];
/** Genre d'une fiche, pour la compter. Une facture ou un brouillon que ce médecin ne lit pas n'est pas nommé. */
export const kindOf = (entity: string, record: Row, user: Row): string => {
  const isHidden = record.created_by_id !== user.id && ((OFFICE_ENTITIES.includes(entity) && user.role !== 'admin') || record.statut === 'Brouillon');
  return (!isHidden && KINDS.find(([, names]) => names.includes(entity))?.[0]) || OTHER_KIND;
};
