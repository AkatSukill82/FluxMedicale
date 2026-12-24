import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, Loader2 } from 'lucide-react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { QUESTIONNAIRES } from '@/data/questionnaires';
import { plainError } from '@/lib/plainError';
import { QUESTIONNAIRE_PATH } from '@/questionnaire/path';
import { timeOf } from './answers';
import { callQuestionnaire, useQuestionnaireStatus } from './useQuestionnaires';

/** Le QR code ne contient que l'adresse de la page : ni le code, ni le patient. */
function PageAddress() {
  const address = `${window.location.origin}${QUESTIONNAIRE_PATH}`;
  const [image, setImage] = useState('');
  useEffect(() => {
    QRCode.toDataURL(address, { width: 320, margin: 2, errorCorrectionLevel: 'M' }).then(setImage).catch(() => setImage(''));
  }, [address]);
  return (
    <div className="flex items-center gap-4">
      {image && <img src={image} alt={`QR code vers ${address}`} className="h-32 w-32 shrink-0 rounded-xl border" />}
      <ol className="min-w-0 list-decimal space-y-1.5 pl-5">
        <li>Prenez une tablette qui n&apos;est pas connectée à FluxMed.</li>
        <li>Scannez ce QR code, ou ouvrez <strong className="[overflow-wrap:anywhere]">{window.location.host}<wbr />{QUESTIONNAIRE_PATH}</strong></li>
        <li>Le patient entre le code et sa date de naissance.</li>
      </ol>
    </div>
  );
}

/**
 * Prépare le questionnaire d'un patient. Le code ne s'affiche qu'ici et une seule fois :
 * FluxMed n'en garde que l'empreinte.
 *
 * @param {{ id: string, name: string }} patient
 */
export default function QuestionnaireDialog({ patient, onClose }) {
  const queryClient = useQueryClient();
  const [prepared, setPrepared] = useState(null); // { id, code, expires_at }
  const { data: statuses } = useQuestionnaireStatus([patient.id], { every: 10_000 });
  const current = statuses?.[patient.id];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['questionnaire-status'] });

  const create = useMutation({
    mutationFn: (kind) => callQuestionnaire({ action: 'create', patient_id: patient.id, kind }),
    onSuccess: (result) => { setPrepared(result); refresh(); },
    onError: (error) => toast.error("Le questionnaire n'a pas été préparé", { description: plainError(error) }),
  });
  const cancel = useMutation({
    mutationFn: (id) => callQuestionnaire({ action: 'cancel', id }),
    onSuccess: () => { setPrepared(null); refresh(); toast.success('Code annulé'); },
    onError: (error) => { refresh(); toast.error("Le code n'a pas été annulé", { description: plainError(error) }); },
  });

  const isAnswered = prepared && current?.id === prepared.id && current.status === 'rempli';
  const isBlocked = prepared && current?.id === prepared.id && current.blocked;
  const waiting = !prepared && current?.status === 'en_attente' ? current : null;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Questionnaire avant la visite</DialogTitle>
          <DialogDescription>{patient.name}</DialogDescription>
        </DialogHeader>

        {isAnswered ? (
          <p role="status" className="flex items-center gap-2 rounded-2xl bg-green-50 p-4 font-medium text-green-950">
            <Check className="h-5 w-5 shrink-0" /> Le patient a répondu à {timeOf(current.submitted_at)}. Le médecin lit les réponses dans le dossier.
          </p>
        ) : prepared ? (
          <>
            <div className="rounded-2xl bg-secondary p-4 text-center">
              <p className="text-muted-foreground">Code</p>
              <p className="tabular text-4xl font-semibold tracking-wider">{prepared.code.replace(/(\d{4})/, '$1 ')}</p>
              <p className="mt-1 text-sm text-muted-foreground">Valable une fois, jusqu&apos;à {timeOf(prepared.expires_at)}</p>
            </div>
            <PageAddress />
            {isBlocked && <p role="alert" className="rounded-2xl bg-orange-50 p-4 text-orange-950">Code bloqué après cinq dates de naissance fausses. Vérifiez la date dans la fiche, puis préparez un nouveau code.</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-muted-foreground">{isBlocked ? '' : 'En attente du patient'}</p>
              {isBlocked
                ? <Button onClick={() => setPrepared(null)}>Nouveau code</Button>
                : <Button variant="ghost" className="text-red-700" onClick={() => cancel.mutate(prepared.id)} disabled={cancel.isPending}>Annuler le code</Button>}
            </div>
          </>
        ) : (
          <>
            {current?.status === 'rempli' && <p className="rounded-2xl bg-secondary p-4">Ce patient a déjà répondu à un questionnaire à {timeOf(current.submitted_at)}.</p>}
            {waiting && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-secondary p-4">
                <p className="min-w-0 flex-1 basis-56">
                  {waiting.blocked ? 'Le dernier code est bloqué. ' : `Un code attend le patient jusqu'à ${timeOf(waiting.expires_at)}. `}Un nouveau code le remplace.
                </p>
                <Button variant="outline" size="sm" onClick={() => cancel.mutate(waiting.id)} disabled={cancel.isPending}>Annuler le code</Button>
              </div>
            )}
            <div className="grid gap-2">
              {Object.entries(QUESTIONNAIRES).map(([kind, { label, content }]) => (
                <button
                  key={kind} type="button" onClick={() => create.mutate(kind)} disabled={create.isPending}
                  className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card px-4 py-2.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-sm text-muted-foreground">{content}</span>
                  </span>
                  {create.isPending && create.variables === kind ? <Loader2 className="h-5 w-5 animate-spin" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
                </button>
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
