/**
 * Lit ce qu'un médecin reçoit pour un patient : SMF, PMF, SumEHR, FHIR, résultat de laboratoire ou PDF.
 * Tout est lu dans le navigateur ; rien n'est enregistré avant qu'il ait relu.
 */
import { indexPatients, nissOf, officialName } from '../import/matching.js';
import { newReport, patientKey, readPatients } from '../import/parse/index.js';
import { classify, toPatient } from '../import/parse/pdfRecord.js';
import { readPdfLines } from '../import/parse/pdfText.js';
import { openSources } from '../import/parse/source.js';
import { hash, plain } from '../import/parse/values.js';
import { ImportError } from '../import/parse/xml.js';

export { ImportError };
const LISTS = ['allergies', 'history', 'medications', 'vaccinations', 'labs', 'vitals', 'consultations', 'documents', 'warnings', 'ignored'];
const today = () => new Date().toLocaleDateString('sv-SE');

const isPdf = async (file) => new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer()).includes('%PDF-');

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32_768) binary += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return btoa(binary);
}

/** Clé d'un patient reçu : elle évite les doublons si le même fichier est ajouté deux fois. */
function sign(patient, fallback) {
  const { identity } = patient;
  const isNamed = identity.niss || (identity.family && identity.birthDate);
  return Object.assign(patient, { ref: hash(isNamed ? patientKey(identity) : `fichier|${fallback}`) });
}

/**
 * @param {File[]} files
 * @returns {Promise<{ people: object[], problems: object[] }>}  une entrée par patient trouvé :
 *   { patient, pdf } où `pdf` porte les lignes à relire : { found, file, pages, emptyPages }
 */
export async function readReceived(files, { signal, onProgress } = {}) {
  const pdfs = [];
  const others = [];
  for (const file of files) (await isPdf(file) ? pdfs : others).push(file);
  const report = newReport();
  const people = [];
  if (others.length) {
    for await (const patient of readPatients(await openSources(others), report, { signal, onProgress })) people.push({ patient, pdf: null });
  }
  for (const file of pdfs) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const base64 = toBase64(bytes); // avant la lecture : pdf.js garde les octets pour lui
    try {
      const { lines, pages, emptyPages } = await readPdfLines(bytes, { signal, onProgress });
      const pdf = { found: classify(lines, today()), file: { name: file.name, base64 }, pages, emptyPages };
      people.push({ patient: readLines(pdf), pdf });
    } catch (error) {
      if (!(error instanceof ImportError)) throw error;
      report.problems.push({ file: file.name, message: error.message });
    }
  }
  return { people, problems: report.problems.filter((problem) => !problem.minor) };
}

/** Fiches tirées d'un PDF, d'après le rangement actuel de ses lignes. */
export const readLines = (pdf) => sign(toPatient(pdf.found, { today: today(), file: pdf.file }), `${pdf.file.base64.length}|${pdf.file.base64.slice(-400)}`);

/** Un message porte souvent le PDF et le SMF du même patient : ils ne font qu'un. `null` s'il y a plusieurs patients. */
export function joinPeople(people) {
  if (people.length < 2) return people[0]?.patient || null;
  // Le fichier structuré l'emporte : le PDF qui l'accompagne dit la même chose, et rejoint les documents.
  const structured = people.filter(({ pdf }) => !pdf);
  const [first] = structured.length ? structured : people;
  const numbers = new Set(people.map(({ patient }) => patient.identity.niss).filter(Boolean));
  const births = new Set(people.map(({ patient }) => patient.identity.birthDate).filter(Boolean));
  if (numbers.size > 1 || births.size > 1 || structured.length > 1) return null;
  const joined = { ...first.patient };
  LISTS.forEach((name) => {
    joined[name] = people.flatMap(({ patient, pdf }) => {
      if (pdf && structured.length) return name === 'documents' ? patient.documents.filter(({ file }) => file.mime === 'application/pdf') : [];
      return patient[name];
    });
  });
  return joined;
}

/**
 * Est-ce bien ce patient ?
 *  - 'same'   : même numéro national, ou même nom et même naissance ;
 *  - 'other'  : un autre numéro national ou une autre naissance : rien ne s'ajoute à son dossier ;
 *  - 'unsure' : le fichier n'en dit pas assez, le médecin confirme.
 */
export function compareIdentity({ identity }, record) {
  const known = nissOf(record);
  if (identity.niss && known) return identity.niss === known ? 'same' : 'other';
  if (identity.birthDate && record.birthDate && identity.birthDate !== record.birthDate.slice(0, 10)) return 'other';
  const name = officialName(record);
  const words = new Set(plain([name?.family, ...(name?.given || [])].join(' ')).split(' ').filter(Boolean));
  const written = plain([identity.family, ...identity.given].join(' ')).split(' ').filter(Boolean);
  const isNamed = written.length > 1 && written.every((word) => words.has(word));
  return isNamed && identity.birthDate && record.birthDate ? 'same' : 'unsure';
}

/** Dossiers de l'app qui peuvent être ce patient, le plus sûr d'abord. */
export function findRecords(patient, records) {
  const { identity } = patient;
  if (identity.niss) {
    const exact = indexPatients(records).niss.get(identity.niss) || [];
    if (exact.length) return exact.map((record) => ({ record, match: 'same' }));
  }
  return records.map((record) => ({ record, match: compareIdentity(patient, record) })).filter(({ match }) => match === 'same');
}
