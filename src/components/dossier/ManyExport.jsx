import React, { useEffect, useRef, useState } from 'react';
import { CircleCheck, Download, Loader2 } from 'lucide-react';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { plainError } from '@/lib/plainError';
import { exportMany } from './exportMany';

const START = { step: 'ready', done: 0, next: 0, parts: 0, missing: [] };

/**
 * Télécharge plusieurs dossiers en PMF. Une coupure ne fait pas tout recommencer.
 *
 * @param {string[]} patientIds
 * @param {string} action   nom de la trace, dans l'historique de chaque dossier
 * @param {string} details  pourquoi ces dossiers sortent
 */
export default function ManyExport({ patientIds, action, details }) {
  const [state, setState] = useState(START);
  const [withFiles, setWithFiles] = useState(true);
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  const total = patientIds.length;
  const countText = total > 1 ? `${total} dossiers` : `${total} dossier`;
  const isWorking = state.step === 'working';

  const run = async () => {
    const isStart = state.next === 0;
    if (isStart && !await ask({
      title: total > 1 ? `Télécharger ${total} dossiers complets ?` : 'Télécharger 1 dossier complet ?',
      text: 'Les fichiers contiennent tout le dossier médical, éléments confidentiels compris. Ils quittent FluxMed : gardez-les sur un support protégé, puis effacez-les. Chaque dossier garde une trace de cet export.',
      confirm: 'Télécharger',
    })) return;
    controller.current = new AbortController();
    setState((s) => ({ ...s, step: 'working', error: null }));
    try {
      await exportMany(patientIds, {
        withFiles, action, details, from: state.next, firstPart: state.parts + 1, signal: controller.current.signal,
        onProgress: (done) => setState((s) => ({ ...s, done })),
        onPart: ({ next, number, missing }) => setState((s) => ({ ...s, next, parts: number, missing: [...s.missing, ...missing] })),
      });
      setState((s) => ({ ...s, step: 'done' }));
    } catch (error) {
      const isStopped = controller.current.signal.aborted;
      setState((s) => ({ ...s, step: 'stopped', done: s.next, error: isStopped ? null : plainError(error) }));
    }
  };

  if (!total) return <p className="text-muted-foreground">Aucun dossier à exporter.</p>;
  if (state.step === 'done') {
    return (
      <div className="space-y-3">
        <p className="flex items-start gap-3 rounded-2xl bg-green-50 px-4 py-3 text-green-900" role="status"><CircleCheck className="mt-0.5 h-5 w-5 shrink-0" /><span>{state.parts > 1 ? `${countText} dans ${state.parts} fichiers, dans vos téléchargements.` : `${countText} dans 1 fichier, dans vos téléchargements.`}</span></p>
        {state.missing.length > 0 && <p className="text-sm text-muted-foreground">{state.missing.length > 1 ? `${state.missing.length} dossiers ne sont pas complets. « liste.csv », dans le fichier, dit ce qui manque.` : '1 dossier n\'est pas complet. « liste.csv », dans le fichier, dit ce qui manque.'}</p>}
        <Button variant="outline" size="sm" onClick={() => setState(START)}>Recommencer</Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Label className="flex min-h-11 cursor-pointer items-center gap-3 font-normal leading-snug">
        <Checkbox checked={withFiles} disabled={isWorking || state.next > 0} onCheckedChange={(value) => setWithFiles(value === true)} /><span>Avec les documents reçus et les PDF des labos (plus long)</span>
      </Label>
      {state.step === 'stopped' && (
        <p role="alert" className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-950">{state.error && <span>{state.error}</span>} <span>{state.next ? `${state.next} dossiers sur ${total} sont déjà téléchargés : vous pouvez reprendre là.` : "Rien n'est encore téléchargé."}</span></p>
      )}
      {isWorking && (
        <div className="space-y-2" role="status">
          <span className="block h-2.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true"><span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${(state.done / total) * 100}%` }} /></span>
          <p className="tabular text-sm text-muted-foreground">{`${state.done} dossiers sur ${total}. Gardez cette page ouverte.`}</p>
        </div>
      )}
      {isWorking
        ? <Button variant="outline" onClick={() => controller.current.abort()}><Loader2 className="animate-spin" /> Arrêter</Button>
        : <Button onClick={run}><Download /> {state.next ? 'Reprendre' : `Télécharger ${countText}`}</Button>}
    </div>
  );
}
