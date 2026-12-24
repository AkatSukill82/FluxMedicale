import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { nextScreening, PROGRAMS } from './recalls';

const today = () => format(new Date(), 'yyyy-MM-dd');

/** Noter un dépistage fait, ou que le patient n'est pas concerné. */
export default function ScreeningDialog({ patient, program, onClose }) {
  const queryClient = useQueryClient();
  const { label, tests } = PROGRAMS[program];
  const [test, setTest] = useState(tests[0][0]);
  const [doneAt, setDoneAt] = useState('');
  const [nextDue, setNextDue] = useState('');
  const [reason, setReason] = useState('');
  const [isConcerned, setIsConcerned] = useState(true);

  const change = (nextTest, nextDate) => {
    setTest(nextTest);
    setDoneAt(nextDate);
    setNextDue(nextScreening(program, nextTest, nextDate));
  };

  const save = useMutation({
    mutationFn: () => base44.entities.Screening.create({
      patient_id: patient.id, program,
      ...(isConcerned
        ? { status: 'FAIT', test, done_at: doneAt, ...(nextDue && { next_due: nextDue }) }
        : { status: 'NON_CONCERNE', done_at: today(), ...(reason.trim() && { notes: reason.trim() }) }),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recalls'] });
      queryClient.invalidateQueries({ queryKey: ['screenings', patient.id] });
      toast.success(isConcerned ? 'Dépistage noté' : 'Noté : patient non concerné');
      onClose();
    },
    onError: (error) => toast.error("Le dépistage n'a pas été enregistré", { description: plainError(error) }),
  });

  const submit = (event) => {
    event.preventDefault();
    if (isConcerned && (!doneAt || doneAt > today())) toast.error('Indiquez la date du dépistage.');
    else if (isConcerned && nextDue && nextDue <= doneAt) toast.error('Le prochain dépistage doit suivre celui-ci.');
    else save.mutate();
  };

  const choice = (selected) => cn(
    'min-h-11 rounded-2xl border px-4 py-2 text-left font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    selected ? 'border-blush bg-blush' : 'bg-secondary hover:bg-accent'
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>{getPatientDisplayName(patient)}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={isConcerned} className={choice(isConcerned)} onClick={() => setIsConcerned(true)}>Dépistage fait</button>
              <button type="button" aria-pressed={!isConcerned} className={choice(!isConcerned)} onClick={() => setIsConcerned(false)}>Pas concerné</button>
            </div>
            {isConcerned ? (
              <>
                {tests.length > 1 && (
                  <div className="grid gap-2">
                    {tests.map(([name]) => <button key={name} type="button" aria-pressed={test === name} className={choice(test === name)} onClick={() => change(name, doneAt)}>{name}</button>)}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="depistage-date">Fait le</Label>
                    <Input id="depistage-date" type="date" max={today()} value={doneAt} onChange={(e) => change(test, e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="depistage-suivant">Prochain</Label>
                    <Input id="depistage-suivant" type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {doneAt && !nextDue ? 'Sans date suivante, le patient ne sera plus rappelé pour ce dépistage.' : 'Changez la date suivante selon le résultat ou le risque du patient.'}
                </p>
              </>
            ) : (
              <div>
                <Label htmlFor="depistage-raison">Raison (facultatif)</Label>
                <Input id="depistage-raison" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Opération, suivi chez un spécialiste, refus" />
              </div>
            )}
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
