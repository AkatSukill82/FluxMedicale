import React, { useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import { COMMON_ANALYSES, emptyRow, findMistake, FLAGS, flagOf, isAbnormal, readNumber, suggestFor, toResults, toRow } from './labData';
import { tr } from '@/i18n/translate';
import { COLON } from '@/i18n/language';

const MAX_FILE_MB = 10;
const today = () => format(new Date(), 'yyyy-MM-dd');
const COLUMNS = 'sm:grid-cols-[minmax(0,1fr)_5.5rem_6rem_6.25rem_6.25rem_2.75rem]';

/**
 * Encoder un rapport de laboratoire, ou en corriger un encodé à la main.
 *
 * Une ligne vide est toujours prête. Les analyses et les normes du bilan précédent
 * se reprennent en un geste : il ne reste que les valeurs à taper.
 */
export default function LabResultForm({ patientId, series, reports, report, onClose }) {
  const queryClient = useQueryClient();
  const listId = useId();
  const fileInput = useRef(null);
  const [date, setDate] = useState(report?.sample_date?.slice(0, 10) || today());
  const [laboratory, setLaboratory] = useState(report?.laboratory_name || reports[0]?.laboratory_name || '');
  const [rows, setRows] = useState(() => [...(report?.results || []).map(toRow), emptyRow()]);
  const [file, setFile] = useState(null);
  const [notes, setNotes] = useState(report?.notes || '');
  // Un nouvel essai après une coupure retrouve le résultat, et le fichier déjà envoyé.
  const [attempt] = useState(newAttempt);

  const names = [...new Set([...series.map((s) => s.name), ...COMMON_ANALYSES.map((a) => a.name)])];
  const previous = reports.find((r) => r.id !== report?.id && r.results?.length);
  const canReuse = previous && rows.every((r) => !r.name && !r.value);

  const setRow = (index, changes) => setRows((current) => {
    const next = current.map((row, i) => (i === index ? { ...row, ...changes } : row));
    return next.at(-1).name || next.at(-1).value ? [...next, emptyRow()] : next;
  });
  const setName = (index, name) => {
    const known = names.includes(name) ? suggestFor(name, series) : {};
    setRow(index, { name, ...known });
  };

  const save = useMutation({
    mutationFn: async () => {
      const user = await base44.auth.me();
      const results = toResults(rows);
      if (file && attempt.file !== file) Object.assign(attempt, { uri: await uploadPrivateFile(file), file });
      const data = {
        laboratory_name: laboratory.trim(),
        // Midi : la date du prélèvement ne change pas avec le fuseau horaire.
        sample_date: new Date(`${date}T12:00:00`).toISOString(),
        results,
        has_abnormal: results.some(isAbnormal),
        ...(notes.trim() || report ? { notes: notes.trim() } : {}),
        ...(file && { pdf_url: attempt.uri }),
      };
      if (report) return base44.entities.LabResult.update(report.id, data);
      return keepRecord(base44.entities.LabResult, attempt.records, 'result', {
        ...data,
        patient_id: patientId,
        source: 'manual',
        status: 'validated',
        prescriber_email: user.email,
        // Qui recopie un rapport vient de le lire.
        read_by: user.email,
        read_at: new Date().toISOString(),
      }, { ref: attempt.ref });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['labResults', patientId] });
      toast.success(report ? 'Résultat corrigé' : 'Résultat enregistré');
      onClose();
    },
    onError: (error) => toast.error("Le résultat n'a pas été enregistré. Votre saisie est conservée.", { description: plainError(error) }),
  });

  const submit = (event) => {
    event.preventDefault();
    const mistake = !laboratory.trim() ? 'Indiquez le laboratoire.'
      : !date || date > today() ? 'Indiquez la date du prélèvement.'
        : findMistake(rows) || (toResults(rows).length === 0 && !file && !report?.pdf_url ? 'Encodez au moins une valeur, ou joignez le rapport.' : null);
    if (mistake) toast.error(mistake);
    else save.mutate();
  };

  const chooseFile = (chosen) => {
    if (!chosen) return;
    if (chosen.size > MAX_FILE_MB * 1024 * 1024) toast.error(`Le fichier dépasse ${MAX_FILE_MB} Mo.`);
    else setFile(chosen);
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-3xl">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{report ? 'Corriger le résultat' : 'Encoder un résultat de laboratoire'}</DialogTitle>
            <DialogDescription>Recopiez aussi les normes du rapport : elles changent selon le labo, l&apos;âge et le sexe.</DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
              <div>
                <Label htmlFor={`${listId}-date`}>Prélèvement</Label>
                <Input id={`${listId}-date`} type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div>
                <Label htmlFor={`${listId}-labo`}>Laboratoire</Label>
                <Input id={`${listId}-labo`} value={laboratory} onChange={(e) => setLaboratory(e.target.value)} autoComplete="off" />
              </div>
            </div>

            {canReuse && (
              <Button type="button" variant="outline" onClick={() => setRows([...previous.results.map((r) => ({ ...toRow(r), value: '' })), emptyRow()])}>
                Reprendre les analyses du dernier bilan
              </Button>
            )}

            <div>
              <div aria-hidden="true" className={cn('hidden gap-2 pb-1.5 text-sm font-medium sm:grid', COLUMNS)}>
                <span>Analyse</span><span>Valeur</span><span>Unité</span><span>Norme min.</span><span>Norme max.</span>
              </div>
              <datalist id={listId}>{names.map((name) => <option key={name} value={name} />)}</datalist>
              <ul className="space-y-2">
                {rows.map((row, index) => {
                  const flag = flagOf(readNumber(row.value), readNumber(row.low), readNumber(row.high));
                  const label = row.name || `Ligne ${index + 1}`;
                  const field = (key, name, className) => (
                    <label className="min-w-0 max-sm:col-span-3">
                      {/* Sur ordinateur, l'en-tête du tableau suffit. */}
                      <span aria-hidden="true" className="mb-1 block text-sm text-muted-foreground first-letter:uppercase sm:hidden">{name}</span>
                      <Input
                        value={row[key]} onChange={(e) => setRow(index, { [key]: e.target.value })} aria-label={`${row.name || tr(label)}${COLON}${tr(name)}`}
                        className={className} autoComplete="off" inputMode={key === 'unit' ? undefined : 'decimal'}
                      />
                    </label>
                  );
                  return (
                    <li key={index} className={cn('grid grid-cols-6 gap-2 max-sm:rounded-2xl max-sm:border max-sm:p-3', COLUMNS)}>
                      <Input
                        list={listId} value={row.name} onChange={(e) => setName(index, e.target.value)} aria-label={`Ligne ${index + 1} : analyse`}
                        placeholder={index === rows.length - 1 ? 'Ajouter une analyse' : ''} className={cn((row.name || row.value) ? 'max-sm:col-span-5' : 'max-sm:col-span-6')} autoComplete="off"
                      />
                      {field('value', 'valeur', cn('font-semibold', isAbnormal({ flag }) && 'border-red-700 text-red-700'))}
                      {field('unit', 'unité')}
                      {field('low', 'norme min.')}
                      {field('high', 'norme max.')}
                      {(row.name || row.value) ? (
                        <Button type="button" variant="ghost" size="icon" className="max-sm:order-first max-sm:col-start-6 max-sm:row-start-1 max-sm:justify-self-end" aria-label={`Retirer : ${label}`} onClick={() => setRows((r) => r.filter((_, i) => i !== index))}><X /></Button>
                      ) : <span className="max-sm:hidden" />}
                      {isAbnormal({ flag }) && <p className="col-span-full -mt-1 text-sm font-medium text-red-700">{FLAGS[flag]}</p>}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <Label htmlFor={`${listId}-note`}>Remarque</Label>
              <Input id={`${listId}-note`} value={notes} onChange={(e) => setNotes(e.target.value)} autoComplete="off" />
            </div>

            <input ref={fileInput} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => { chooseFile(e.target.files?.[0]); e.target.value = ''; }} />
            <Button type="button" variant="outline" onClick={() => fileInput.current.click()}>
              <Paperclip /> <span className="max-w-[16rem] truncate">{file ? file.name : report?.pdf_url ? 'Remplacer le rapport joint' : 'Joindre le rapport (PDF ou photo)'}</span>
            </Button>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
