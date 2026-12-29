/**
 * Reprise en cours, gardée hors de l'écran : le médecin peut ouvrir un autre onglet de
 * l'app pendant l'écriture et revenir voir où elle en est.
 */
import { useSyncExternalStore } from 'react';
import { base44 } from '@/api/base44Client';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { recordAudit, recordAuditBatch } from '@/lib/auditLog';
import { fetchAll } from '../gdpr/fetchAll';
import { ImportError, newReport, readPatients } from './parse/index.js';
import { openSources } from './parse/source.js';
import { indexPatients, summarize } from './matching.js';
import { createRetry, explain, mergeResults, remainingPlan, runImport } from './importRun.js';

const retry = createRetry((ms) => new Promise((done) => { setTimeout(done, ms); }));
const PAGE = 500;
const FIELDS = ['id', 'identifier', 'name', 'birthDate', 'import_ref'];

const EMPTY = { step: 'choose', problems: [], error: null };
let job = EMPTY;
let controller = null;
const listeners = new Set();

const set = (changes) => {
  job = { ...job, ...changes };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useImportJob = () => useSyncExternalStore(subscribe, () => job);

const warnBeforeLeaving = (event) => event.preventDefault();

export function resetJob() {
  controller?.abort();
  controller = null;
  job = EMPTY;
  set({});
}

/** Tous les patients visibles, avec seulement ce qui sert à les reconnaître. */
export async function loadPatients(signal) {
  const patients = new Map(); // un dossier créé pendant la lecture peut décaler les pages
  for (let skip = 0; ; skip += PAGE) {
    const page = await base44.entities.Patient.list('created_date', PAGE, skip, FIELDS);
    signal?.throwIfAborted();
    page.forEach((patient) => patients.set(patient.id, patient));
    if (page.length < PAGE) return [...patients.values()];
  }
}

/** Lit les fichiers et les compare aux dossiers de l'app. Rien n'est écrit ni envoyé. */
export async function analyse(files) {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  job = EMPTY;
  set({ step: 'reading', progress: 0, found: 0 });
  try {
    const sources = await openSources(files);
    const report = newReport();
    const entries = [];
    let shown = 0;
    const onProgress = (progress) => {
      if (Date.now() - shown < 200) return;
      shown = Date.now();
      set({ progress, found: entries.length });
    };
    for await (const patient of readPatients(sources, report, { signal, onProgress })) {
      entries.push(summarize(patient));
    }
    if (!entries.length) {
      job = EMPTY;
      set({ problems: report.problems });
      return;
    }
    set({ progress: 1, found: entries.length });
    const { records: archived } = await fetchAll('Patient', { fusionne_dans: { $nin: [null, ''] } });
    const index = indexPatients(await loadPatients(signal), archived);
    set({ step: 'preview', sources, report, entries, index, size: files.reduce((sum, file) => sum + file.size, 0) });
  } catch (error) {
    if (signal.aborted) return;
    job = EMPTY;
    set({ error: error instanceof ImportError ? error.message : `La lecture s'est arrêtée. ${explain(error)}` });
  }
}

const statistics = (result) => ({
  imported_patients: result.created.length,
  completed_patients: result.completed.length,
  imported_consultations: result.written.consultations,
  imported_prescriptions: result.written.medications,
  imported_allergies: result.written.allergies,
  imported_history: result.written.history,
  imported_vaccinations: result.written.vaccinations,
  imported_labs: result.written.labs,
  imported_documents: result.written.documents,
  skipped_duplicates: result.unchanged,
  not_imported: result.ignored.reduce((sum, entry) => sum + entry.count, 0),
  to_review: result.review.length,
  errors: result.failed.length,
});

/** Trace de la reprise : des nombres, jamais un nom de fichier ni un nom de patient. */
async function openSession(user, rows) {
  const { report, size } = job;
  const type = report.formats[0] || 'KMEHR';
  const total = (name) => rows.reduce((sum, row) => sum + row.counts[name], 0);
  const session = await base44.entities.ImportSession.create({
    file_name: `Export ${type}`,
    file_type: type,
    file_size: size,
    source_software: report.software.join(', '),
    status: 'Importing',
    user_email: user.email,
    content_summary: {
      patients_count: rows.length,
      known_count: rows.filter((row) => row.status === 'known' || row.status === 'done').length,
      to_check_count: rows.filter((row) => row.status === 'check' || row.status === 'blocked').length,
      consultations_count: total('consultations'),
      medications_count: total('medications'),
      documents_count: total('documents'),
    },
  });
  await recordAudit({
    action: 'PATIENT_DATA_IMPORT', target_entity: 'ImportSession', target_id: session.id,
    details: `Reprise de dossiers d'un autre logiciel (${type}, ${rows.length} patients)`,
  });
  return session.id;
}

async function write(plan, queryClient, signal) {
  const { sources, user, sessionId, result: previous } = job;
  let latest = null;
  window.addEventListener('beforeunload', warnBeforeLeaving);
  const save = (status, result) => retry(() => base44.entities.ImportSession.update(sessionId, { status, import_statistics: statistics(result) }))
    .catch((error) => console.warn('Bilan de la reprise non enregistré :', error?.message));
  try {
    const next = await runImport({
      sources, plan, user, sessionId, signal,
      api: {
        entities: base44.entities,
        upload: uploadPrivateFile,
        audit: async (entries) => {
          await recordAuditBatch(entries);
          if (latest) await save('Importing', latest);
        },
      },
      onProgress: (progress) => {
        latest = mergeResults(previous, progress);
        set({ result: latest });
      },
    });
    const result = mergeResults(previous, next);
    await save(result.fatal ? 'Error' : result.stopped ? 'Stopped' : 'Completed', result);
    set({ step: 'done', result, plan });
  } catch (error) {
    const result = latest || previous;
    if (result) await save('Error', result);
    if (result) set({ step: 'done', plan, result: { ...result, fatal: explain(error) } });
    else set({ step: 'preview', error: explain(error) });
  } finally {
    window.removeEventListener('beforeunload', warnBeforeLeaving);
    // Listes de patients, dossiers ouverts et historique : tout peut avoir changé
    queryClient.invalidateQueries();
  }
}

const begin = (plan, result) => {
  controller = new AbortController();
  set({ step: 'writing', result, toWrite: plan.size, startedAt: Date.now(), startedWith: result?.finished.length || 0, stopping: false, error: null });
  return controller.signal;
};

export async function startImport(plan, rows, queryClient) {
  const signal = begin(plan, null);
  try {
    const user = await base44.auth.me();
    set({ user, sessionId: await openSession(user, rows) });
  } catch (error) {
    set({ step: 'preview', error: `La reprise n'a pas commencé. ${explain(error)}` });
    return;
  }
  await write(plan, queryClient, signal);
}

/** Continue après un arrêt, une coupure ou des échecs, avec le même fichier. */
export function continueImport(queryClient) {
  const plan = remainingPlan(job.plan, job.result);
  return write(plan, queryClient, begin(plan, job.result));
}

export function stopImport() {
  controller?.abort();
  set({ stopping: true });
}
