/**
 * Lecture d'un export d'un autre logiciel médical, entièrement dans le navigateur.
 *
 * Formats : KMEHR (SMF, PMF, SumEHR), liste CSV, et archives ZIP qui en contiennent.
 * Les patients sortent un par un ; ce qui ne peut pas être lu est compté ou expliqué.
 */
import { plainError } from '../../../lib/plainError.js';
import { checkColumns, createCsvReader, detectDelimiter, readColumns, readRow } from './csv.js';
import { readFolder, readHeader } from './kmehr.js';
import { openSources } from './source.js';
import { inspect, textChunks } from './text.js';
import { addIgnored, hash, plain } from './values.js';
import { ImportError, createXmlReader } from './xml.js';

export { ImportError };

export const newReport = () => ({ problems: [], ignored: [], formats: [], software: [] });

const later = () => new Promise((resolve) => { setTimeout(resolve); });

/** Nature d'un fichier d'après son contenu : son extension ment souvent. */
function kindOf(start) {
  const text = start.replace(/^\uFEFF/, '').trimStart();
  if (text.startsWith('<')) return 'xml';
  if (text.startsWith('PK')) return 'zip';
  if (!text || /[\u0000-\u0008]/.test(text) || text.startsWith('%PDF')) return 'unknown'; // eslint-disable-line no-control-regex
  return detectDelimiter(text) ? 'csv' : 'unknown';
}

/**
 * Clé d'un patient : son NISS, sinon tout ce qui l'identifie dans le fichier. Deux homonymes nés le
 * même jour ne se confondent que s'ils ont aussi le même numéro de dossier ou la même adresse.
 */
export function patientKey(identity) {
  if (identity.niss) return `niss:${identity.niss}`;
  const name = plain([identity.family, ...identity.given].join(' '));
  const more = identity.localId || identity.nissRaw || plain(JSON.stringify([identity.address, identity.telecom]));
  return `nom:${name}|${identity.birthText || identity.birthDate || ''}|${more}`;
}

/** Transforme un flux de morceaux de texte en patients. `feed` renvoie ceux qui sont complets. */
function kmehrReader(source, report, today) {
  let header = { format: 'KMEHR', software: '', date: null };
  let ready = [];
  let folders = 0;
  let messages = 0;
  const reader = createXmlReader({
    records: ['header', 'folder', 'EncryptedData', 'Base64EncryptedData'],
    onRecord(node, parent) {
      if (parent !== 'kmehrmessage') return;
      if (node.name === 'header') { header = readHeader(node); messages += 1; }
      else if (node.name !== 'folder') throw new ImportError("Ce fichier est chiffré. Refaites l'export sans chiffrement dans l'ancien logiciel.", 'encrypted');
      else {
        folders += 1;
        try {
          ready.push(readFolder(node, header, today));
        } catch (error) {
          report.problems.push({ file: source.name, message: `Le dossier n° ${folders} n'a pas pu être lu. ${plainError(error)}` });
        }
      }
    },
  });
  const take = () => { const done = ready; ready = []; return done; };
  return {
    feed: (chunk) => reader.feed(chunk),
    take,
    end() {
      reader.end();
      if (!messages && !folders) throw new ImportError(`Ce fichier XML n'est pas au format KMEHR (SMF, PMF ou SumEHR). Il commence par « ${reader.root} ».`, 'format');
      if (!folders) throw new ImportError('Ce fichier ne contient aucun dossier de patient.', 'empty');
    },
    get header() { return header; },
  };
}

function csvReader(source, report, start) {
  let columns = null;
  let ready = [];
  let rows = 0;
  const reader = createCsvReader({
    delimiter: detectDelimiter(start),
    onRow(row) {
      if (!columns) { columns = readColumns(row); checkColumns(columns); return; }
      rows += 1;
      ready.push(readRow(columns, row));
    },
  });
  return {
    feed: (chunk) => reader.feed(chunk),
    take: () => { const done = ready; ready = []; return done; },
    end() {
      reader.end();
      if (!rows) throw new ImportError('Cette liste ne contient aucun patient.', 'empty');
    },
    header: { format: 'CSV', software: '' },
  };
}

/**
 * Lit les fichiers et rend les patients un par un.
 * @param sources     résultat de `openSources`, réutilisable pour relire les mêmes fichiers
 * @param report      `newReport()`, complété au fil de la lecture
 * @param onProgress  part lue, de 0 à 1
 */
export async function* readPatients(sources, report, { signal, onProgress, today = new Date().toLocaleDateString('sv-SE') } = {}) {
  const total = sources.reduce((sum, source) => sum + source.size * (source.about ? 1 : 2), 0) || 1;
  let read = 0;
  let paused = Date.now();
  const onBytes = (count) => { read += count; onProgress?.(Math.min(1, read / total)); };

  if (sources.some((source) => source.name === '[Content_Types].xml')) {
    report.problems.push({ file: '', message: 'Ceci est un fichier Excel ou Word. Dans Excel : « Enregistrer sous », puis « CSV ».' });
    return;
  }
  for (const source of sources) {
    let reader = null;
    let count = 0;
    let failure = null;
    let chunks = null;
    try {
      if (!source.about) {
        source.about = await inspect(source, { signal });
        onBytes(source.size);
      }
      const { encoding, warning, start } = source.about;
      const kind = kindOf(start);
      if (kind === 'zip' || kind === 'unknown') {
        const reason = kind === 'zip' ? "archive dans l'archive : décompressez-la d'abord" : 'format non reconnu';
        if (sources.length === 1) throw new ImportError("Ce fichier n'est pas reconnu. Choisissez un export KMEHR (SMF, PMF, SumEHR), une liste CSV, ou un ZIP qui en contient.", 'format');
        addIgnored(report.ignored, `Fichier ${source.name.match(/\.(\w{1,8})$/)?.[1]?.toLowerCase() || 'sans extension'}`, reason);
        continue;
      }
      if (warning) report.problems.push({ file: source.name, message: warning, minor: true });
      reader = kind === 'xml' ? kmehrReader(source, report, today) : csvReader(source, report, start);

      chunks = textChunks(source, encoding, { signal, onBytes });
      for (;;) {
        const { done, value } = await chunks.next();
        try {
          if (done) reader.end();
          else reader.feed(value);
        } catch (error) { failure = error; }
        for (const patient of reader.take()) {
          patient.key = patientKey(patient.identity);
          patient.ref = hash(patient.key);
          patient.file = source.name;
          patient.software = reader.header.software;
          count += 1;
          if (!report.formats.includes(patient.format)) report.formats.push(patient.format);
          if (patient.software && !report.software.includes(patient.software)) report.software.push(patient.software);
          yield patient;
          signal?.throwIfAborted();
        }
        if (failure) throw failure;
        if (done) break;
        // Laisser l'écran respirer
        if (Date.now() - paused > 40) { await later(); paused = Date.now(); }
      }
    } catch (error) {
      if (error?.name === 'AbortError' || error === signal?.reason) throw error;
      const message = error instanceof ImportError ? error.message : `Lecture impossible. ${plainError(error)}`;
      report.problems.push({
        file: source.name,
        code: error?.code,
        message: count ? `${message} Les ${count} premiers dossiers ont été lus, la suite ne l'est pas.` : message,
      });
    } finally {
      await chunks?.return();
    }
  }
}

/** Lecture complète en une fois, pour les petits fichiers et les tests. */
export async function parseImport(files, options) {
  const report = newReport();
  const patients = [];
  try {
    const sources = await openSources(files, options?.limits);
    for await (const patient of readPatients(sources, report, options)) patients.push(patient);
  } catch (error) {
    if (!(error instanceof ImportError)) throw error;
    report.problems.push({ file: '', code: error.code, message: error.message });
  }
  const ignored = [...report.ignored];
  patients.forEach((patient) => patient.ignored.forEach((entry) => addIgnored(ignored, entry.label, entry.reason, entry.count)));
  return { ...report, patients, ignored };
}
