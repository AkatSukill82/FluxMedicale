import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, FileDown, FlaskConical, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { getPatientDisplayName } from '@/components/agenda/agendaUtils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { recordPatientAccess } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import Destination, { frenchDay } from '../dossier/Destination';
import { compareIdentity } from '../dossier/receive';
import { Notice, plural } from '../import/importUi';
import { isAbnormal } from '../lab/labData';
import LabReport from '../lab/LabReport';
import { useLabResults } from '../lab/useLabResults';
import { BackToList } from '../patients/record/RecordList';
import { needsReview, NO_RECORD, UNKNOWN_LAB } from './labFiling';
import { useUnreadLabs } from './useLabFiling';
import { LoadingRows } from '@/components/Loading';
import EmptyState from '@/components/EmptyState';

const personText = ({ identity }) => [[...identity.given, identity.family].filter(Boolean).join(' '), frenchDay(identity.birthDate)].filter(Boolean).join(', ');
const abnormalCount = (reports) => reports.reduce((sum, { results }) => sum + (results || []).filter(isAbnormal).length, 0);

function Row({ id, name, isWritten = true, laboratory, date, reports = [], isWaiting, isSelected, onSelect }) {
  const abnormal = abnormalCount(reports);
  return (
    <li>
      <button
        type="button" aria-current={isSelected ? 'true' : undefined} onClick={() => onSelect(id)}
        className={cn('block w-full rounded-2xl px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', isSelected && 'bg-primary/15 hover:bg-primary/15')}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span translate={isWritten ? 'no' : undefined} className="min-w-0 break-words font-semibold leading-snug">{name}</span>
          <span className="tabular shrink-0 text-sm text-muted-foreground">{date}</span>
        </span>
        <span translate="no" className="block break-words text-sm text-muted-foreground empty:hidden">{laboratory}</span>
        <span className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
          {isWaiting && <Badge variant="outline" className="border-orange-300 bg-orange-50 text-orange-900">À vérifier</Badge>}
          {abnormal > 0 && <Badge variant="outline" className="border-red-200 text-red-700">{plural(abnormal, 'valeur hors normes', 'valeurs hors normes')}</Badge>}
        </span>
      </button>
    </li>
  );
}

/** Un résultat que FluxMed n'a pas rangé seul : le médecin voit pourquoi, lit les valeurs, et choisit le dossier. */
function Waiting({ row, records, onFile, onReview, onOpenMessage, onDrop }) {
  const { patient, reason, message } = row;
  const [choice, setChoice] = useState(row.record ? { record: row.record } : null);
  const [isSure, setIsSure] = useState(false);
  const [laboratory, setLaboratory] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const mustReview = !patient || needsReview(row);
  const match = choice?.record && patient ? compareIdentity(patient, choice.record) : null;
  const needsLab = patient?.labs.some((lab) => lab.laboratory_name === UNKNOWN_LAB);
  const canSave = choice && match !== 'other' && (match !== 'unsure' || isSure) && (!needsLab || laboratory.trim() || row.sender);

  const save = async () => {
    setIsSaving(true);
    try {
      await onFile(row, { record: choice.record, laboratory: laboratory.trim() });
      toast.success('Résultat rangé dans le dossier');
    } catch (error) {
      setIsSaving(false);
      if (error.patientId && choice.isNew) setChoice({ record: { id: error.patientId } });
      toast.error("Le résultat n'a pas été rangé. Vous pouvez recommencer.", { description: plainError(error) });
    }
  };

  return (
    <article className="space-y-4">
      <header>
        <p className="text-sm text-muted-foreground">{message ? <>Reçu de <span translate="no">{message.sender_name || message.sender}</span></> : 'Fichier ajouté'}</p>
        <h2 translate="no" className="break-words text-xl font-semibold leading-snug">{patient ? personText(patient) : message?.subject || row.name}</h2>
      </header>
      {(reason !== NO_RECORD || patient.warnings.length > 0) && (
        <Notice tone="alert" icon={AlertTriangle}>
          <p className="font-medium">{reason}</p>
          {patient?.warnings.length > 0 && <ul>{patient.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
        </Notice>
      )}
      {!mustReview && (
        <>
          <Destination patient={patient} records={records} choice={choice} onChoose={(next) => { setChoice(next); setIsSure(false); }} />
          {match === 'other' && <Notice tone="alert" icon={AlertTriangle}>Ce résultat concerne une autre personne : le numéro national ou la date de naissance est différent.</Notice>}
          {match === 'unsure' && (
            <Label className="flex cursor-pointer items-start gap-3 rounded-3xl bg-blush-soft px-5 py-4 font-normal leading-normal">
              <Checkbox checked={isSure} onCheckedChange={(value) => setIsSure(value === true)} className="mt-0.5" />
              <span>J&apos;ai vérifié : ce résultat concerne bien <strong translate="no">{getPatientDisplayName(choice.record)}</strong>.</span>
            </Label>
          )}
          {needsLab && (
            <div className="space-y-2">
              <Label htmlFor="labo-recu">De quel laboratoire viennent ces résultats ?</Label>
              <Input id="labo-recu" value={laboratory} onChange={(event) => setLaboratory(event.target.value)} placeholder={row.sender} autoComplete="off" />
            </div>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!mustReview && <Button size="lg" disabled={!canSave || isSaving} onClick={save}>{isSaving && <Loader2 className="animate-spin" />}{choice?.isNew ? 'Créer le dossier et ranger' : 'Ranger dans ce dossier'}</Button>}
        {mustReview && patient && <Button size="lg" onClick={() => onReview(row)}>Relire et ranger</Button>}
        {message && <Button size="lg" variant="outline" onClick={() => onOpenMessage(message)}>Ouvrir le message</Button>}
        {!message && <Button size="lg" variant="ghost" onClick={() => onDrop(row.id)}>Ne pas garder</Button>}
      </div>
      {!mustReview && patient.labs.map((lab) => (
        <section key={lab.ref} className="border-t pt-4">
          <h3 className="mb-2 break-words font-semibold"><span translate="no">{lab.laboratory_name === UNKNOWN_LAB ? laboratory || row.sender || '' : lab.laboratory_name}</span> <span className="tabular font-normal text-muted-foreground">{frenchDay(lab.sample_date)}</span></h3>
          <LabReport report={lab} series={[]} />
        </section>
      ))}
    </article>
  );
}

/** Un résultat déjà dans son dossier, à lire. */
function Unread({ report, name, currentUser }) {
  const { series } = useLabResults(report.patient_id);
  useEffect(() => {
    recordPatientAccess({ patientId: report.patient_id, action: 'VIEW', resourceType: 'LabResult', resourceId: report.id });
  }, [report.id, report.patient_id]);
  return (
    <article>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="tabular text-sm text-muted-foreground"><span translate="no">{report.laboratory_name}</span>, {frenchDay(report.sample_date)}</p>
          <h2 translate="no" className="break-words text-xl font-semibold leading-snug">{name}</h2>
        </div>
        <Button asChild variant="outline"><Link to={createPageUrl(`Patients?patient=${report.patient_id}`)}>Ouvrir le dossier <ArrowRight /></Link></Button>
      </header>
      <LabReport report={report} series={series} currentUser={currentUser} canEdit />
    </article>
  );
}

/**
 * Les résultats de laboratoire reçus : ceux à vérifier, puis ceux déjà rangés et pas encore lus.
 *
 * @param {object} filing  résultat de useLabFiling
 */
export default function LabInbox({ filing, currentUser, onReview, onOpenMessage }) {
  const { rows, isReading, addFiles, file, drop } = filing;
  const { data: unread = [], isLoading, isError, refetch } = useUnreadLabs(currentUser, true);
  // Les noms de tous les patients cités, même au-delà de la première page de la liste
  const ids = [...new Set(unread.map((report) => report.patient_id))].sort();
  const { data: patients = [] } = useQuery({
    queryKey: ['receivedLabs', 'patients', ids],
    queryFn: () => base44.entities.Patient.filter({ id: { $in: ids } }, '-created_date', ids.length),
    enabled: ids.length > 0,
    placeholderData: (previous) => previous,
  });
  const { data: records = [] } = useQuery({
    queryKey: ['receivedLabs', 'records'],
    queryFn: () => import('../import/importJob').then(({ loadPatients }) => loadPatients()),
    enabled: rows.length > 0,
  });
  const [selectedId, setSelectedId] = useState(null);
  const [isOver, setIsOver] = useState(false);
  const input = useRef(null);
  const nameOf = (id) => getPatientDisplayName(patients.find((patient) => patient.id === id));

  const order = [...rows.map((row) => row.id), ...unread.map((report) => report.id)];
  const position = useRef(0);
  const at = order.indexOf(selectedId);
  const isDone = Boolean(selectedId) && !order.length && !isLoading;
  useEffect(() => { if (isDone) setSelectedId(null); }, [isDone]);
  if (at >= 0) position.current = at;
  // Un résultat lu ou rangé quitte la liste : le suivant prend sa place
  const shownId = selectedId === null ? null : at >= 0 ? selectedId : order[Math.min(position.current, order.length - 1)] ?? null;
  const row = rows.find(({ id }) => id === shownId);
  const report = unread.find(({ id }) => id === shownId);

  const take = (files) => { if (files.length) addFiles(files); };
  return (
    <div
      className={cn('space-y-4 rounded-3xl', isOver && 'outline-dashed outline-2 outline-offset-4 outline-primary')}
      onDragOver={(event) => { event.preventDefault(); setIsOver(true); }} onDragLeave={() => setIsOver(false)}
      onDrop={(event) => { event.preventDefault(); setIsOver(false); take(event.dataTransfer.files); }}
    >
      <div className={cn('flex flex-wrap items-center justify-between gap-3', shownId && 'max-md:hidden')}>
        <p className="min-w-0 flex-1 basis-72 text-muted-foreground">Quand le patient est certain, FluxMed range le résultat dans son dossier. Sinon, vous choisissez.</p>
        <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { take(event.target.files); event.target.value = ''; }} />
        <Button variant="outline" disabled={isReading} onClick={() => input.current?.click()}>{isReading ? <Loader2 className="animate-spin" /> : <FileDown />} {isReading ? 'Lecture…' : 'Ajouter des fichiers'}</Button>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)] xl:grid-cols-[minmax(20rem,1fr)_minmax(0,3fr)]">
        <div className={cn('min-w-0 space-y-4 rounded-3xl border bg-card p-3', shownId && 'max-md:hidden')}>
          {rows.length > 0 && (
            <section>
              <h2 className="px-3 pb-1 font-semibold">À vérifier <span className="tabular font-normal text-muted-foreground">{rows.length}</span></h2>
              <ul className="space-y-0.5">
                {rows.map((entry) => (
                  <Row
                    key={entry.id} id={entry.id} isWaiting isSelected={entry.id === shownId} onSelect={setSelectedId} reports={entry.patient?.labs}
                    name={entry.patient ? personText(entry.patient) || entry.name || entry.message?.subject : entry.name || entry.message?.subject}
                    laboratory={entry.patient?.labs.find((lab) => lab.laboratory_name !== UNKNOWN_LAB)?.laboratory_name || entry.sender}
                    date={frenchDay(entry.patient?.labs[0]?.sample_date || entry.message?.received_date)}
                  />
                ))}
              </ul>
            </section>
          )}
          <section>
            <h2 className="px-3 pb-1 font-semibold">À lire <span className="tabular font-normal text-muted-foreground">{unread.length || ''}</span></h2>
            {isError ? <p role="alert" className="flex flex-wrap items-center gap-2 px-3 py-2 text-orange-900">Les résultats n&apos;ont pas pu être chargés. <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></p>
              : isLoading ? <LoadingRows rows={4} hasTile={false} label="Chargement des résultats" />
                : unread.length === 0 ? <p className="px-3 py-2 text-muted-foreground">Aucun résultat à lire.</p> : (
                  <ul className="space-y-0.5">
                    {unread.map((entry) => (
                      <Row
                        key={entry.id} id={entry.id} isSelected={entry.id === shownId} onSelect={setSelectedId} reports={[entry]}
                        name={nameOf(entry.patient_id) || 'Patient'} isWritten={Boolean(nameOf(entry.patient_id))} laboratory={entry.laboratory_name} date={frenchDay(entry.sample_date)}
                      />
                    ))}
                  </ul>
                )}
          </section>
        </div>

        <div className={cn('min-w-0 rounded-3xl border bg-card p-5', !shownId && 'max-md:hidden')}>
          {shownId && <div className="md:hidden"><BackToList onBack={() => setSelectedId(null)} /></div>}
          {row ? <Waiting key={row.id} row={row} records={records} onFile={file} onReview={onReview} onOpenMessage={onOpenMessage} onDrop={drop} />
            : report ? <Unread key={report.id} report={report} name={nameOf(report.patient_id)} currentUser={currentUser} />
              : <EmptyState icon={FlaskConical} tone="aqua" title={order.length ? 'Choisissez un résultat' : 'Tout est lu'} text={order.length ? "Il s'ouvre ici, avec les valeurs hors normes en évidence." : 'Un nouveau résultat apparaîtra ici.'} className="md:h-full" />}
        </div>
      </div>
    </div>
  );
}
