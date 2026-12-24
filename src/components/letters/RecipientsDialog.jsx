import React, { useMemo, useState } from 'react';
import { ChevronDown, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { usageRefusal } from '@/lib/patientChoices';
import { entitiesFor, runAnalysis } from '../analysis/criteria';
import { MODELS } from '../analysis/models';
import { useAnalysisData, useMyAnalyses } from '../analysis/useAnalysisData';
import { matchesPatient } from '../patients/patientMatch';
import { byName, patientFullName, valueOf } from './macros';
import { GROUPS, groupOf, writable } from './recipients';
import { LOCALE } from '@/i18n/language';

const RESULTS = 6;
const ROWS = 100;
const birth = (patient) => patient.birthDate?.split('-').reverse().join('/') || '';
const count = (n) => `${n.toLocaleString(LOCALE)} ${n > 1 ? 'patients' : 'patient'}`;
const VACCINES = MODELS.find(({ group }) => group === 'Vaccins')?.list || [];

/** Patients d'une analyse. Quand elle a deux réponses, on choisit à qui écrire. */
function AnalysisGroup({ analysis, user, doctors, onAdd, onCancel }) {
  const { data, isError, refetch } = useAnalysisData(entitiesFor(analysis));
  const result = useMemo(() => data && runAnalysis(analysis, data.patients, data.index, { user, doctors }), [data, analysis, user, doctors]);
  const sides = result && (result.hasIndicator ? [['Oui', result.yes], ['Non', result.no]] : [['Ajouter', result.population]])
    .map(([label, list]) => ({ label, ...writable(list.map(({ patient }) => patient), user) }));
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-secondary p-3">
      <p className="min-w-0 flex-1 basis-48 font-medium [overflow-wrap:anywhere]">{analysis.name}</p>
      {isError ? <><p role="alert" className="text-sm text-destructive">Lecture impossible.</p><Button type="button" size="sm" variant="outline" onClick={refetch}>Réessayer</Button></>
        : !sides ? <Loader2 aria-label="Calcul en cours" className="h-5 w-5 animate-spin" />
          : sides.map(({ label, patients, left }) => (
            <Button key={label} type="button" size="sm" variant="outline" disabled={!patients.length} onClick={() => onAdd(patients, left)}>{label} : {count(patients.length)}</Button>
          ))}
      <Button type="button" variant="ghost" size="icon" aria-label="Fermer ce groupe" onClick={onCancel}><X /></Button>
    </div>
  );
}

/**
 * À qui la lettre est destinée. On ajoute un patient par son nom, ou tout un groupe.
 *
 * @param {Array} everyone  patients que la personne peut lire
 * @param {string[]} chosen
 */
export default function RecipientsDialog({ everyone, isLoading, isError, onRetry, chosen, onChange, canAnalyse, user, onClose }) {
  const { analyses, doctors, hasColleagues } = useMyAnalyses();
  const [text, setText] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [note, setNote] = useState('');
  const byId = useMemo(() => new Map(everyone.map((p) => [p.id, p])), [everyone]);
  const selected = useMemo(() => chosen.map((id) => byId.get(id)).filter(Boolean).sort(byName), [chosen, byId]);
  const term = text.trim();
  const found = term.length < 2 ? [] : everyone.filter((p) => p.statut !== 'Décédé' && matchesPatient(p, term)).slice(0, RESULTS);

  const add = (patients, left = []) => {
    const next = [...new Set([...chosen, ...patients.map((p) => p.id)])];
    onChange(next);
    setAnalysis(null);
    const added = next.length - chosen.length;
    setNote([`${count(added)} ${added > 1 ? 'ajoutés' : 'ajouté'}.`, left.length && `Pas repris : ${left.join(', ')}.`].filter(Boolean).join(' '));
  };
  const addOne = (patient) => {
    onChange([...new Set([...chosen, patient.id])]);
    setText('');
    setNote(usageRefusal(patient, 'rappels') ? `${patientFullName(patient)} : ${usageRefusal(patient, 'rappels')} Une lettre utile à ses soins reste possible.` : '');
  };
  const remove = (id) => { onChange(chosen.filter((other) => other !== id)); setNote(''); };
  const choose = (model) => { setNote(''); setAnalysis({ population: [], indicator: [], ...model, scope: model.scope || (hasColleagues ? 'mine' : 'practice') }); };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>Destinataires</DialogTitle>
          <DialogDescription>Chacun reçoit sa propre lettre, avec son nom et ses données.</DialogDescription>
        </DialogHeader>
        {isError ? <p role="alert" className="flex flex-wrap items-center gap-3">La liste des patients n&apos;a pas pu être lue. <Button type="button" size="sm" variant="outline" onClick={onRetry}>Réessayer</Button></p> : (
          <>
            <div className="flex flex-wrap gap-2">
              <Input
                aria-label="Ajouter un patient" placeholder="Ajouter un patient par son nom" autoComplete="off" value={text} className="min-w-0 flex-1 basis-56"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); const first = found.find((p) => !chosen.includes(p.id)); if (first) addOne(first); } }}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button type="button" variant="outline" disabled={isLoading}>Ajouter un groupe <ChevronDown /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto">
                  {GROUPS.map(({ key, label }) => <DropdownMenuItem key={key} onSelect={() => { const { patients, left } = groupOf(key, everyone, user); add(patients, left); }}>{label}</DropdownMenuItem>)}
                  {canAnalyse && analyses.length > 0 && <><DropdownMenuSeparator /><DropdownMenuLabel>Mes analyses</DropdownMenuLabel></>}
                  {canAnalyse && analyses.map((one) => <DropdownMenuItem key={one.id} onSelect={() => choose(one)}>{one.name}</DropdownMenuItem>)}
                  {canAnalyse && <><DropdownMenuSeparator /><DropdownMenuLabel>Vaccins</DropdownMenuLabel></>}
                  {canAnalyse && VACCINES.map((one) => <DropdownMenuItem key={one.name} onSelect={() => choose(one)}>{one.name}</DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {term.length >= 2 && (
              <ul aria-label="Patients trouvés" className="overflow-hidden rounded-2xl border">
                {found.map((patient) => (
                  <li key={patient.id}>
                    <button type="button" disabled={chosen.includes(patient.id)} onClick={() => addOne(patient)} className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:opacity-50">
                      <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{patientFullName(patient)}</span>
                      <span className="tabular shrink-0 text-sm text-muted-foreground">{chosen.includes(patient.id) ? 'déjà choisi' : birth(patient)}</span>
                    </button>
                  </li>
                ))}
                {!found.length && <li className="px-4 py-2.5 text-sm text-muted-foreground">{isLoading ? 'Recherche…' : 'Aucun patient de ce nom.'}</li>}
              </ul>
            )}
            {analysis && <AnalysisGroup key={JSON.stringify(analysis)} analysis={analysis} user={user} doctors={doctors} onAdd={add} onCancel={() => setAnalysis(null)} />}
            <p role="status" className={note ? 'text-pretty text-sm text-muted-foreground' : 'sr-only'}>{note}</p>
            {selected.length > 0 && (
              <div className="flex min-h-0 flex-1 flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-semibold">{selected.length === 1 ? '1 destinataire' : `${selected.length} destinataires`}</h3>
                  <Button type="button" variant="ghost" size="sm" onClick={() => { onChange([]); setNote(''); }}>Tout retirer</Button>
                </div>
                <ul aria-label="Destinataires choisis" className="min-h-24 flex-1 divide-y overflow-y-auto rounded-2xl border">
                  {selected.slice(0, ROWS).map((patient) => (
                    <li key={patient.id} className="flex min-h-11 items-center gap-3 py-1 pl-4 pr-1">
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{patientFullName(patient)}</span>
                      {!valueOf('patient.adresse', { patient, today: new Date() }) && <span className="shrink-0 text-sm text-amber-800">sans adresse</span>}
                      <Button type="button" variant="ghost" size="icon" aria-label={`Retirer ${patientFullName(patient)}`} onClick={() => remove(patient.id)}><X /></Button>
                    </li>
                  ))}
                  {selected.length > ROWS && <li className="px-4 py-2.5 text-sm text-muted-foreground">Et {count(selected.length - ROWS)} de plus.</li>}
                </ul>
              </div>
            )}
          </>
        )}
        <DialogFooter><Button type="button" onClick={onClose}>Terminer</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
