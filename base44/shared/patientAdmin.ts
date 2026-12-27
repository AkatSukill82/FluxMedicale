/**
 * Partie administrative d'un dossier : ce que le secrétariat crée et corrige, et rien d'autre.
 *
 * L'écran envoie les cases du formulaire, jamais la fiche : chaque case est un texte, vérifié ici, puis rangé
 * dans la fiche que le serveur vient de lire. Une case inconnue fait refuser toute la demande.
 *
 * Le rangement double celui de src/components/patients/patientFields.js, que le serveur ne peut pas importer ;
 * tests/unit/patientAdmin.test.js vérifie qu'ils concordent.
 */
import { brusselsDate } from './brussels.ts';
import { isValidNiss, normalizeNiss } from './niss.ts';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
type Fields = Record<string, string>;

export const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

/** Ce que le secrétariat reçoit d'un dossier. Tout champ médical reste sur le serveur. */
export const ADMIN_VIEW = ['id', 'name', 'birthDate', 'gender', 'identifier', 'telecom', 'address', 'langue', 'mutuelle', 'numero_mutuelle', 'statut', 'cabinet_id', 'created_date'];

const isPastDay = (value: string): boolean => {
  const date = /^(19|20)\d{2}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  // Le 31 février devient le 3 mars : la date relue n'est alors plus la même.
  return !!date && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value <= brusselsDate();
};
const isPhone = (value: string): boolean => /^\+?\d{8,15}$/.test(value.replace(/[\s\-()./]/g, ''));

type Rule = { max: number; accepts?: (value: string) => boolean; error?: string };
const PHONE: Rule = { max: 30, accepts: isPhone, error: 'Un numéro de téléphone est incomplet.' };
/** Cases admises, dans l'ordre du formulaire. `accepts` ne juge pas une case vidée. */
const RULES = new Map<string, Rule>([
  ['family', { max: 100 }],
  ['given', { max: 100 }],
  ['birthDate', { max: 10, accepts: isPastDay, error: 'La date de naissance est incorrecte.' }],
  ['gender', { max: 10, accepts: (value) => ['female', 'male', 'other', 'unknown'].includes(value), error: 'Choisissez le sexe dans la liste.' }],
  ['niss', { max: 15, accepts: (value) => isValidNiss(value.replace(/[.\-\s]/g, '')), error: 'Ce numéro national est incorrect.' }],
  ['street', { max: 200 }],
  ['postalCode', { max: 12 }],
  ['city', { max: 100 }],
  ['country', { max: 2, accepts: (value) => /^[A-Z]{2}$/.test(value), error: 'Choisissez le pays dans la liste.' }],
  ['mobile', PHONE],
  ['phone', PHONE],
  ['email', { max: 254, accepts: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), error: 'Cette adresse e-mail est incomplète.' }],
  ['langue', { max: 2, accepts: (value) => ['fr', 'nl', 'en'].includes(value), error: 'Choisissez la langue dans la liste.' }],
  ['mutuelle', { max: 100 }],
  ['numero_mutuelle', { max: 50 }],
]);
export const ADMIN_FIELDS = [...RULES.keys()];
/** Un dossier n'existe pas sans elles : on les corrige, on ne les vide pas. */
const REQUIRED: Record<string, string> = { family: 'Indiquez le nom.', birthDate: 'Indiquez la date de naissance.' };

/** Cases vérifiées, ou la raison du refus. */
export function readAdminFields(value: unknown, { isNew }: { isNew: boolean }): { fields?: Fields; error?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'La demande est incomplète.' };
  const fields: Fields = {};
  for (const [name, raw] of Object.entries(value)) {
    const rule = RULES.get(name);
    if (!rule) return { error: "Le secrétariat ne change que l'identité, les coordonnées et la mutuelle." };
    // deno-lint-ignore no-control-regex
    if (typeof raw !== 'string' || /[\u0000-\u001f]/.test(raw)) return { error: 'Une case contient un texte illisible.' };
    const text = raw.trim();
    if (text.length > rule.max) return { error: 'Un texte est trop long.' };
    if (text && rule.accepts && !rule.accepts(text)) return { error: rule.error! };
    fields[name] = text;
  }
  for (const [name, error] of Object.entries(REQUIRED)) if (isNew ? !fields[name] : fields[name] === '') return { error };
  return { fields };
}

export const officialName = (patient: Row): Row | undefined => patient.name?.find((n: Row) => n.use === 'official') || patient.name?.[0];
export const streetOf = (address?: Row): string => (address?.line || []).filter(Boolean).join(', ');
const isMobileNumber = (value: unknown): boolean => /^(\+32|0032|0)4\d{8}$/.test(String(value || '').replace(/[^\d+]/g, ''));

const nameValue = (patient: Row, { family, given }: Fields): Row[] => {
  const current = officialName(patient);
  const name = {
    ...current, use: 'official', family: family ?? current?.family ?? '',
    given: given === undefined || given === (current?.given || []).join(' ') ? current?.given || [] : [given].filter(Boolean),
  };
  return patient.name?.length ? patient.name.map((n: Row) => (n === current ? name : n)) : [name];
};

/** Le GSM, l'autre numéro et l'e-mail montrés dans la fiche, puis le reste. */
export function contactsOf(patient: Row): { mobile?: Row; phone?: Row; email?: Row; others: Row[] } {
  const all: Row[] = (patient.telecom || []).filter(Boolean);
  const phones = all.filter((c) => c.system === 'phone' && c.use !== 'old');
  const mobile = phones.find((c) => c.use === 'mobile') || phones.find((c) => isMobileNumber(c.value));
  const phone = phones.find((c) => c !== mobile);
  const email = all.find((c) => c.system === 'email');
  return { mobile, phone, email, others: all.filter((c) => c !== mobile && c !== phone && c !== email) };
}

const contactValue = (patient: Row, fields: Fields): Row[] => {
  const { mobile, phone, email, others } = contactsOf(patient);
  const now = { mobile: mobile?.value, phone: phone?.value, email: email?.value, ...fields };
  // Le GSM en premier : c'est celui que montrent la liste et les rappels.
  return [
    now.mobile && { ...mobile, system: 'phone', use: 'mobile', value: now.mobile },
    now.phone && { use: 'home', ...phone, system: 'phone', value: now.phone },
    now.email && { use: 'home', ...email, system: 'email', value: now.email },
    ...others,
  ].filter(Boolean) as Row[];
};

const addressValue = (patient: Row, fields: Fields): Row[] => {
  const [current, ...others]: Row[] = patient.address || [];
  const { street, postalCode, city, country } = {
    street: streetOf(current), postalCode: current?.postalCode || '', city: current?.city || '', country: current?.country || 'BE', ...fields,
  };
  if (![street, postalCode, city].some(Boolean)) return others;
  const line = street === streetOf(current) ? current?.line || [] : [street].filter(Boolean);
  return [{ ...current, line, postalCode, city, country }, ...others];
};

const identifierValue = (patient: Row, { niss }: Fields): Row[] => [
  ...(niss ? [{ system: SSIN_SYSTEM, value: normalizeNiss(niss) }] : []),
  ...(patient.identifier || []).filter((id: Row) => id.system !== SSIN_SYSTEM),
];

/** Champs de la fiche Patient, et les cases dont ils viennent. */
const TARGETS: Record<string, [string[], (patient: Row, fields: Fields) => unknown]> = {
  name: [['family', 'given'], nameValue],
  birthDate: [['birthDate'], (_, { birthDate }) => birthDate],
  gender: [['gender'], (_, { gender }) => gender || 'unknown'],
  identifier: [['niss'], identifierValue],
  address: [['street', 'postalCode', 'city', 'country'], addressValue],
  telecom: [['mobile', 'phone', 'email'], contactValue],
  langue: [['langue'], (_, { langue }) => langue || 'fr'],
  mutuelle: [['mutuelle'], (_, { mutuelle }) => mutuelle],
  numero_mutuelle: [['numero_mutuelle'], (_, { numero_mutuelle: number }) => number],
};

const isEmpty = (value: unknown): boolean => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);

/** Ce que ces cases changent dans la fiche, ou `{}`. Les autres noms, numéros, adresses et identifiants restent. */
export function adminChanges(patient: Row, fields: Fields): Row {
  return Object.fromEntries(Object.entries(TARGETS)
    .filter(([, [names]]) => names.some((name) => name in fields))
    .map(([target, [, valueOf]]) => [target, valueOf(patient, fields)])
    .filter(([target, value]) => {
      const current = patient[target as string];
      return isEmpty(value) ? !isEmpty(current) : JSON.stringify(value) !== JSON.stringify(current);
    }));
}

/** Un code postal belge a quatre chiffres. Vérifié sur l'adresse complète : la case du pays n'est pas toujours envoyée. */
export const hasWrongPostalCode = (fields: Fields, changes: Row): boolean =>
  !!fields.postalCode && changes.address?.[0]?.country === 'BE' && !/^\d{4}$/.test(fields.postalCode);
