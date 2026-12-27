/** Rapproche les patients d'un fichier et ceux déjà dans l'app. Rien n'est écrit ici. */
import { SSIN_SYSTEM, plain, readNiss } from './parse/values.js';

/** Reprise commencée mais pas finie : la clé du dossier garde ce signe jusqu'au dernier élément. */
export const UNFINISHED = '~';

export const officialName = (patient) => patient?.name?.find((n) => n.use === 'official') || patient?.name?.[0];
export const nissOf = (patient) => readNiss(patient?.identifier?.find((id) => id.system === SSIN_SYSTEM)?.value)?.niss || null;

// Le premier prénom seulement : les logiciels ne gardent pas tous les suivants
const nameKey = (family, given, birthDate) => (family && birthDate ? `${plain(family)}|${plain(given).split(' ')[0]}|${birthDate}` : null);

const add = (map, key, value) => { if (key) map.set(key, [...(map.get(key) || []), value]); };

/** @param archived  dossiers réunis avec un autre : leur ancienne clé mène au dossier gardé, pour ne pas les recréer */
export function indexPatients(patients, archived = []) {
  const index = { niss: new Map(), ref: new Map(), name: new Map() };
  patients.forEach((patient) => {
    const name = officialName(patient);
    add(index.niss, nissOf(patient), patient);
    add(index.ref, patient.import_ref?.replace(UNFINISHED, ''), patient);
    add(index.name, nameKey(name?.family, name?.given?.join(' '), patient.birthDate), patient);
  });
  archived.forEach((patient) => add(index.ref, patient.import_ref?.replace(UNFINISHED, ''), { ...patient, id: patient.fusionne_dans }));
  return index;
}

/**
 * Sort proposé pour chaque patient du fichier.
 *  - `new`     : à créer
 *  - `resume`  : créé par une reprise interrompue, à terminer
 *  - `done`    : déjà repris en entier de ce fichier
 *  - `known`   : même NISS qu'un dossier existant, à compléter seulement
 *  - `check`   : le médecin décide (pas de NISS valide, ou même nom et même date de naissance)
 *  - `blocked` : sans nom ou sans date de naissance, l'app ne peut pas créer le dossier
 *
 * @param entries  résumés des patients du fichier, dans l'ordre
 */
export function classify(entries, index) {
  const first = new Map();
  const names = new Map();
  entries.forEach((entry) => add(names, nameKey(entry.family, entry.given, entry.birthDate), entry.ref));

  return entries.map((entry) => {
    if (first.has(entry.ref)) return { ...entry, status: 'repeated' };
    first.set(entry.ref, entry);

    const imported = index.ref.get(entry.ref)?.[0];
    if (imported) return { ...entry, matchId: imported.id, status: imported.import_ref.endsWith(UNFINISHED) ? 'resume' : 'done' };
    const sameNiss = (entry.niss && index.niss.get(entry.niss)) || [];
    if (sameNiss.length > 1) return { ...entry, status: 'check', reason: 'Deux dossiers de l\'app ont ce NISS : à fusionner avant la reprise', choices: ['skip'] };
    if (sameNiss.length) return { ...entry, status: 'known', matchId: sameNiss[0].id };
    if (!entry.family || !entry.birthDate) {
      return { ...entry, status: 'blocked', reason: entry.family ? 'Date de naissance absente ou incomplète' : 'Nom absent' };
    }
    const key = nameKey(entry.family, entry.given, entry.birthDate);
    const homonym = index.name.get(key)?.[0];
    if (homonym) {
      const other = nissOf(homonym);
      const reason = other && entry.niss ? 'Même nom et même date de naissance, mais un autre NISS' : 'Même nom et même date de naissance qu\'un dossier existant';
      return { ...entry, status: 'check', matchId: homonym.id, reason, choices: other && entry.niss ? ['skip', 'create'] : ['skip', 'complete', 'create'] };
    }
    if (new Set(names.get(key)).size > 1) return { ...entry, status: 'check', reason: 'Deux dossiers du fichier ont ce nom et cette date de naissance', choices: ['create', 'skip'] };
    if (!entry.niss) return { ...entry, status: 'check', reason: 'Sans NISS valide', choices: ['create', 'skip'] };
    return { ...entry, status: 'new' };
  });
}

/** Ce que l'écran garde d'un patient lu : assez pour décider, sans son dossier. */
export function summarize(patient) {
  const { identity } = patient;
  const count = (name) => patient[name].length;
  // Copie complète : un morceau de texte garderait en mémoire tout le fichier dont il vient
  return JSON.parse(JSON.stringify({
    ref: patient.ref,
    family: identity.family,
    given: identity.given.join(' '),
    birthDate: identity.birthDate,
    birthText: identity.birthText,
    niss: identity.niss,
    file: patient.file,
    counts: {
      allergies: count('allergies') + (identity.allergiesText ? 1 : 0),
      history: count('history'),
      medications: patient.medications.filter((m) => !m.archived).length,
      pastMedications: patient.medications.filter((m) => m.archived).length,
      vaccinations: count('vaccinations'),
      labs: count('labs'),
      vitals: count('vitals'),
      consultations: count('consultations'),
      documents: count('documents'),
    },
    elements: patient.counts,
    missing: patient.missing,
    warnings: patient.warnings,
    ignored: patient.ignored,
  }));
}

/**
 * Ce qui sera écrit, d'après le sort proposé et les choix du médecin.
 * @param choices        clé du patient → 'create' | 'complete' | 'skip'
 * @param completeKnown  remplir aussi les champs vides des dossiers déjà connus
 */
export function buildPlan(rows, { choices = {}, completeKnown = false } = {}) {
  const parts = new Map();
  rows.forEach(({ ref }) => parts.set(ref, (parts.get(ref) || 0) + 1));
  const plan = new Map();
  rows.forEach((row) => {
    let action = null;
    if (row.status === 'new') action = 'create';
    else if (row.status === 'resume') action = 'complete';
    else if (row.status === 'known' || row.status === 'done') action = completeKnown ? 'complete' : null;
    else if (row.status === 'check') {
      const choice = choices[row.ref];
      action = row.choices.includes(choice) ? choice : row.choices[0];
    }
    if (!action || action === 'skip') return;
    plan.set(row.ref, { action, parts: parts.get(row.ref), ...(action === 'create' ? { birthDate: row.birthDate } : { matchId: row.matchId }) });
  });
  return plan;
}
