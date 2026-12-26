import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { recordAuditBatch } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { readReceived } from '../dossier/receive';
import { estMessageSortant } from '../ehealth/ehealthBoxUtils';
import { loadPatients } from '../import/importJob';
import { ImportError } from '../import/parse/xml';
import { loadAttachments } from './attachments';
import { fileResult, judge, splitPeople } from './labFiling';

const api = { entities: base44.entities, upload: uploadPrivateFile, audit: recordAuditBatch };
const SOURCES = ['ehealthbox', 'fichier', 'hub'];

/** Résultat de laboratoire reçu, pas encore dans un dossier. */
const isWaiting = (message) => message?.message_type === 'LAB_RESULT' && !estMessageSortant(message) && !message.assigned_to_patient_id && ['UNREAD', 'READ'].includes(message.status || 'UNREAD');
const originOf = (message) => (message ? { source: 'ehealthbox', source_message_id: message.message_id } : { source: 'fichier' });

/** Résultats reçus que ce médecin n'a pas encore lus, tous patients confondus. */
export function useUnreadLabs(user, isActive) {
  return useQuery({
    queryKey: ['receivedLabs', user?.email],
    queryFn: async () => (await base44.entities.LabResult.filter({ created_by: user.email, source: { $in: SOURCES } }, '-received_date', 300))
      .filter((report) => !report.read_at && report.status !== 'archived'),
    enabled: Boolean(user && isActive),
  });
}

/**
 * Lit les résultats de laboratoire reçus et range ceux dont le patient est certain.
 *
 * @param {object[]} messages  messages eHealthBox
 * @param {(message: object, patientIds: string[]) => Promise<void>} onFiled  tout le message est dans les dossiers
 * @returns {{ rows: object[], isReading: boolean, addFiles, file, retry }}  `rows` : ce qui attend le médecin
 */
export function useLabFiling({ messages, user, isActive, onFiled }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState([]);
  const [running, setRunning] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const seen = useRef(new Set());
  const filed = useRef(new Map()); // message → dossiers où ses résultats sont déjà rangés
  const latest = useRef({});
  latest.current = { user, onFiled };

  const finish = useCallback(async (message, patientId, isLast) => {
    if (!message) return;
    const patientIds = [...new Set([...(filed.current.get(message.id) || []), patientId])];
    filed.current.set(message.id, patientIds);
    if (isLast) await latest.current.onFiled(message, patientIds);
  }, []);

  /** Lit des fichiers, range ce qui est certain, et rend le reste. */
  const take = useCallback(async (key, getFiles, records, message) => {
    const files = await getFiles();
    const { people, problems, hasIgnored } = await readReceived(files);
    const isIncomplete = problems.length > 0 || hasIgnored || Boolean(message && files.length < (message.attachments || []).length);
    if (!people.length) throw new ImportError(problems[0]?.message || 'Ce fichier ne contient aucun résultat de laboratoire.', 'empty');
    const sender = message?.sender_name || '';
    const waiting = [];
    const done = [];
    for (const [index, entry] of splitPeople(people).entries()) {
      const row = { id: `${key}:${index}`, message, files, sender, ...entry, ...judge(entry, records, { sender, niss: message?.patient_niss, isIncomplete }) };
      if (row.reason) { waiting.push(row); continue; }
      try {
        done.push(await fileResult(row.patient, { record: row.record, laboratory: sender, origin: originOf(message), user: latest.current.user, api }));
      } catch (error) {
        console.error('Résultat non rangé :', error?.message);
        waiting.push({ ...row, reason: `L'enregistrement s'est arrêté. ${plainError(error)}` });
      }
    }
    for (const [index, { patientId }] of done.entries()) await finish(message, patientId, !waiting.length && index === done.length - 1);
    return { waiting, count: done.filter(({ isNew }) => isNew).length, isKnown: done.length > 0 && done.every(({ isNew }) => !isNew) };
  }, [finish]);

  const run = useCallback(async (jobs) => {
    setRunning((n) => n + 1);
    let count = 0;
    try {
      const records = await loadPatients();
      for (const { key, name, getFiles, message } of jobs) {
        try {
          const result = await take(key, getFiles, records, message);
          count += result.count;
          if (result.isKnown && !message) toast.info(`${name} : déjà dans le dossier`);
          if (result.waiting.length) setRows((current) => [...current.filter((row) => !row.id.startsWith(`${key}:`)), ...result.waiting]);
        } catch (error) {
          console.error('Résultat de laboratoire non lu :', error?.message);
          const reason = error instanceof ImportError ? error.message : `Le fichier n'a pas pu être lu. ${plainError(error)}`;
          setRows((current) => [...current.filter((row) => !row.id.startsWith(`${key}:`)), { id: `${key}:0`, name, message, patient: null, reason }]);
        }
      }
    } catch (error) {
      jobs.forEach(({ message }) => message && seen.current.delete(message.id));
      toast.error("Les résultats de laboratoire n'ont pas pu être rangés", { description: plainError(error) });
    } finally {
      setRunning((n) => n - 1);
      if (count) {
        queryClient.invalidateQueries({ queryKey: ['labResults'] });
        queryClient.invalidateQueries({ queryKey: ['receivedLabs'] });
        toast.success(count > 1 ? `${count} résultats rangés dans les dossiers` : 'Résultat rangé dans le dossier');
      }
    }
  }, [queryClient, take]);

  useEffect(() => {
    if (!isActive || !user) return;
    const fresh = messages.filter((message) => isWaiting(message) && !seen.current.has(message.id));
    if (!fresh.length) return;
    fresh.forEach((message) => seen.current.add(message.id));
    run(fresh.map((message) => ({ key: message.id, name: message.subject, message, getFiles: () => loadAttachments(message) })));
  }, [messages, user, isActive, attempt, run]);

  const isOpen = (row) => !row.message || isWaiting(messages.find(({ id }) => id === row.message.id));
  const shown = rows.filter(isOpen);
  return {
    rows: shown,
    isReading: running > 0,
    /** Fichiers déposés par le médecin : chacun est lu à part, pour ne pas mélanger deux patients. */
    addFiles: (files) => run([...files].map((file) => ({ key: crypto.randomUUID(), name: file.name, getFiles: async () => [file] }))),
    /** Range un résultat selon le choix du médecin. */
    file: async (row, { record, laboratory }) => {
      const { patientId } = await fileResult(row.patient, { record, laboratory: laboratory || row.sender, origin: originOf(row.message), user, api });
      await finish(row.message, patientId, !shown.some((other) => other.id !== row.id && other.message && other.message.id === row.message?.id));
      // Le résultat paraît sous « À lire » avant de quitter « À vérifier » : l'écran passe de l'un à l'autre
      await queryClient.invalidateQueries({ queryKey: ['receivedLabs'] });
      setRows((current) => current.filter(({ id }) => id !== row.id));
      queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'receivedLabs' });
      return patientId;
    },
    drop: (id) => setRows((current) => current.filter((row) => row.id !== id)),
    retry: () => {
      rows.forEach((row) => row.message && seen.current.delete(row.message.id));
      setRows((current) => current.filter((row) => !row.message));
      setAttempt((n) => n + 1);
    },
  };
}
