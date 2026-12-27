import React, { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Ellipsis } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { STATUSES, TRAJECTORIES } from '@/data/careTrajectories';
import { plainError } from '@/lib/plainError';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import ArchiveDialog from '../patients/ArchiveDialog';
import { ChoiceField, TextField } from '../patients/PatientField';
import { LookIcon } from '../patients/record/look';
import { problemOf, rulesOf } from './trajectories';

const FIELDS = ['start_date', 'end_date', 'specialist_name', 'specialist_seen_on'];

/**
 * Noter ou corriger un trajet de soins, dans la carte elle-même.
 *
 * @param {object} trajectory  sans `id` : un nouveau
 * @param {object[]} others  les autres trajets du patient
 * @param {() => void} onOther  en noter un autre : un patient peut en avoir deux
 */
export default function TrajectoryForm({ patient, trajectory, others, userEmail, onOther, onClose }) {
  const queryClient = useQueryClient();
  const attempt = useRef(newAttempt()).current;
  const [values, setValues] = useState({
    kind: trajectory.kind || '', status: trajectory.status || 'EN_COURS', ...Object.fromEntries(FIELDS.map((field) => [field, trajectory[field] || ''])),
  });
  const [problem, setProblem] = useState('');
  const [isArchiving, setIsArchiving] = useState(false);
  const rules = rulesOf(values.kind);
  const isEnded = values.status === 'TERMINE';
  const today = format(new Date(), 'yyyy-MM-dd');
  const set = (changes) => { setValues((prev) => ({ ...prev, ...changes })); setProblem(''); };
  const field = (name) => ({ id: `trajet-${name}`, value: values[name], onChange: (value) => set({ [name]: value }) });

  const finish = (message) => {
    queryClient.invalidateQueries({ queryKey: ['careTrajectories', patient.id] });
    toast.success(message);
    onClose();
  };
  const save = useMutation({
    mutationFn: (written) => (trajectory.id
      // Une case vidée s'efface aussi dans la fiche.
      ? base44.entities.CareTrajectory.update(trajectory.id, Object.fromEntries(Object.entries(written).map(([name, value]) => [name, value || null])))
      : keepRecord(base44.entities.CareTrajectory, attempt.records, 'trajectory',
        { patient_id: patient.id, ...Object.fromEntries(Object.entries(written).filter(([, value]) => value)) }, { ref: attempt.ref })),
    onSuccess: () => finish('Trajet de soins enregistré'),
    onError: (error) => setProblem(plainError(error)),
  });
  const archive = useMutation({
    mutationFn: (fields) => base44.entities.CareTrajectory.update(trajectory.id, fields),
    onSuccess: () => finish('Trajet de soins archivé'),
    onError: (error) => { setIsArchiving(false); setProblem(plainError(error)); },
  });

  const submit = (event) => {
    event.preventDefault();
    if (save.isPending) return;
    const written = {
      ...values, end_date: isEnded ? values.end_date : '',
      specialist_name: rules?.hasContract ? values.specialist_name.trim() : '', specialist_seen_on: rules?.hasContract ? values.specialist_seen_on : '',
    };
    const found = problemOf(written, others, today);
    if (found) setProblem(found);
    else save.mutate(written);
  };

  return (
    <section aria-label="Trajet de soins" className="min-w-0 rounded-xl bg-card p-3 text-sm">
      <div className="flex items-center gap-2.5">
        <LookIcon look="trajet" />
        <h3 className="min-w-0 flex-1 text-base font-semibold leading-tight">Trajet de soins</h3>
        {trajectory.id && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Autres actions du trajet"><Ellipsis /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onOther}>Noter un autre trajet</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setIsArchiving(true)}>Archiver ce trajet</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <form onSubmit={submit} noValidate className="mt-3 space-y-3">
        {trajectory.id ? <p className="font-semibold">{rules.label}</p> : (
          <ChoiceField
            id="trajet-kind" value={values.kind} label="Trajet" placeholder="Choisir" options={Object.entries(TRAJECTORIES).map(([kind, { label }]) => [kind, label])}
            onChange={(kind) => set({ kind, ...(!TRAJECTORIES[kind].hasContract && values.status === 'EN_ATTENTE' && { status: 'EN_COURS' }) })}
          />
        )}
        {rules && (
          <>
            <ChoiceField {...field('status')} label="État" options={Object.entries(STATUSES).filter(([status]) => rules.hasContract || status !== 'EN_ATTENTE')} />
            <div>
              <TextField {...field('start_date')} label="Début" type="date" max={today} />
              <p className="mt-1 text-muted-foreground">{rules.startHint}</p>
            </div>
            {isEnded && <TextField {...field('end_date')} label="Fin" type="date" max={today} />}
            {rules.hasContract && (
              <>
                <TextField {...field('specialist_name')} label="Spécialiste" maxLength={120} />
                <TextField {...field('specialist_seen_on')} label="Dernière consultation chez le spécialiste" type="date" max={today} />
              </>
            )}
          </>
        )}
        {problem && <p role="alert" className="font-medium text-red-700">{problem}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
          <Button type="submit" disabled={save.isPending}>Enregistrer</Button>
        </div>
      </form>
      <ArchiveDialog title={isArchiving ? 'Trajet de soins' : ''} userEmail={userEmail} isPending={archive.isPending} onConfirm={(fields) => archive.mutate(fields)} onClose={() => setIsArchiving(false)} />
    </section>
  );
}
