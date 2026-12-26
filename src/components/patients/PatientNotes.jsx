import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { plainError } from '@/lib/plainError';
import { useOnlineStatus } from '../OfflineIndicator';
import { mergeNotes } from './mergeNotes';
import { LookIcon } from './record/look';

const DELAY = 1200;
/** Pas encore enregistré, par personne et par patient : rouvrir le dossier le retrouve. Jamais écrit sur l'appareil. */
const unsaved = new Map();

/** Notes libres sur le patient, enregistrées toutes seules. Le secrétariat ne peut pas les lire (Patient.jsonc). */
export default function PatientNotes({ patient, currentUser, canEdit }) {
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const patientId = patient.id;
  const key = `${currentUser?.email}|${patientId}`;
  const saved = patient.notes_importantes || '';
  const [text, setText] = useState(() => unsaved.get(key)?.text ?? saved);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const timer = useRef(0);
  const running = useRef(null);
  const isMounted = useRef(false);

  // Un collègue a écrit pendant que ce dossier était ouvert, sans rien en cours ici.
  useEffect(() => { if (!unsaved.has(key)) setText(saved); }, [key, saved]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (running.current) await running.current;
    if (!unsaved.has(key)) return;
    const run = async () => {
      setStatus('saving');
      try {
        const [now] = await base44.entities.Patient.filter({ id: patientId }, undefined, 1, 0, ['id', 'notes_importantes']);
        if (!now) throw new Error("Ce dossier n'est plus accessible. Copiez vos notes avant de fermer.");
        const { base, text: mine } = unsaved.get(key);
        const theirs = now.notes_importantes || '';
        const written = mergeNotes(base, theirs, mine);
        await base44.entities.Patient.update(patientId, { notes_importantes: written });
        const { text: latest } = unsaved.get(key);
        if (latest === mine) unsaved.delete(key);
        // Tapé pendant l'enregistrement : la suite repart de ce qui vient d'être écrit.
        else unsaved.set(key, { base: written, text: mergeNotes(mine, written, latest) });
        queryClient.setQueriesData({ queryKey: ['patient', patientId] }, (old) => old && { ...old, notes_importantes: written });
        setText(unsaved.get(key)?.text ?? written);
        if (written !== mine) toast.info('Un collègue a aussi écrit dans ces notes. Les deux textes sont réunis : relisez-les.');
        setStatus('saved');
      } catch (failure) {
        setError(plainError(failure));
        setStatus('error');
        if (!isMounted.current) toast.error("Vos notes ne sont pas enregistrées. Rouvrez le dossier : votre texte y est encore.");
        return false;
      }
      return true;
    };
    running.current = run();
    const isDone = await running.current;
    running.current = null;
    if (isDone && unsaved.has(key)) await save();
  }, [key, patientId, queryClient]);

  const write = (value) => {
    setText(value);
    unsaved.set(key, { base: unsaved.get(key)?.base ?? saved, text: value });
    if (status !== 'saving') setStatus('dirty');
    clearTimeout(timer.current);
    timer.current = setTimeout(save, DELAY);
  };

  useEffect(() => {
    isMounted.current = true;
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    const onLeave = (event) => { if (unsaved.has(key)) event.preventDefault(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onLeave);
    save();
    return () => {
      isMounted.current = false;
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onLeave);
      save();
    };
  }, [key, save]);

  const isReadOnly = !canEdit || !isOnline;
  return (
    <section className="rounded-xl bg-card p-3 text-sm">
      <div className="mb-2.5 flex items-center gap-2.5">
        <LookIcon look="note" />
        <h3 className="flex-1 text-base font-semibold">Notes</h3>
        <p role="status" className="text-muted-foreground">
          {{ dirty: 'Enregistrement…', saving: 'Enregistrement…', saved: 'Enregistré' }[status]}
        </p>
      </div>
      <Textarea
        value={text} readOnly={isReadOnly} maxLength={20000} aria-label="Notes sur ce patient"
        placeholder={isReadOnly ? 'Aucune note.' : 'À retenir sur ce patient…'}
        onChange={(event) => write(event.target.value)} onBlur={save}
        className="max-h-[50vh] min-h-20 rounded-lg border-yellow-200 bg-yellow-50 px-3 py-2 shadow-none [field-sizing:content]"
      />
      {status === 'error' && (
        <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 font-medium text-red-700">
          <p className="min-w-0 flex-1 basis-40">Pas enregistré. {error}</p>
          <Button variant="outline" size="sm" onClick={save}>Réessayer</Button>
        </div>
      )}
      <p className="mt-1.5 text-muted-foreground">
        {!isOnline ? 'Sans connexion, les notes se lisent mais ne se changent pas.' : 'Lues par les médecins de ce dossier, jamais par le secrétariat.'}
      </p>
    </section>
  );
}
