import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { plainError } from '@/lib/plainError';
import { doneWithUndo } from '@/lib/undo';
import ChapterIVRequestDetail from '../chapterIV/ChapterIVRequestDetail';
import OfficeRequestReview from '../secretariat/OfficeRequestReview';
import { Task, TaskList } from '../TaskList';
import { getPatientFullName } from './prescriptionService';
import RenewalReview from './RenewalReview';
import { isOfficeRequest, taskText, useMedicationTasks } from './useMedicationRequests';

const ACTIONS = { renewal: 'Décider', missing: 'Créer', reminder: 'Fait', chapterIV: 'Ouvrir', expiring: 'Ouvrir' };

/** Ce qui attend une décision pour les médicaments de ce patient. Rien à décider : rien à l'écran. */
export default function PatientMedicationTasks({ patient, canPrescribe }) {
  const queryClient = useQueryClient();
  const { tasks, isError, refetch } = useMedicationTasks({ patientId: patient.id });
  const [opened, setOpened] = useState(null);
  const close = () => setOpened(null);
  const refresh = () => ['allPrescriptionReminders', 'prescriptionReminders'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
  const complete = useMutation({
    mutationFn: (id) => base44.entities.PrescriptionReminder.update(id, { status: 'completed' }),
    onSuccess: (_, id) => {
      refresh();
      doneWithUndo('Rappel fait', async () => { await base44.entities.PrescriptionReminder.update(id, { status: 'active' }); refresh(); });
    },
    onError: (error) => toast.error("Le rappel n'a pas été mis à jour", { description: plainError(error) }),
  });
  if (!tasks.length && !isError) return null;
  const { kind, record } = opened || {};

  return (
    <section aria-label="Demandes pour ce patient" className="space-y-2">
      <h2 className="px-1 text-sm font-semibold text-muted-foreground">À traiter</h2>
      {isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
          <p className="flex-1">Une partie des demandes n&apos;a pas pu être chargée.</p>
          <Button variant="outline" size="sm" onClick={refetch}>Réessayer</Button>
        </div>
      )}
      {tasks.length > 0 && (
        <TaskList>
          {tasks.map((task) => (
            <Task
              key={`${task.kind}-${task.record.id}`} title={taskText(task)} action={isOfficeRequest(task.record) ? 'Décider' : ACTIONS[task.kind]}
              badge={task.record.priority === 'URGENT' && <Badge className="bg-red-600 text-white">Urgent</Badge>}
              disabled={task.kind === 'reminder' ? complete.isPending : ['renewal', 'missing'].includes(task.kind) && !canPrescribe}
              onAction={() => (task.kind === 'reminder' ? complete.mutate(task.record.id) : setOpened(task))}
            />
          ))}
        </TaskList>
      )}
      {record && isOfficeRequest(record) && <OfficeRequestReview request={record} patient={patient} onClose={close} />}
      {record && !isOfficeRequest(record) && ['renewal', 'missing'].includes(kind) && <RenewalReview request={record} patient={patient} onClose={close} />}
      {['chapterIV', 'expiring'].includes(kind) && <ChapterIVRequestDetail isOpen request={record} patientName={getPatientFullName(patient)} birthDate={patient.birthDate} onClose={close} onRefresh={refetch} />}
    </section>
  );
}
