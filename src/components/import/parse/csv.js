/**
 * Liste de patients au format CSV : une ligne par patient, colonnes reconnues à leur nom
 * (français, néerlandais, anglais). Les textes médicaux restent des textes : rien n'est codé.
 */
import { ImportError } from './xml.js';
import { finishIdentity } from './kmehr.js';
import { addIgnored, hash, plain, readDate } from './values.js';

const MAX_FIELD = 1_000_000;
const MAX_COLUMNS = 500;

const COLUMNS = {
  niss: ['niss', 'insz', 'inss', 'ssin', 'numero national', 'numero de registre national', 'registre national', 'rijksregisternummer', 'rijksregister', 'rrn', 'national number', 'national id', 'no national', 'n national', 'num national', 'numero niss', 'n niss', 'no niss', 'niss insz', 'insz niss', 'nr national'],
  family: ['nom', 'nom de famille', 'nom patient', 'naam', 'familienaam', 'achternaam', 'last name', 'lastname', 'surname', 'family name', 'familyname', 'family'],
  given: ['prenom', 'prenoms', 'voornaam', 'voornamen', 'first name', 'firstname', 'given name', 'given'],
  birthDate: ['date de naissance', 'naissance', 'ne le', 'nee le', 'ne e le', 'date naissance', 'ddn', 'geboortedatum', 'geboorte datum', 'geb datum', 'date of birth', 'birth date', 'birthdate', 'birthday', 'dob'],
  gender: ['sexe', 'genre', 'geslacht', 'sex', 'gender'],
  street: ['adresse', 'rue', 'adresse 1', 'straat', 'adres', 'address', 'street', 'rue et numero', 'straat en nummer'],
  houseNumber: ['numero', 'n', 'no', 'num', 'numero de maison', 'huisnummer', 'nummer', 'nr', 'house number', 'number'],
  box: ['boite', 'bte', 'boite postale', 'bus', 'busnummer', 'box'],
  postalCode: ['code postal', 'cp', 'postcode', 'zip', 'zip code', 'postal code'],
  city: ['localite', 'ville', 'commune', 'gemeente', 'stad', 'plaats', 'woonplaats', 'city', 'town'],
  country: ['pays', 'land', 'country'],
  phone: ['telephone', 'tel', 'telephone fixe', 'tel fixe', 'telefoon', 'telefoonnummer', 'phone', 'phone number', 'home phone', 'telephone prive'],
  mobile: ['gsm', 'mobile', 'portable', 'tel mobile', 'telephone mobile', 'gsm nummer', 'mobiel', 'mobile phone', 'cell phone'],
  email: ['email', 'e mail', 'mail', 'courriel', 'adresse email', 'adresse e mail', 'adresse mail', 'emailadres', 'e mailadres', 'email address'],
  mutuelle: ['mutuelle', 'mutualite', 'organisme assureur', 'oa', 'ziekenfonds', 'mutualiteit', 'insurance', 'health insurance'],
  numero_mutuelle: ['numero mutuelle', 'numero de mutuelle', 'numero d affiliation', 'affiliation', 'lidnummer', 'aansluitingsnummer', 'membership', 'membership number', 'insurance number'],
  attending_physician: ['medecin traitant', 'medecin', 'huisarts', 'attending physician', 'general practitioner', 'gp'],
  allergies: ['allergie', 'allergies', 'allergieen', 'allergy'],
  history: ['antecedents', 'antecedents medicaux', 'medische voorgeschiedenis', 'voorgeschiedenis', 'antecedenten', 'medical history', 'history'],
  medications: ['medicaments', 'traitement', 'traitements', 'medicaments actuels', 'traitement en cours', 'traitements en cours', 'traitement chronique', 'medicatie', 'geneesmiddelen', 'medication', 'medications'],
  notes: ['notes', 'note', 'remarques', 'remarque', 'commentaire', 'commentaires', 'opmerkingen', 'opmerking', 'remarks', 'comments'],
  localId: ['id', 'id patient', 'identifiant', 'numero de dossier', 'numero dossier', 'dossier', 'dossiernummer', 'patientnummer', 'patient id', 'record number'],
  deathDate: ['date de deces', 'deces', 'decede le', 'overlijdensdatum', 'date of death', 'death date'],
};
const FIELD_OF = new Map(Object.entries(COLUMNS).flatMap(([field, names]) => names.map((name) => [name, field])));

/** Séparateur le plus fréquent de la première ligne, hors guillemets. */
export function detectDelimiter(start) {
  const counts = { ';': 0, ',': 0, '\t': 0, '|': 0 };
  let quoted = false;
  for (const char of start.replace(/^\uFEFF/, '').trimStart()) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === '\n' || char === '\r')) break;
    else if (!quoted && char in counts) counts[char] += 1;
  }
  const [best, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return count ? best : null;
}

/** Lecteur CSV par morceaux : guillemets, guillemets doublés, retours à la ligne dans un champ. */
export function createCsvReader({ delimiter, onRow }) {
  let field = '';
  let row = [];
  let quoted = false;
  let closing = false; // guillemet lu dans un champ entre guillemets : fin du champ, ou guillemet doublé
  let started = false;
  let first = true;

  const endField = () => {
    if (row.length >= MAX_COLUMNS) throw new ImportError('Ce fichier a trop de colonnes pour être une liste de patients.', 'limit');
    row.push(field.trim());
    field = '';
    started = false;
    closing = false;
  };
  const endRow = () => {
    endField();
    if (row.some(Boolean)) onRow(row);
    row = [];
  };

  return {
    feed(chunk) {
      let text = chunk;
      if (first && text) { text = text.replace(/^\uFEFF/, ''); first = false; }
      for (const char of text) {
        if (closing) {
          closing = false;
          if (char === '"') { field += '"'; continue; }
          quoted = false;
        }
        if (quoted) {
          if (char === '"') closing = true;
          else field += char;
        } else if (char === '"' && !started) { quoted = true; started = true; field = ''; }
        else if (char === delimiter) endField();
        else if (char === '\n') endRow();
        else if (char !== '\r') {
          field += char;
          if (char.trim()) started = true;
        }
        if (field.length > MAX_FIELD) throw new ImportError('Un guillemet n\'est pas refermé dans ce fichier CSV.', 'malformed');
      }
    },
    end() {
      if (quoted && !closing) throw new ImportError("Un guillemet n'est pas refermé dans ce fichier CSV : la fin n'a pas pu être lue.", 'malformed');
      if (field || row.length) endRow();
    },
  };
}

/** Colonnes de la première ligne : champ de l'app, ou null si elle n'est pas reconnue. */
export function readColumns(header) {
  const used = new Set();
  return header.map((title) => {
    const field = FIELD_OF.get(plain(title)) || null;
    if (!field || used.has(field)) return { title, field: null };
    used.add(field);
    return { title, field };
  });
}

export function checkColumns(columns) {
  const fields = columns.map((column) => column.field);
  if (!fields.includes('family') || !(fields.includes('birthDate') || fields.includes('niss'))) {
    throw new ImportError('Les colonnes de ce fichier n\'ont pas été reconnues. La première ligne doit donner leur nom, avec au moins « Nom » et « Date de naissance » (ou « NISS »).', 'columns');
  }
}

const GENDERS = { m: 'male', h: 'male', homme: 'male', man: 'male', male: 'male', masculin: 'male', mannelijk: 'male', f: 'female', femme: 'female', v: 'female', vrouw: 'female', female: 'female', feminin: 'female', vrouwelijk: 'female', x: 'other' };
const NOTHING = /^(-+|\/|neant|aucune?|geen|none|n a|nvt|sans|ras)?$/;

/** Une ligne du fichier vers les fiches de l'app. */
export function readRow(columns, row) {
  const patient = {
    format: 'CSV', identity: null, allergies: [], history: [], medications: [], vaccinations: [], labs: [], vitals: [], consultations: [], documents: [],
    warnings: [], ignored: [], missing: ['medications', 'allergies'], counts: { elements: 0, taken: 0, text: 0, duplicates: 0, ignored: 0 },
  };
  const value = {};
  const others = [];
  row.forEach((text, i) => {
    if (!text) return;
    patient.counts.elements += 1;
    const column = columns[i];
    if (column?.field) { value[column.field] = text; patient.counts.taken += 1; return; }
    // Colonne inconnue : gardée en texte avec son titre
    others.push(`${column?.title || `Colonne ${i + 1}`} : ${text}`);
    patient.counts.text += 1;
    addIgnored(patient.ignored, column?.title ? `Colonne « ${column.title} »` : 'Colonne sans titre', "non reconnue : gardée en texte dans les documents du patient");
  });

  const warn = (message) => patient.warnings.push(message);
  const birth = readDate(value.birthDate);
  const line = [[value.street, value.houseNumber].filter(Boolean).join(' '), value.box && `bte ${value.box}`].filter(Boolean).join(' ');
  const identity = {
    given: value.given ? [value.given] : [],
    family: value.family || '',
    niss: null, nissRaw: value.niss || '', localId: value.localId || '',
    birthDate: birth?.iso || null, birthText: birth?.text || '',
    gender: GENDERS[plain(value.gender)] || 'unknown',
    deceased: Boolean(value.deathDate),
    address: line || value.city || value.postalCode
      ? [{ line: line ? [line] : [], city: value.city || '', postalCode: value.postalCode || '', ...(value.country && { country: /^(be|belgique|belgie|belgium)$/.test(plain(value.country)) ? 'BE' : value.country }) }] : [],
    telecom: [
      value.mobile && { system: 'phone', value: value.mobile, use: 'mobile' },
      value.phone && { system: 'phone', value: value.phone, use: 'home' },
      value.email && { system: 'email', value: value.email, use: 'home' },
    ].filter(Boolean),
    mutuelle: value.mutuelle || '', numero_mutuelle: value.numero_mutuelle || '', attending_physician: value.attending_physician || '', care_wishes: '',
    allergiesText: '',
  };
  patient.identity = identity;
  finishIdentity(identity, value.niss ? [value.niss] : [], warn);
  if (value.birthDate && !birth?.iso && !identity.birthDate) warn(`Date de naissance illisible : « ${value.birthDate} ». À compléter avant la reprise.`);
  if (value.gender && !GENDERS[plain(value.gender)]) others.push(`Sexe : ${value.gender}`);
  if (value.deathDate) others.push(`Décès : ${value.deathDate}`);
  if (value.localId) others.push(`Numéro dans l'ancien logiciel : ${value.localId}`);

  if (value.allergies) {
    if (NOTHING.test(plain(value.allergies))) {
      others.push(`Allergies : ${value.allergies}`);
      warn(`Allergies : « ${value.allergies} » dans l'ancien logiciel, à confirmer avec le patient.`);
    } else {
      identity.allergiesText = value.allergies;
      patient.missing = patient.missing.filter((name) => name !== 'allergies');
    }
  }
  if (value.history) {
    const short = value.history.length <= 160 && !value.history.includes('\n');
    patient.history.push({
      ref: hash(`history|${plain(value.history)}`), type: 'maladie_passee', title: short ? value.history : "Antécédents de l'ancien logiciel",
      description: short ? '' : value.history, is_active: true, notes: "Texte repris tel quel de l'ancien logiciel, non codé",
    });
  }
  if (value.medications) {
    // Une liste en texte libre ne se découpe pas sans risque : une seule ligne, à réencoder
    patient.medications.push({
      ref: hash(`medications|${plain(value.medications)}`), name: value.medications, dosage: '', frequency: '', startDate: '', endDate: '',
      notes: "Texte repris tel quel de l'ancien logiciel, à réencoder", archived: false,
    });
    patient.missing = patient.missing.filter((name) => name !== 'medications');
    warn('Traitement repris en un seul texte : à réencoder médicament par médicament pour que les alertes fonctionnent.');
  }
  if (value.notes) others.push(`Notes : ${value.notes}`);

  if (others.length || patient.warnings.length) {
    const text = [...others, ...(patient.warnings.length ? [`${others.length ? '\n' : ''}À vérifier après la reprise :`, ...patient.warnings.map((w) => `- ${w}`)] : [])].join('\n');
    patient.documents.push({
      ref: hash('text|others'), title: "Autres informations de l'ancien logiciel", document_type: 'autre', is_confidential: false,
      description: text.replace(/\s*\n\s*/g, ' ; ').slice(0, 300), file: { name: 'autres-informations-de-l-ancien-logiciel.txt', mime: 'text/plain', text },
    });
  }
  return patient;
}
