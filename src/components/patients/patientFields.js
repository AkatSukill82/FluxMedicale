import { languageOf } from '../../lib/patientEmailText.js';
import { nissValidator } from '../eid/nissValidator.js';
import { validateEmail, validatePhone } from '../utils/validators.js';
import { LANG } from '../../i18n/language.js';

/**
 * Entre la fiche Patient et le formulaire : ce qui s'affiche, ce qui est accepté, ce qui s'enregistre.
 * Un dossier peut porter plusieurs noms, numéros ou adresses : seul celui affiché change.
 */

export const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

export const EMPTY_FORM = {
  family: '', given: '', birthDate: '', gender: 'unknown', niss: '',
  street: '', postalCode: '', city: '', country: 'BE',
  mobile: '', phone: '', email: '', langue: 'fr',
  mutuelle: '', numero_mutuelle: '', attending_physician: '',
  trusted_name: '', trusted_relation: '', trusted_phone: '',
  care_wishes: '', allergies: '', dmg: '',
};

/** Où est le DMG : l'identifiant du médecin qui le tient, ou l'une de ces deux réponses. Vide : pas noté. */
export const DMG_HERE = 'cabinet';
export const DMG_ELSEWHERE = 'ailleurs';

/** Cases que le secrétariat remplit : rien de médical. Le serveur a la même liste (base44/shared/patientAdmin.ts) et refuse le reste. */
export const OFFICE_FIELDS = [
  'family', 'given', 'birthDate', 'gender', 'niss', 'street', 'postalCode', 'city', 'country', 'mobile', 'phone', 'email', 'langue', 'mutuelle', 'numero_mutuelle',
];

/** Celles de ces cases qui ont changé, à envoyer au serveur. */
export const officeFields = (form, before = EMPTY_FORM) => Object.fromEntries(OFFICE_FIELDS
  .map((name) => [name, form[name].trim()]).filter(([name, value]) => value !== before[name].trim()));

const officialName = (patient) => patient.name?.find((n) => n.use === 'official') || patient.name?.[0];
export const nissOf = (patient) => patient.identifier?.find((id) => id.system === SSIN_SYSTEM)?.value || '';

const digits = (value) => String(value || '').replace(/[^\d+]/g, '');
const isMobileNumber = (value) => /^(\+32|0032|0)4\d{8}$/.test(digits(value));

/** Le GSM, l'autre numéro et l'e-mail du formulaire, puis le reste, qui se lit mais ne change pas ici. */
function contactsOf(patient) {
  const all = (patient.telecom || []).filter(Boolean);
  const phones = all.filter((c) => c.system === 'phone' && c.use !== 'old');
  const mobile = phones.find((c) => c.use === 'mobile') || phones.find((c) => isMobileNumber(c.value));
  const phone = phones.find((c) => c !== mobile);
  const email = all.find((c) => c.system === 'email');
  return { mobile, phone, email, others: all.filter((c) => ![mobile, phone, email].includes(c)) };
}
export const otherContacts = (patient) => contactsOf(patient).others.map((c) => c.value).filter(Boolean);

const streetOf = (address) => (address?.line || []).filter(Boolean).join(', ');

export function formFromPatient(patient) {
  const name = officialName(patient);
  const address = patient.address?.[0];
  const contacts = contactsOf(patient);
  return {
    family: name?.family || '',
    given: (name?.given || []).join(' '),
    birthDate: patient.birthDate?.slice(0, 10) || '',
    gender: patient.gender || 'unknown',
    niss: nissOf(patient),
    street: streetOf(address),
    postalCode: address?.postalCode || '',
    city: address?.city || '',
    country: address?.country || 'BE',
    mobile: contacts.mobile?.value || '',
    phone: contacts.phone?.value || '',
    email: contacts.email?.value || '',
    langue: languageOf(patient),
    mutuelle: patient.mutuelle || '',
    numero_mutuelle: patient.numero_mutuelle || '',
    attending_physician: patient.attending_physician || '',
    trusted_name: patient.trusted_person?.name || '',
    trusted_relation: patient.trusted_person?.relation || '',
    trusted_phone: patient.trusted_person?.phone || '',
    care_wishes: patient.care_wishes || '',
    allergies: patient.allergies || '',
    dmg: patient.dmg_au_cabinet ? patient.dmg_medecin_id || DMG_HERE : patient.dmg_au_cabinet === false ? DMG_ELSEWHERE : '',
  };
}

/**
 * Ce qui empêche d'enregistrer, champ par champ. Une ancienne valeur erronée n'empêche pas de
 * corriger le reste : seul ce qui vient d'être changé est vérifié.
 */
export function checkPatientForm(form, before = EMPTY_FORM, today = new Date()) {
  const errors = {};
  const isNew = (field) => form[field].trim() && form[field].trim() !== before[field].trim();
  if (!form.family.trim()) errors.family = 'Indiquez le nom.';
  if (!form.birthDate) errors.birthDate = 'Indiquez la date de naissance.';
  else if (new Date(form.birthDate) > today) errors.birthDate = 'Cette date est dans le futur.';
  if (isNew('niss')) {
    const { isValid, error } = nissValidator.validate(form.niss);
    if (!isValid) errors.niss = error || 'Ce numéro national est incorrect.';
  }
  if (isNew('postalCode') && form.country === 'BE' && !/^\d{4}$/.test(form.postalCode.trim())) errors.postalCode = 'Quatre chiffres.';
  if (isNew('email') && !validateEmail(form.email.trim())) errors.email = 'Cette adresse e-mail est incomplète.';
  for (const field of ['mobile', 'phone', 'trusted_phone']) {
    if (isNew(field) && !validatePhone(form[field])) errors[field] = 'Ce numéro est incomplet.';
  }
  return errors;
}

/** Prénoms : ceux du dossier restent séparés tant qu'ils n'ont pas changé. */
const givenNames = (text, current) => (text === (current?.given || []).join(' ') ? current?.given || [] : [text].filter(Boolean));

const nameValue = (patient, form) => {
  const current = officialName(patient);
  const name = { ...current, use: 'official', family: form.family, given: givenNames(form.given, current) };
  return patient.name?.length ? patient.name.map((n) => (n === current ? name : n)) : [name];
};

const contactValue = (patient, form) => {
  const { mobile, phone, email, others } = contactsOf(patient);
  // Le GSM en premier : c'est celui que montrent la liste et les rappels.
  return [
    form.mobile && { ...mobile, system: 'phone', use: 'mobile', value: form.mobile },
    form.phone && { use: 'home', ...phone, system: 'phone', value: form.phone },
    form.email && { use: 'home', ...email, system: 'email', value: form.email },
    ...others,
  ].filter(Boolean);
};

const addressValue = (patient, form) => {
  const [current, ...others] = patient.address || [];
  if (![form.street, form.postalCode, form.city].some(Boolean)) return others;
  const line = form.street === streetOf(current) ? current?.line || [] : [form.street].filter(Boolean);
  return [{ ...current, line, postalCode: form.postalCode, city: form.city, country: form.country }, ...others];
};

const identifierValue = (patient, form) => {
  const niss = nissValidator.normalize(form.niss);
  return [
    ...(niss ? [{ system: SSIN_SYSTEM, value: niss }] : []),
    ...(patient.identifier || []).filter((id) => id.system !== SSIN_SYSTEM),
  ];
};

/** Champs de la fiche Patient, et les cases du formulaire dont ils viennent. */
const TARGETS = {
  name: [['family', 'given'], nameValue],
  birthDate: [['birthDate'], (_, form) => form.birthDate],
  gender: [['gender'], (_, form) => form.gender],
  identifier: [['niss'], identifierValue],
  address: [['street', 'postalCode', 'city', 'country'], addressValue],
  telecom: [['mobile', 'phone', 'email'], contactValue],
  langue: [['langue'], (_, form) => form.langue],
  mutuelle: [['mutuelle'], (_, form) => form.mutuelle],
  numero_mutuelle: [['numero_mutuelle'], (_, form) => form.numero_mutuelle],
  attending_physician: [['attending_physician'], (_, form) => form.attending_physician],
  trusted_person: [['trusted_name', 'trusted_relation', 'trusted_phone'], (_, form) => ({ name: form.trusted_name, phone: form.trusted_phone, relation: form.trusted_relation })],
  care_wishes: [['care_wishes'], (_, form) => form.care_wishes],
  allergies: [['allergies'], (_, form) => form.allergies],
  dmg_au_cabinet: [['dmg'], (_, form) => form.dmg !== DMG_ELSEWHERE],
  dmg_medecin_id: [['dmg'], (_, form) => ([DMG_HERE, DMG_ELSEWHERE].includes(form.dmg) ? '' : form.dmg)],
};

/**
 * Ce qui a changé, prêt à enregistrer. Le reste n'est pas renvoyé : un collègue a pu, entre-temps,
 * compléter les allergies ou le numéro.
 *
 * @param {object} patient  dossier actuel
 * @param {object} form     saisie
 * @param {object} [before] formulaire au début de la saisie
 */
export function patientChanges(patient, form, before = EMPTY_FORM) {
  const clean = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]));
  return Object.fromEntries(Object.entries(TARGETS)
    .filter(([, [fields]]) => fields.some((field) => clean[field] !== before[field].trim()))
    .map(([target, [, valueOf]]) => [target, valueOf(patient, clean)]));
}

const plain = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const addressKey = (address) => [streetOf(address), address?.postalCode, address?.city].map(plain).join('|');

/** Même rue et numéro, même commune. Sans rue, on ne peut pas dire que deux personnes vivent ensemble. */
export const isSameAddress = (one, other) => !!streetOf(one) && !!one.city && addressKey(one) === addressKey(other);

/** « Rue des Tilleuls 14, 5000 Namur », avec le pays s'il n'est pas la Belgique. */
export const addressText = ({ street, postalCode, city, country }) => [
  street, [postalCode, city].filter(Boolean).join(' '), country && country !== 'BE' && (street || city) ? countryName(country) : '',
].filter(Boolean).join(', ');

const NAMES = new Intl.DisplayNames([LANG], { type: 'region' });
const COUNTRY_CODES = ['BE', 'FR', 'LU', 'NL', 'DE', 'AT', 'BG', 'CH', 'CY', 'CZ', 'DK', 'EE', 'ES', 'FI', 'GB', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LV', 'MA', 'MT', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'TR'];
/** Un ancien dossier peut contenir le pays en toutes lettres. */
export const countryName = (code) => (/^[A-Z]{2}$/.test(code) ? NAMES.of(code) : code);

/** Pays proposés : les voisins d'abord, puis par ordre alphabétique ; celui du dossier y est toujours. */
export const countryChoices = (current) => {
  const codes = current && !COUNTRY_CODES.includes(current) ? [...COUNTRY_CODES, current] : COUNTRY_CODES;
  const [neighbours, rest] = [codes.slice(0, 5), codes.slice(5)];
  return [...neighbours, ...rest.sort((a, b) => countryName(a).localeCompare(countryName(b), 'fr'))].map((code) => [code, countryName(code)]);
};
