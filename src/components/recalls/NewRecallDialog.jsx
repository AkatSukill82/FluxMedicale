import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addMonths, format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { plainError } from '@/lib/plainError';
import PatientPicker from '../communication/PatientPicker';

const inMonths = (count) => format(addMonths(new Date(), count), 'yyyy-MM-dd');

/**
 * Un rappel libre : quoi, et pour quand.
 *
 * @param {object} [patient]  patient déjà connu ; sinon on le choisit dans `patients`
 */
export default function NewRecallDialog({ patient: known, patients = [], onClose }) {
  const queryClient = useQueryClient();
  const [patient, setPatient] = useState(known || null);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(() => inMonths(1));

  const save = useMutation({
    mutationFn: async () => {
      const user = await base44.auth.me();
      return base44.entities.FollowUpTask.create({
        patient_id: patient.id, task_type: 'CUSTOM', title: title.trim(), due_date: due, status: 'PENDING', assigned_to: user.email,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recalls'] });
      queryClient.invalidateQueries({ queryKey: ['follow-up-tasks'] });
      toast.success('Rappel ajouté');
      onClose();
    },
    onError: (error) => toast.error("Le rappel n'a pas été enregistré", { description: plainError(error) }),
  });

  const submit = (event) => {
    event.preventDefault();
    if (!patient) toast.error('Choisissez le patient.');
    else if (!title.trim()) toast.error('Indiquez ce qu\'il faut faire.');
    else if (!due) toast.error('Indiquez pour quand.');
    else save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>Nouveau rappel</DialogTitle>
            <DialogDescription>Il apparaît dans la liste et dans le dossier un mois avant la date. Rien n&apos;est envoyé au patient.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {!known && (
              <div>
                <Label htmlFor="rappel-patient">Patient</Label>
                <PatientPicker id="rappel-patient" patients={patients} value={patient?.id} onSelect={setPatient} />
              </div>
            )}
            <div>
              <Label htmlFor="rappel-titre">Que faut-il faire ?</Label>
              <Input id="rappel-titre" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contrôle de la tension" autoComplete="off" />
            </div>
            <div>
              <Label htmlFor="rappel-date">Pour le</Label>
              <Input id="rappel-date" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              <div className="mt-2 flex flex-wrap gap-2">
                {[[1, '1 mois'], [3, '3 mois'], [6, '6 mois'], [12, '1 an']].map(([count, label]) => (
                  <Button key={count} type="button" size="sm" variant={due === inMonths(count) ? 'default' : 'secondary'} onClick={() => setDue(inMonths(count))}>{label}</Button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Enregistrement…' : 'Ajouter'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
