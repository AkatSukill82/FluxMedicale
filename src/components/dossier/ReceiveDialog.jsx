import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CircleCheck, FileDown, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { getPatientDisplayName } from '@/components/agenda/agendaUtils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { recordAuditBatch } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { loadPatients } from '../import/importJob';
import { runImport } from '../import/importRun';
import { Notice, plural } from '../import/importUi';
import { summarize } from '../import/matching';
import LabReport from '../lab/LabReport';
import Destination, { frenchDay, personText } from './Destination';
import PdfLines from './PdfLines';
import { compareIdentity, findRecords, ImportError, joinPeople, readLines, readReceived } from './receive';

const CONTENTS = [
  ['allergies', 'allergie', 'allergies'], ['history', 'antécédent ou problème', 'antécédents et problèmes'], ['medications', 'traitement en cours', 'traitements en cours'], ['pastMedications', 'ancien traitement', 'anciens traitements'],
  ['vaccinations', 'vaccin', 'vaccins'], ['consultations', 'consultation', 'consultations'], ['labs', 'résultat de laboratoire', 'résultats de laboratoire'], ['vitals', 'relevé de mesures', 'relevés de mesures'], ['documents', 'document', 'documents'],
];
const UNKNOWN_LAB = 'Laboratoire non précisé';
const SHOWN_LABS = 3;
const today = () => new Date().toLocaleDateString('sv-SE');

function Choose({ problems, onFiles }) {
  const [isOver, setIsOver] = useState(false);
  const input = useRef(null);
  const take = (list) => { if (list.length) onFiles([...list]); };
  return (
    <div className="space-y-4">
      {problems.map((problem, i) => <Notice key={i} tone="alert" icon={AlertTriangle}>{problem.file && <strong>{problem.file} : </strong>}{problem.message}</Notice>)}
      <div
        onDragOver={(event) => { event.preventDefault(); setIsOver(true); }} onDragLeave={() => setIsOver(false)}
        onDrop={(event) => { event.preventDefault(); setIsOver(false); take(event.dataTransfer.files); }}
        className={`flex flex-col items-center gap-3 rounded-3xl px-4 py-10 text-center transition-colors ${isOver ? 'bg-blush' : 'bg-secondary'}`}
      >
        <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { take(event.target.files); event.target.value = ''; }} />
        <Button size="lg" onClick={() => input.current?.click()}><FileDown /> Choisir le fichier</Button>
        <p className="max-w-md text-muted-foreground">SMF, PMF, SumEHR, FHIR, PDF, ou résultat de laboratoire (HealthOne, Medidoc, KMEHR). Vous relisez tout avant d&apos;enregistrer.</p>
      </div>
    </div>
  );
}

/**
 * Ajoute au dossier ce qu'un médecin a reçu : un fichier de son ordinateur, ou les pièces d'un message eHealthBox.
 *
 * @param {object} [patient]  dossier ouvert ; le fichier d'une autre personne y est refusé
 * @param {() => Promise<File[]>} [load]  fichiers à lire tout de suite ; sans lui, le médecin choisit
 * @param {{ source: string, source_message_id?: string }} [origin]
 * @param {string} [sender]  expéditeur du message, proposé comme nom du laboratoire
 * @param {(patientId: string) => void} [onAdded]
 */
export default function ReceiveDialog({ patient: opened, load, origin = { source: 'fichier' }, sender = '', onAdded, onClose }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState({ step: load ? 'reading' : 'choose', progress: 0, problems: [] });
  const [choice, setChoice] = useState(null);
  const [isSure, setIsSure] = useState(false);
  const [labName, setLabName] = useState('');
  const controller = useRef(null);
  const started = useRef(null); // dossier déjà créé par un essai interrompu
  const set = (changes) => setState((current) => ({ ...current, ...changes }));

  const read = useCallback(async (getFiles) => {
    controller.current?.abort();
    const { signal } = controller.current = new AbortController();
    setState({ step: 'reading', progress: 0, problems: [] });
    try {
      const { people, problems } = await readReceived(await getFiles(), { signal, onProgress: (progress) => { if (!signal.aborted) setState((current) => ({ ...current, progress })); } });
      if (signal.aborted) return;
      if (!people.length) { setState({ step: 'choose', problems: problems.length ? problems : [{ message: 'Aucun dossier dans ce fichier.' }] }); return; }
      const joined = joinPeople(people);
      if (!joined) {
        setState({ step: 'choose', problems: [{ message: 'Ces fichiers parlent de plusieurs patients. Ajoutez-les un par un, ou passez par « Reprendre les patients d\'un autre logiciel ».' }] });
        return;
      }
      const records = await loadPatients(signal);
      const same = findRecords(joined, records);
      setChoice(opened ? { record: opened, isFixed: true } : same.length === 1 ? { record: same[0].record } : null);
      setState({ step: 'review', people, records, problems, patient: joined });
    } catch (error) {
      if (signal.aborted) return;
      console.error('Dossier reçu :', error?.message);
      setState({ step: 'choose', problems: [{ message: error instanceof ImportError ? error.message : `Le fichier n'a pas pu être lu. ${plainError(error)}` }] });
    }
  }, [opened]);

  useEffect(() => {
    if (load) read(load);
    return () => controller.current?.abort();
  // Une seule lecture à l'ouverture : `load` change à chaque affichage du message.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { step, people = [], patient, records = [], problems, progress, result } = state;
  const pdfs = people.filter(({ pdf }) => pdf);
  const isStructured = people.some(({ pdf }) => !pdf);
  const isScan = !isStructured && pdfs.length > 0 && pdfs.every(({ pdf }) => pdf.emptyPages === pdf.pages);
  const emptyPages = pdfs.reduce((sum, { pdf }) => sum + pdf.emptyPages, 0);
  const summary = useMemo(() => patient && summarize({ ...patient, file: '' }), [patient]);

  /** Une ligne change de rubrique : les fiches sont refaites aussitôt. */
  const changeKind = (id, kind, index) => {
    const next = people.map((person, i) => {
      if (i !== index) return person;
      const found = { ...person.pdf.found, entries: person.pdf.found.entries.map((entry) => (entry.id === id ? { ...entry, kind } : entry)) };
      const pdf = { ...person.pdf, found };
      return { patient: readLines({ ...pdf, found: { ...found, entries: found.entries.filter((entry) => entry.kind !== 'ignorer') } }), pdf };
    });
    set({ people: next, patient: joinPeople(next) });
  };

  const match = choice?.record && patient ? compareIdentity(patient, choice.record) : null;
  const needsLab = patient?.labs.some((lab) => lab.laboratory_name === UNKNOWN_LAB);
  const canSave = Boolean(patient && choice && match !== 'other' && (match !== 'unsure' || isSure));

  const save = async () => {
    set({ step: 'writing', error: '' });
    window.addEventListener('beforeunload', keepOpen);
    try {
      const user = await base44.auth.me();
      const name = labName.trim() || (needsLab && sender) || '';
      const ready = { ...patient, labs: patient.labs.map((lab) => (lab.laboratory_name === UNKNOWN_LAB && name ? { ...lab, laboratory_name: name } : lab)) };
      const matchId = choice.record?.id || started.current;
      const decision = matchId ? { action: 'complete', matchId } : { action: 'create', birthDate: ready.identity.birthDate };
      const outcome = await runImport({
        patients: [ready], origin, plan: new Map([[ready.ref, decision]]), user, sessionId: origin.source_message_id || origin.source,
        api: { entities: base44.entities, upload: uploadPrivateFile, audit: recordAuditBatch },
      });
      const patientId = outcome.started[ready.ref];
      if (choice.isNew) started.current = patientId || null;
      if (!patientId || outcome.failed.some(({ partial }) => !partial)) throw new Error(outcome.failed[0]?.message || outcome.fatal || '');
      queryClient.invalidateQueries();
      set({ step: 'done', result: { ...outcome, patientId } });
      onAdded?.(patientId);
    } catch (error) {
      console.error('Dossier reçu non enregistré :', error?.message);
      set({ step: 'review', error: `L'enregistrement s'est arrêté. Recommencez : ce qui est déjà ajouté ne sera pas doublé. ${plainError(error)}` });
    } finally {
      window.removeEventListener('beforeunload', keepOpen);
    }
  };

  const isBusy = step === 'writing';
  return (
    <Dialog open onOpenChange={(isOpen) => { if (!isOpen && !isBusy) onClose(); }}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{step === 'done' ? 'Ajouté au dossier' : 'Ajouter un dossier reçu'}</DialogTitle>
          <DialogDescription className={step === 'choose' || step === 'review' ? undefined : 'sr-only'}>Le fichier est lu sur cet appareil. Rien n&apos;est enregistré avant votre accord.</DialogDescription>
        </DialogHeader>

        {step === 'choose' && <Choose problems={problems} onFiles={(files) => read(async () => files)} />}

        {step === 'reading' && (
          <div className="space-y-3 py-6" aria-live="polite">
            <p className="font-medium">Lecture du fichier…</p>
            <Progress value={progress * 100} aria-label="Lecture du fichier" />
          </div>
        )}

        {step === 'review' && (
          <div className="space-y-4">
            {state.error && <Notice tone="alert" icon={AlertTriangle}>{state.error}</Notice>}
            {problems.map((problem, i) => <Notice key={i} tone="alert" icon={AlertTriangle}>{problem.file && <strong>{problem.file} : </strong>}{problem.message}</Notice>)}
            <Destination patient={patient} records={records} choice={choice} onChoose={(next) => { setChoice(next); setIsSure(false); }} />
            {match === 'other' && (
              <Notice tone="alert" icon={AlertTriangle}>
                <strong>Ce fichier concerne une autre personne{personText(patient) && ` : ${personText(patient)}`}.</strong> Son numéro national ou sa date de naissance est différent. Rien ne sera ajouté à ce dossier.
              </Notice>
            )}
            {match === 'unsure' && (
              <Label className="flex cursor-pointer items-start gap-3 rounded-3xl bg-blush-soft px-5 py-4 font-normal leading-normal">
                <Checkbox checked={isSure} onCheckedChange={(value) => setIsSure(value === true)} className="mt-0.5" />
                <span><strong>Ce fichier concerne bien {getPatientDisplayName(choice.record)}.</strong> Il ne donne pas assez d&apos;informations pour le vérifier{personText(patient) && ` (il indique : ${personText(patient)})`}.</span>
              </Label>
            )}
            {isScan ? (
              <Notice icon={AlertTriangle}>Ce PDF est une image scannée : son texte ne peut pas être lu. Il sera gardé entier dans les documents du patient.</Notice>
            ) : emptyPages > 0 && <Notice icon={AlertTriangle}>{plural(emptyPages, 'page est une image', 'pages sont des images')} : leur texte n&apos;est pas lu. Le PDF entier est gardé dans les documents.</Notice>}
            {needsLab && (
              <div className="space-y-2">
                <Label htmlFor="labo-recu">De quel laboratoire viennent ces résultats ?</Label>
                <Input id="labo-recu" value={labName} onChange={(event) => setLabName(event.target.value)} placeholder={sender || 'Le fichier ne le dit pas'} />
              </div>
            )}
            {!isStructured && !isScan && (
              <>
                <p className="text-muted-foreground">Relisez chaque ligne : un PDF peut être mal compris. Changez la rubrique si elle est fausse. Le PDF entier est gardé dans les documents.</p>
                {pdfs.map(({ pdf }, i) => <PdfLines key={`${pdf.file.name}-${i}`} entries={pdf.found.entries} today={today()} onChange={(id, kind) => changeKind(id, kind, people.findIndex((person) => person.pdf === pdf))} />)}
              </>
            )}
            {isStructured && (
              <section className="rounded-3xl bg-secondary px-5 py-4">
                <h3 className="mb-1 font-semibold">Dans ce fichier</h3>
                <ul className="grid gap-x-6 sm:grid-cols-2">{CONTENTS.filter(([name]) => summary.counts[name]).map(([name, one, many]) => <li key={name} className="tabular py-0.5">{plural(summary.counts[name], one, many)}</li>)}</ul>
                {patient.labs.length > SHOWN_LABS && <p className="mt-2 break-words text-sm text-muted-foreground">{[...new Set(patient.labs.map((lab) => [lab.laboratory_name, lab.laboratory_code && `INAMI ${lab.laboratory_code}`].filter(Boolean).join(', ')))].join(' ; ')}</p>}
              </section>
            )}
            {isStructured && patient.labs.length <= SHOWN_LABS && patient.labs.map((lab) => (
              <section key={lab.ref} className="rounded-3xl bg-secondary px-5 py-4">
                <h3 className="mb-1 break-words font-semibold"><span translate="no">{lab.laboratory_name}</span>, {frenchDay(lab.sample_date)}</h3>
                <LabReport report={lab} series={[]} />
              </section>
            ))}
            {patient.warnings.length > 0 && (
              <Notice icon={AlertTriangle}><p className="font-medium">À vérifier avec le patient</p><ul className="space-y-1">{patient.warnings.slice(0, 12).map((warning) => <li key={warning}>{warning}</li>)}</ul></Notice>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Annuler</Button>
              <Button size="lg" disabled={!canSave} onClick={save}>{choice?.isNew ? 'Créer le dossier' : 'Ajouter au dossier'}</Button>
            </DialogFooter>
          </div>
        )}

        {step === 'writing' && <p className="flex items-center gap-3 py-8 font-medium" aria-live="polite"><Loader2 className="h-5 w-5 animate-spin" /> Enregistrement… Gardez cette page ouverte.</p>}

        {step === 'done' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-3xl bg-secondary px-5 py-4">
              <CircleCheck className="mt-0.5 h-6 w-6 shrink-0" />
              <ul>
                {CONTENTS.filter(([name]) => result.written[name]).map(([name, one, many]) => <li key={name} className="tabular">{plural(result.written[name], one, many)}</li>)}
                {result.unchanged > 0 && <li className="text-muted-foreground">{plural(result.unchanged, 'élément déjà au dossier', 'éléments déjà au dossier')}</li>}
                {result.differences > 0 && <li className="text-muted-foreground">{plural(result.differences, 'information différente, gardée', 'informations différentes, gardées')} dans les documents</li>}
              </ul>
            </div>
            {result.failed.map((failure) => <Notice key={failure.ref} tone="alert" icon={AlertTriangle}>{failure.message}</Notice>)}
            <DialogFooter><Button size="lg" onClick={onClose}>Terminer</Button></DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const keepOpen = (event) => event.preventDefault();
