import { strToU8, zipSync } from 'fflate';
import { base44 } from '@/api/base44Client';
import { downloadFile } from '@/components/facturation/exportUtils';
import { collectManyPatients } from '@/components/gdpr/patientExport';
import { toCsv } from '@/components/utils/csv';
import { recordPatientsExport } from '@/lib/auditLog';
import { gatherRecord, RECORD_ENTITIES } from './gatherRecord';
import { toKmehr } from './smf';

/** Dossiers lus ensemble. */
const READ_TOGETHER = 50;
/** Un fichier ZIP se ferme à la première de ces deux limites : le navigateur le garde en mémoire jusque-là. */
const PART_RECORDS = 200;
const PART_BYTES = 60 * 1024 * 1024;
const MAX_ATTACHED = 100 * 1024 * 1024;

const NOTICE = `Dossiers médicaux exportés de FluxMed, un fichier PMF (KMEHR) par patient.
Importez-les dans le nouveau logiciel, avec l'aide de son service technique.
La liste « liste.csv » dit ce qui manque dans chaque dossier.
Les factures, l'agenda et les messages n'y sont pas.
Ces fichiers contiennent des données de santé : gardez-les sur un support protégé, puis effacez-les.
`;

const plainName = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Exporte plusieurs dossiers en PMF, dans des fichiers ZIP téléchargés au fur et à mesure. Chaque dossier sorti laisse une
 * trace, écrite avant le téléchargement. Le contenu est ce que la personne connectée a le droit de lire.
 *
 * @param {string[]} patientIds
 * @param {{ withFiles: boolean, action: string, details: string, from?: number, firstPart?: number, signal: AbortSignal, onProgress: (done: number) => void, onPart: (part: { next: number, number: number, missing: object[] }) => void }} options
 *   `from`, `firstPart` : où reprendre ; `onPart` : un fichier est téléchargé, `next` dit d'où repartir
 */
export async function exportMany(patientIds, { withFiles, action, details, from = 0, firstPart = 1, signal, onProgress, onPart }) {
  const [doctor, { data: letterheads }] = await Promise.all([
    base44.auth.me(), base44.functions.invoke('cabinet', { action: 'letterheads' }).catch(() => ({ data: {} })),
  ]);
  const day = new Date().toLocaleDateString('sv-SE');
  let number = firstPart;
  let part = { ids: [], files: {}, rows: [], bytes: 0 };

  const close = async (next) => {
    if (!part.ids.length) return;
    // Un dossier ne sort pas de l'application sans laisser de trace.
    if (!await recordPatientsExport(part.ids, { action, details, resourceType: 'Dossier' })) throw new Error("L'export n'a pas pu être inscrit au journal.");
    const csv = `\uFEFF${toCsv([['Patient', 'Naissance', 'Fichier', 'Pas dans le fichier'], ...part.rows])}`;
    const bytes = zipSync({ ...part.files, 'liste.csv': strToU8(csv), 'LISEZ-MOI.txt': strToU8(`\uFEFF${NOTICE}`) }, { level: 6 });
    downloadFile([bytes], `dossiers-pmf-${day}-${number}.zip`, 'application/zip');
    onPart({ next, number, missing: part.rows.filter(([, , , left]) => left).map(([name, , , left]) => ({ name, left })) });
    number += 1;
    part = { ids: [], files: {}, rows: [], bytes: 0 };
  };

  for (let start = from; start < patientIds.length; start += READ_TOGETHER) {
    signal.throwIfAborted();
    const together = patientIds.slice(start, start + READ_TOGETHER);
    const collected = await collectManyPatients(together, { only: RECORD_ENTITIES });
    for (const [i, id] of together.entries()) {
      signal.throwIfAborted();
      const mine = collected.get(id);
      // Fusionné ou plus lisible entre-temps : il manque, et la liste le dit.
      if (!mine) part.rows.push(['Dossier devenu illisible', '', '', 'tout le dossier']);
      else {
        const record = await gatherRecord(id, { withFiles, withConfidential: true, maxAttached: MAX_ATTACHED, source: { collected: mine, doctor, letterheads } });
        const content = strToU8(toKmehr({ ...record, format: 'PMF' }));
        const file = `${String(start + i + 1).padStart(5, '0')}-${plainName(record.name) || 'patient'}.xml`;
        const left = [...record.leftOut, !withFiles && record.records.PatientDocument.length > 0 && 'documents reçus, non joints'].filter(Boolean).join(', ');
        part.ids.push(id);
        part.files[file] = content;
        part.rows.push([record.name, record.patient.birthDate || '', file, left]);
        part.bytes += content.length;
      }
      onProgress(start + i + 1);
      if (part.ids.length >= PART_RECORDS || part.bytes >= PART_BYTES) await close(start + i + 1);
    }
  }
  await close(patientIds.length);
}
