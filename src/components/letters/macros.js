import { addDays, differenceInYears, format, isValid, parseISO } from 'date-fns';
import { dateLocale } from '../../i18n/dateLocale.js';
import { LANG } from '../../i18n/language.js';
import { tr } from '../../i18n/translate.js';
import { formatInami } from '../../lib/inami.js';
import { formatCents } from '../../lib/money.js';
import { paperName } from '../../lib/names.js';
import { findSpecialty } from '../../data/specialites.js';

/**
 * Les macros : des champs que chaque lettre remplit seule, avec les données du patient
 * auquel elle est destinée et du médecin qui l'envoie.
 *
 * Une macro absente du dossier rend une valeur vide : la lettre est alors signalée avant
 * l'impression, jamais imprimée avec un trou sans prévenir.
 */

const SSIN = /ssin/i;
/** Avant cet âge, le courrier est adressé aux parents. */
const PARENTS_UNTIL = 16;

const day = (value) => {
  const date = typeof value === 'string' ? parseISO(value) : value;
  return date && isValid(date) ? date : null;
};
/** « 1er janvier », mais « 1 januari ». */
const first = (text) => (LANG === 'fr' ? text.replace(/(^| )1 /, '$11er ') : text);
const long = (value) => (day(value) ? first(format(day(value), 'd MMMM yyyy', { locale: dateLocale })) : '');
const short = (value) => (day(value) ? format(day(value), 'dd/MM/yyyy') : '');
const lines = (...parts) => parts.filter(Boolean).join('\n');
const words = (...parts) => parts.filter(Boolean).join(' ');

const nameOf = (patient) => {
  const name = patient?.name?.find((n) => n.use === 'official') || patient?.name?.[0] || {};
  return { first: name.given?.[0] || '', last: name.family || '' };
};
const fullName = (patient) => words(nameOf(patient).first, nameOf(patient).last);
/** Par nom de famille, comme dans un classeur. */
export const byName = (a, b) => words(nameOf(a).last, nameOf(a).first).localeCompare(words(nameOf(b).last, nameOf(b).first), 'fr');
const addressOf = (patient) => patient?.address?.find((a) => a.use === 'home') || patient?.address?.[0] || {};
const street = (patient) => (addressOf(patient).line || []).filter(Boolean).join(' ');
const town = (patient) => words(addressOf(patient).postalCode, addressOf(patient).city);
const country = (patient) => {
  const value = addressOf(patient).country || '';
  return /^(be|bel|belgi)/i.test(value) ? '' : value;
};
const phones = (patient) => (patient?.telecom || []).filter((t) => t.system === 'phone' && t.value && t.use !== 'old');
const age = (patient, today) => (day(patient?.birthDate) ? differenceInYears(today, day(patient.birthDate)) : null);
const isChild = ({ patient, today }) => age(patient, today) !== null && age(patient, today) < PARENTS_UNTIL;
const byGender = (patient, male, female, unknown) => ({ male, female })[patient?.gender] || unknown;

/** « Rue du Chêne 2, 5000 Namur » : la commune suit le code postal. */
const townOf = (address) => /\b\d{4}\s+([^\d,\n]+)/.exec(address || '')?.[1].trim() || '';
const iban = (value) => (value || '').replace(/\s/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
const niss = (value) => {
  const digits = (value || '').replace(/\D/g, '');
  return digits.length === 11 ? digits.replace(/^(\d{2})(\d{2})(\d{2})(\d{3})(\d{2})$/, '$1.$2.$3-$4.$5') : value || '';
};

/** La signature est une image : elle se place à part, voir `signLetter`. */
export const SIGNATURE = 'medecin.signature';

/**
 * `needs` : fiches à lire en plus du patient. `level` : « medical » et « billing » ne sont
 * proposées qu'aux personnes qui ont accès à ces données.
 */
export const MACROS = {
  'patient.destinataire': { group: 'Patient', label: 'Destinataire', hint: 'M. Marc Dubois, ou « Aux parents de… » avant 16 ans', value: (c) => (isChild(c) ? tr(`Aux parents de ${fullName(c.patient)}`) : words(fullName(c.patient) && byGender(c.patient, 'M.', 'Mme', ''), fullName(c.patient))) },
  'patient.adresse': { group: 'Patient', label: 'Adresse complète', hint: 'Rue, code postal et commune', value: (c) => (street(c.patient) && town(c.patient) ? lines(street(c.patient), town(c.patient), country(c.patient)) : '') },
  'patient.appel': { group: 'Patient', label: 'Formule d’appel', hint: 'Madame, Monsieur ou Chers parents', value: (c) => tr(isChild(c) ? 'Chers parents' : byGender(c.patient, 'Monsieur', 'Madame', 'Madame, Monsieur')) },
  'patient.prenom': { group: 'Patient', label: 'Prénom', value: (c) => nameOf(c.patient).first },
  'patient.nom': { group: 'Patient', label: 'Nom', value: (c) => nameOf(c.patient).last },
  'patient.nom_complet': { group: 'Patient', label: 'Prénom et nom', value: (c) => fullName(c.patient) },
  'patient.naissance': { group: 'Patient', label: 'Date de naissance', value: (c) => short(c.patient?.birthDate) },
  'patient.age': { group: 'Patient', label: 'Âge', hint: 'Par exemple « 67 ans »', value: (c) => { const n = age(c.patient, c.today); return n === null ? '' : tr(`${n} ${n > 1 ? 'ans' : 'an'}`); } },
  'patient.ne': { group: 'Patient', label: 'né / née', value: (c) => tr(byGender(c.patient, 'né', 'née', 'né(e)')) },
  'patient.niss': { group: 'Patient', label: 'Numéro national', value: (c) => niss(c.patient?.identifier?.find((i) => SSIN.test(i?.system || ''))?.value) },
  'patient.rue': { group: 'Patient', label: 'Rue et numéro', value: (c) => street(c.patient) },
  'patient.commune': { group: 'Patient', label: 'Code postal et commune', value: (c) => town(c.patient) },
  'patient.telephone': { group: 'Patient', label: 'Téléphone', value: (c) => (phones(c.patient).find((t) => t.use === 'mobile') || phones(c.patient)[0])?.value || '' },
  'patient.email': { group: 'Patient', label: 'E-mail', value: (c) => (c.patient?.telecom || []).find((t) => t.system === 'email' && t.value)?.value || '' },
  'patient.mutuelle': { group: 'Patient', label: 'Mutuelle', value: (c) => c.patient?.mutuelle || '' },
  'patient.affiliation': { group: 'Patient', label: 'Numéro d’affiliation', value: (c) => c.patient?.numero_mutuelle || '' },
  'patient.medecin_traitant': { group: 'Patient', label: 'Médecin traitant', hint: 'Le généraliste noté dans la fiche', value: (c) => c.patient?.attending_physician || '' },

  'medecin.nom': { group: 'Médecin', label: 'Nom du médecin', value: (c) => paperName(c.doctor) },
  [SIGNATURE]: { group: 'Médecin', label: 'Signature', hint: 'L’image de Paramètres ; sinon, la place pour signer', value: () => '' },
  'medecin.specialite': { group: 'Médecin', label: 'Spécialité', value: (c) => tr(findSpecialty(c.doctor?.specialite)?.label || c.doctor?.specialite || '') },
  'medecin.inami': { group: 'Médecin', label: 'Numéro INAMI', value: (c) => formatInami(c.doctor?.numero_inami) },
  'medecin.adresse': { group: 'Médecin', label: 'Adresse du cabinet', value: (c) => (c.doctor?.adresse_cabinet || '').trim() },
  'medecin.ville': { group: 'Médecin', label: 'Commune du cabinet', hint: 'Pour « Namur, le 24 décembre 2026 »', value: (c) => townOf(c.doctor?.adresse_cabinet) },
  'medecin.telephone': { group: 'Médecin', label: 'Téléphone du cabinet', value: (c) => c.doctor?.telephone_cabinet || '' },
  'medecin.email': { group: 'Médecin', label: 'E-mail du médecin', value: (c) => c.doctor?.email || '' },
  'medecin.iban': { group: 'Médecin', label: 'Numéro de compte (IBAN)', value: (c) => iban(c.doctor?.iban) },
  'medecin.bic': { group: 'Médecin', label: 'BIC', value: (c) => c.doctor?.bic || '' },

  'date.jour': { group: 'Date', label: 'Date du jour', hint: '24 décembre 2026', value: (c) => long(c.today) },
  'date.court': { group: 'Date', label: 'Date du jour, en chiffres', hint: '24/12/2026', value: (c) => short(c.today) },
  'date.echeance': { group: 'Date', label: 'Dans 30 jours', hint: 'Pour une échéance', value: (c) => long(addDays(c.today, 30)) },
  'date.annee': { group: 'Date', label: 'Année', value: (c) => format(c.today, 'yyyy') },

  'rdv.date': { group: 'Rendez-vous', label: 'Date du prochain rendez-vous', needs: 'appointments', value: (c) => (c.data?.appointment ? first(format(day(c.data.appointment.date), 'EEEE d MMMM yyyy', { locale: dateLocale })) : '') },
  'rdv.heure': { group: 'Rendez-vous', label: 'Heure du prochain rendez-vous', needs: 'appointments', value: (c) => c.data?.appointment?.heure_debut || '' },

  'facture.du': { group: 'Paiement', label: 'Montant à payer', needs: 'invoices', level: 'billing', value: (c) => (c.data?.due ? formatCents(c.data.due) : '') },
  'facture.liste': { group: 'Paiement', label: 'Factures à payer', hint: 'Une ligne par facture', needs: 'invoices', level: 'billing', value: (c) => lines(...(c.data?.invoices || []).map((i) => tr(`${i.label} du ${short(i.date)} : ${formatCents(i.due)}`))) },
  'facture.numeros': { group: 'Paiement', label: 'Communication du virement', hint: 'Les numéros des factures', needs: 'invoices', level: 'billing', value: (c) => (c.data?.invoices || []).map((i) => i.label).join(', ') },

  'dossier.problemes': { group: 'Dossier médical', label: 'Antécédents et problèmes', needs: 'medical', level: 'medical', value: (c) => lines(...(c.data?.problems || [])) },
  'dossier.traitements': { group: 'Dossier médical', label: 'Traitements en cours', needs: 'medical', level: 'medical', value: (c) => lines(...(c.data?.treatments || [])) },
  'dossier.allergies': { group: 'Dossier médical', label: 'Allergies', needs: 'medical', level: 'medical', value: (c) => c.data?.allergies || '' },

  'consultation.date': { group: 'Dernière consultation', label: 'Date de la consultation', needs: 'consultation', level: 'medical', value: (c) => long(c.data?.consultation?.date_consultation) },
  'consultation.motif': { group: 'Dernière consultation', label: 'Motif', needs: 'consultation', level: 'medical', value: (c) => c.data?.consultation?.motif || '' },
  'consultation.anamnese': { group: 'Dernière consultation', label: 'Anamnèse', needs: 'consultation', level: 'medical', value: (c) => c.data?.consultation?.anamnese || '' },
  'consultation.examen': { group: 'Dernière consultation', label: 'Examen', needs: 'consultation', level: 'medical', value: (c) => c.data?.consultation?.examen_clinique || '' },
  'consultation.diagnostic': { group: 'Dernière consultation', label: 'Diagnostic', needs: 'consultation', level: 'medical', value: (c) => c.data?.consultation?.diagnostic || '' },
  'consultation.traitement': { group: 'Dernière consultation', label: 'Traitement et suivi', needs: 'consultation', level: 'medical', value: (c) => c.data?.consultation?.prescriptions || '' },
};

export const OWN = 'perso.';
export const isOwnMacro = (key) => key.startsWith(OWN);

/** Nom affiché : celui de la macro, ou celui gardé dans la lettre si elle n'existe plus. */
export const labelOf = (key, own = [], fallback = '') => (MACROS[key] ? tr(MACROS[key].label)
  : own.find((m) => OWN + m.id === key)?.name || fallback || tr('Champ inconnu'));

/**
 * Valeur d'une macro pour une lettre.
 *
 * @param {string} key
 * @param {{ patient?, doctor?, today: Date, data?, own?: Array, answers?: object }} context
 *   `own` : macros créées par le médecin ; `answers` : réponses données à l'impression à
 *   celles qu'il a laissées vides
 */
export function valueOf(key, context) {
  if (isOwnMacro(key)) {
    const macro = (context.own || []).find((m) => OWN + m.id === key);
    return (macro?.text || context.answers?.[key] || '').trim();
  }
  return MACROS[key]?.value(context) || '';
}

/** Macros placées dans une lettre, chacune une fois, dans l'ordre du texte. */
export function macrosIn(json) {
  const found = new Map();
  const visit = (node) => {
    if (node?.type === 'macro') found.set(node.attrs.key, node.attrs.label);
    (node?.content || []).forEach(visit);
  };
  visit(json);
  return [...found].map(([key, label]) => ({ key, label }));
}

/** La lettre change-t-elle d'un patient à l'autre ? */
export const needsPatient = (keys) => keys.some((key) => !isOwnMacro(key) && MACROS[key] && !['Médecin', 'Date'].includes(MACROS[key].group));

const isAllowed = (macro, rights) => !macro.level || !!rights[macro.level];
/**
 * Fiches à lire pour ces macros. Une lettre partagée peut contenir une macro médicale : elle
 * reste vide pour une personne qui n'a pas accès à ces données.
 */
export const needsOf = (keys, rights) => [...new Set(keys.map((key) => MACROS[key]).filter((macro) => macro?.needs && isAllowed(macro, rights)).map(({ needs }) => needs))].sort();

/** Macros que cette personne peut placer, par groupe. */
export const macroGroups = (rights) => {
  const groups = new Map();
  Object.entries(MACROS).forEach(([key, macro]) => {
    if (!isAllowed(macro, rights)) return;
    if (!groups.has(macro.group)) groups.set(macro.group, []);
    groups.get(macro.group).push({ key, ...macro });
  });
  return [...groups].map(([group, macros]) => ({ group, macros }));
};

/**
 * Ce qui manque avant d'imprimer : pour chaque macro sans valeur, les lettres concernées.
 *
 * @param {Array<{key, label}>} macros
 * @param {Array<{ id, context }>} letters
 */
export const missingValues = (macros, letters) => macros
  .filter(({ key }) => key !== SIGNATURE)
  .map(({ key, label }) => ({ key, label, letters: letters.filter(({ context }) => !valueOf(key, context)).map(({ id }) => id) }))
  .filter(({ letters: list }) => list.length);

export { paperName as doctorName, fullName as patientFullName, iban as formatIban, formatInami };
