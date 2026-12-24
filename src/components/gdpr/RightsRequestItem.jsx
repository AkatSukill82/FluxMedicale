import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import AnswerRequestDialog from './AnswerRequestDialog';
import { REQUEST_TYPES, STATUS_LABELS, isPending, remaining, showDate } from './rightsRequests';

/**
 * Une demande du patient, son échéance et sa réponse.
 * `children` : ligne placée sous le titre, par exemple le nom du patient.
 */
export default function RightsRequestItem({ request, user, children }) {
  const [answering, setAnswering] = useState(false);
  const pending = isPending(request);
  const deadline = remaining(request);
  // Même règle que le serveur : le médecin chargé de la demande, ou l'administrateur.
  const canAnswer = pending && (user?.role === 'admin' || (request.assigned_to && request.assigned_to === user?.email));

  return (
    <li className={cn('space-y-2 rounded-2xl p-4', pending && deadline.late ? 'bg-red-50' : 'bg-muted')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{REQUEST_TYPES[request.request_type]?.label || request.request_type}</p>
        <span className={cn('rounded-full px-3 py-1 text-sm font-semibold',
          !pending ? 'bg-green-100 text-green-800' : deadline.late ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800')}
        >
          {pending ? deadline.text : STATUS_LABELS[request.status]}
        </span>
      </div>
      {children}
      <p className="text-sm text-muted-foreground">
        Reçue le {showDate(request.received_at)}
        {request.requested_by && ` de ${request.requested_by}`}
        {pending ? (request.due_at ? `, réponse attendue le ${showDate(request.due_at)}` : '') : `, clôturée le ${showDate(request.answered_at)}`}
      </p>
      {request.details && <p className="whitespace-pre-wrap break-words text-sm">{request.details}</p>}
      {request.answer && <p className="whitespace-pre-wrap break-words text-sm"><strong>Réponse :</strong> {request.answer}</p>}
      {canAnswer && <Button variant="outline" onClick={() => setAnswering(true)}>Répondre</Button>}
      {pending && !canAnswer && (
        <p className="text-sm text-muted-foreground">L'administrateur du cabinet répond à cette demande.</p>
      )}
      {answering && <AnswerRequestDialog request={request} onClose={() => setAnswering(false)} />}
    </li>
  );
}
