import React, { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addMonths, format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { recordAudit } from '@/lib/auditLog';
import { usageRefusal } from '@/lib/patientChoices';
import { plainError } from '@/lib/plainError';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import { OPEN_TASKS } from '../recalls/recalls';

const STEP = 5;

/** Un rappel par patient de la liste, dans « À rappeler ». Rien n'est envoyé aux patients. */
export default function RecallListDialog({ list, suggestion, onClose }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(suggestion);
  const [due, setDue] = useState(() => format(addMonths(new Date(), 1), 'yyyy-MM-dd'));
  const [done, setDone] = useState(0);
  const attempt = useRef(newAttempt()).current;
  const patients = list.map(({ patient }) => patient);
  const allowed = patients.filter((p) => !usageRefusal(p, 'rappels'));
  const refused = patients.length - allowed.length;

  const save = useMutation({
    mutationFn: async () => {
      const user = await base44.auth.me();
      const open = await base44.entities.FollowUpTask.filter({ status: { $in: OPEN_TASKS }, title: title.trim() }, 'due_date', 5000);
      const ours = new Set(Object.values(attempt.records).map((r) => r.id).filter(Boolean));
      const known = new Set(open.filter((t) => !ours.has(t.id)).map((t) => t.patient_id));
      const todo = allowed.filter((p) => !known.has(p.id));
      for (let i = 0; i < todo.length; i += STEP) {
        await Promise.all(todo.slice(i, i + STEP).map((p) => keepRecord(base44.entities.FollowUpTask, attempt.records, p.id, {
          patient_id: p.id, task_type: 'CUSTOM', title: title.trim(), due_date: due, status: 'PENDING', assigned_to: user.email, source: 'ANALYSE',
        }, { ref: `${attempt.ref}/${p.id}` })));
        setDone(Math.min(todo.length, i + STEP));
      }
      return { created: todo.length, known: allowed.length - todo.length };
    },
    onSuccess: ({ created, known }) => {
      ['recalls', 'follow-up-tasks'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
      recordAudit({ action: 'ANALYSIS_RECALLS', target_entity: 'FollowUpTask', details: `${created} rappels créés depuis une analyse` });
      toast.success(created > 1 ? `${created} rappels ajoutés` : `${created} rappel ajouté`, { description: known ? `${known} déjà dans la liste.` : 'Dans Agenda, « À rappeler ».' });
      onClose();
    },
    onError: (error) => toast.error("Tous les rappels n'ont pas été ajoutés. Réessayez : aucun ne sera créé deux fois.", { description: plainError(error) }),
  });
  const submit = (event) => { event.preventDefault(); if (title.trim() && due) save.mutate(); };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{allowed.length > 1 ? `Rappeler ${allowed.length} patients` : 'Rappeler le patient'}</DialogTitle>
            <DialogDescription>
              Ils apparaissent dans la liste « À rappeler ». Rien n&apos;est envoyé aux patients.
              {refused > 0 && ` ${refused === 1 ? 'Un patient refuse' : `${refused} patients refusent`} les rappels et n'y ${refused === 1 ? 'sera' : 'seront'} pas.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="rappels-titre">Que faut-il faire ?</Label>
              <Input id="rappels-titre" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoComplete="off" disabled={save.isPending} />
            </div>
            <div>
              <Label htmlFor="rappels-date">Pour le</Label>
              <Input id="rappels-date" type="date" value={due} onChange={(e) => setDue(e.target.value)} disabled={save.isPending} />
            </div>
            {save.isPending && <Progress value={(done / allowed.length) * 100} className="h-2" aria-label="Rappels ajoutés" />}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
            <Button type="submit" disabled={!allowed.length || !title.trim() || !due || save.isPending}>{save.isPending ? 'Ajout…' : 'Ajouter à la liste'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
