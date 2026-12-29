import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { recordPatientsExport } from '@/lib/auditLog';
import { withPictures } from '@/lib/paperPictures';
import { plainError } from '@/lib/plainError';
import { printHtml } from '@/lib/printHtml';
import { createPageUrl } from '@/utils';
import { newAttempt } from '../consultation/keepRecord';
import { isOwnMacro, MACROS, missingValues, needsOf, needsPatient, OWN, patientFullName } from './macros';
import { buildPrint, filledHtml } from './merge';
import { readMergeData } from './mergeData';
import { hasBlanks } from './models';

const COPY_STEP = 20;
/** Le document imprimé garde ses images jusque-là. */
const KEEP_IMAGES_MS = 5 * 60_000;
const letters = (n) => (n > 1 ? `${n} lettres` : '1 lettre');
const names = (patients) => {
  const shown = patients.slice(0, 3).map(patientFullName).join(', ');
  return patients.length > 3 ? `${shown} et ${patients.length - 3} de plus` : shown;
};

/**
 * Vérifie, imprime, puis propose de garder une copie dans chaque dossier.
 *
 * @param {object} letter  { title, html, settings }
 * @param {boolean} isRecord  la lettre est déjà dans le dossier du patient
 * @param {(html: string) => Promise} [onSent]  pour cette lettre-là : la noter comme remise
 */
export default function PrintDialog({ letter, macros, recipients, doctor, user, own, rights, canKeep, isRecord, onSent, onChooseRecipients, onClose }) {
  const [answers, setAnswers] = useState({});
  const [skipMissing, setSkipMissing] = useState(true);
  const [twoSided, setTwoSided] = useState(true);
  const [progress, setProgress] = useState(null); // lettres prêtes, pendant la préparation
  const [printed, setPrinted] = useState(null); // contextes imprimés
  const [error, setError] = useState('');
  const attempt = useRef(newAttempt()).current;
  const copied = useRef(0);
  const today = useRef(new Date()).current;

  const keys = macros.map(({ key }) => key);
  const needs = needsOf(keys, rights);
  const isForPatients = needsPatient(keys);
  const lacksPatient = isForPatients && !recipients.length;
  const ids = recipients.map((p) => p.id);
  const { data, isFetching, error: readError, refetch } = useQuery({
    queryKey: ['letter-merge', needs, ids],
    queryFn: () => readMergeData(needs, recipients),
    enabled: needs.length > 0 && !lacksPatient,
    // Un montant ou un rendez-vous a pu changer : toujours relu avant d'imprimer.
    staleTime: 0, gcTime: 0,
  });
  const isReady = !needs.length || (!!data && !isFetching);

  const contexts = useMemo(() => (recipients.length ? recipients : [null]).map((patient) => ({ patient, doctor, today, own, answers, data: patient && data?.get(patient.id) })), [recipients, doctor, today, own, answers, data]);
  const questions = macros.filter(({ key }) => isOwnMacro(key) && !own.find((m) => OWN + m.id === key)?.text);
  const unanswered = questions.filter(({ key }) => !answers[key]?.trim());
  const missing = isReady && !lacksPatient ? missingValues(macros.filter(({ key }) => !isOwnMacro(key)), contexts.map((context) => ({ id: context.patient?.id, context }))) : [];
  // Rien au profil du médecin : la même absence dans toutes les lettres.
  const ofDoctor = missing.filter(({ key }) => MACROS[key]?.group === 'Médecin');
  const ofPatients = missing.filter(({ key }) => MACROS[key]?.group !== 'Médecin');
  const incomplete = new Set(ofPatients.flatMap(({ letters: list }) => list));
  const complete = contexts.filter(({ patient }) => !incomplete.has(patient?.id));
  const canSkip = incomplete.size > 0 && complete.length > 0;
  const toPrint = canSkip && skipMissing ? complete : contexts;
  const isBusy = progress !== null;
  const byId = new Map(recipients.map((p) => [p.id, p]));

  const print = async () => {
    setError('');
    setProgress(0);
    try {
      const signed = await withPictures(doctor);
      const signedLetters = toPrint.map((context) => ({ ...context, doctor: signed }));
      const built = await buildPrint({ html: letter.html, contexts: signedLetters, settings: letter.settings, title: letter.title, twoSided: twoSided && toPrint.length > 1, onProgress: setProgress });
      const printedIds = toPrint.map(({ patient }) => patient?.id).filter(Boolean);
      if (printedIds.length && !(await recordPatientsExport(printedIds, { action: 'LETTERS_PRINT', details: letters(toPrint.length) }))) {
        built.release();
        throw new Error("L'impression n'a pas pu être notée dans l'historique des dossiers. Rien n'a été imprimé.");
      }
      printHtml(built.html);
      setTimeout(built.release, KEEP_IMAGES_MS);
      setPrinted(signedLetters);
    } catch (failure) {
      setError(plainError(failure));
    }
    setProgress(null);
  };

  const keep = async () => {
    setError('');
    setProgress(copied.current);
    try {
      if (isRecord) await onSent(filledHtml(letter.html, printed[0]));
      else {
        const sent_at = new Date().toISOString();
        for (let i = copied.current; i < printed.length; i += COPY_STEP) {
          const group = printed.slice(i, i + COPY_STEP).map((context) => ({ ref: `${attempt.ref}/${context.patient.id}`, context }));
          // Après une coupure, ce groupe a pu être enregistré sans que la réponse arrive.
          const known = attempt.started === i ? new Set((await base44.entities.Document.filter({ creation_ref: { $in: group.map((g) => g.ref) } }, undefined, COPY_STEP)).map((d) => d.creation_ref)) : new Set();
          attempt.started = i;
          const todo = group.filter(({ ref }) => !known.has(ref));
          if (todo.length) {
            await base44.entities.Document.bulkCreate(todo.map(({ ref, context }) => ({
              patient_id: context.patient.id, type: 'LETTER', title: letter.title, status: 'SENT', sent_via: 'PRINT', sent_at,
              content_html: filledHtml(letter.html, context), variables_snapshot: { mise_en_page: letter.settings },
              tags: ['lettre'], created_by: user.email, creation_ref: ref,
            })));
          }
          copied.current = i + group.length;
          setProgress(copied.current);
        }
      }
      onClose(isRecord ? 'sent' : 'kept');
    } catch (failure) {
      setError(`${plainError(failure)} Réessayez : aucune copie ne sera faite deux fois.`);
      setProgress(null);
    }
  };

  const isMany = contexts.length > 1;
  const canOfferCopy = printed && (isRecord || (canKeep && printed[0].patient));
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isBusy) onClose(); }}>
      <DialogContent className="max-w-lg">
        {printed ? (
          <>
            <DialogHeader>
              <DialogTitle>{canOfferCopy ? (isRecord ? 'La lettre est-elle partie ?' : printed.length > 1 ? 'Garder une copie dans chaque dossier ?' : 'Garder une copie dans le dossier ?') : 'Impression lancée'}</DialogTitle>
              <DialogDescription>
                {!canOfferCopy ? 'Votre navigateur affiche la fenêtre d’impression.'
                  : isRecord ? 'Elle sera notée « Envoyée » dans le dossier et ne pourra plus être modifiée. Vous pourrez la reprendre dans une nouvelle lettre.'
                    : `Chaque lettre, avec ses données, s'ajoute aux documents du patient (${letters(printed.length)}).`}
              </DialogDescription>
            </DialogHeader>
            {isBusy && printed.length > 1 && <p role="status" className="tabular text-sm text-muted-foreground">{progress} sur {printed.length}</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={isBusy} onClick={() => onClose()}>{canOfferCopy ? (isRecord ? 'Pas encore' : 'Non') : 'Fermer'}</Button>
              {canOfferCopy && <Button type="button" disabled={isBusy} onClick={keep}>{isBusy && <Loader2 className="animate-spin" />}{isRecord ? 'Oui, elle est partie' : 'Garder une copie'}</Button>}
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={(event) => { event.preventDefault(); print(); }} className="contents">
            <DialogHeader>
              <DialogTitle>{lacksPatient ? 'À qui est cette lettre ?' : isMany ? `Imprimer ${letters(contexts.length)}` : 'Imprimer la lettre'}</DialogTitle>
              <DialogDescription>
                {lacksPatient ? 'Elle contient des macros à remplir avec les données d’un patient. Choisissez au moins un destinataire.'
                  : 'Pour un fichier PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.'}
              </DialogDescription>
            </DialogHeader>
            {!lacksPatient && (
              <div className="space-y-4">
                {questions.map(({ key, label }) => (
                  <div key={key}>
                    <Label htmlFor={`reponse-${key}`}>{own.find((m) => OWN + m.id === key)?.name || label}</Label>
                    <Input id={`reponse-${key}`} value={answers[key] || ''} onChange={(e) => setAnswers({ ...answers, [key]: e.target.value })} autoComplete="off" />
                  </div>
                ))}
                {readError ? <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">Les données des patients n&apos;ont pas pu être lues. <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></p>
                  : !isReady && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Lecture des dossiers…</p>}
                {ofDoctor.length > 0 && (
                  <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
                    <p>Vide chez {doctor?.id === user?.id ? 'vous' : 'ce médecin'} : {ofDoctor.map(({ label }) => label.toLowerCase()).join(', ')}.</p>
                    {doctor?.id === user?.id && <Link to={createPageUrl('ProfilMedecin')} className="font-medium underline">Compléter dans Paramètres</Link>}
                  </div>
                )}
                {hasBlanks(letter.html) && <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">Il reste des « … » à compléter dans le texte.</p>}
                {ofPatients.length > 0 && (
                  <div className="space-y-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
                    <p className="font-medium">Il manque quelque chose dans {incomplete.size > 1 ? `${incomplete.size} dossiers` : 'un dossier'}</p>
                    <ul className="space-y-1">{ofPatients.map(({ key, label, letters: list }) => <li key={key}>{label} : {names(list.map((id) => byId.get(id)))}</li>)}</ul>
                    {canSkip && <label className="flex min-h-10 items-center gap-3"><Checkbox checked={skipMissing} onCheckedChange={(value) => setSkipMissing(value === true)} /> Ne pas imprimer {incomplete.size > 1 ? 'ces lettres' : 'cette lettre'}</label>}
                  </div>
                )}
                {toPrint.length > 1 && <label className="flex min-h-10 items-center gap-3"><Checkbox checked={twoSided} onCheckedChange={(value) => setTwoSided(value === true)} /> <span>Compatible recto verso<span className="block text-sm text-muted-foreground">Deux patients ne partagent jamais la même feuille.</span></span></label>}
                {isBusy && toPrint.length > 1 && <p role="status" className="tabular text-sm text-muted-foreground">Préparation : {progress} sur {toPrint.length}</p>}
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={isBusy} onClick={() => onClose()}>Annuler</Button>
              {lacksPatient ? <Button type="button" onClick={onChooseRecipients}>Choisir les destinataires</Button>
                : <Button type="submit" disabled={isBusy || !isReady || !!readError || unanswered.length > 0}>{isBusy && <Loader2 className="animate-spin" />}{toPrint.some(({ patient }) => incomplete.has(patient?.id)) ? 'Imprimer quand même' : toPrint.length > 1 ? `Imprimer ${letters(toPrint.length)}` : 'Imprimer'}</Button>}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
