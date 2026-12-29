import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Ellipsis, Loader2, Plus, X } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { recordAudit, recordPatientsExport } from '@/lib/auditLog';
import { paperName } from '@/lib/names';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { getPatientFullName } from '../prescriptions/prescriptionService';
import { keepRecipients, writable } from '../letters/recipients';
import { downloadCsv } from '../utils/csv';
import { PERMISSIONS, usePermissions } from '../auth/RBACGuard';
import AnalysisResult from './AnalysisResult';
import { analysisPdf } from './analysisPdf';
import CriterionDialog from './CriterionDialog';
import { describe, describeLines, entitiesFor, isValidCriterion, runAnalysis, sentence, showPercent, split, SPLITS } from './criteria';
import { MODELS } from './models';
import RecallListDialog from './RecallListDialog';
import { useAnalysisData, useMyAnalyses } from './useAnalysisData';

const today = () => format(new Date(), 'yyyy-MM-dd');
const BLANK = { name: '', population: [], indicator: [] };
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
/** Seul dans son cabinet, un médecin n'a pas à choisir : il étudie tous ses dossiers. */
const withScope = (analysis, hasColleagues) => ({ ...analysis, scope: hasColleagues ? analysis.scope || 'mine' : 'practice' });
/** Une analyse enregistrée par une version plus récente peut contenir un critère inconnu ici. */
const isReadable = (a) => [...(a.population || []), ...(a.indicator || [])].flat().every(isValidCriterion);
const sameQuestion = (a, b) => ['name', 'scope', 'population', 'indicator'].every((key) => JSON.stringify(a?.[key]) === JSON.stringify(b?.[key]));

export function Failure({ onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-3xl border bg-card px-5 py-12 text-center">
      <p>Les dossiers n&apos;ont pas pu être lus en entier. Sans cela, le compte serait faux.</p>
      <Button variant="outline" onClick={onRetry}>Réessayer</Button>
    </div>
  );
}

/** Les critères d'une moitié de l'analyse : lignes reliées par « et », choix d'une ligne reliés par « ou ». */
function Lines({ title, empty, lines, onChange, onEdit, addLabel }) {
  const remove = (i, j) => onChange(lines.map((line, k) => (k === i ? line.filter((_, m) => m !== j) : line)).filter((line) => line.length));
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
        {lines.length === 0 && empty && <span className="text-muted-foreground">{empty}</span>}
        {lines.map((line, i) => (
          <React.Fragment key={JSON.stringify([i, line])}>
            {i > 0 && <span className="text-sm text-muted-foreground">et</span>}
            <span className={cn('flex max-w-full flex-wrap items-center gap-x-2 gap-y-2', line.length > 1 && 'rounded-3xl bg-secondary p-1')}>
              {line.map((criterion, j) => (
                <React.Fragment key={JSON.stringify([j, criterion])}>
                  {j > 0 && <span className="text-sm text-muted-foreground">ou</span>}
                  <span className="flex max-w-full items-center rounded-3xl bg-blush text-sm font-medium">
                    <button type="button" onClick={() => onEdit({ line: i, position: j, criterion })} className={cn('min-h-10 min-w-0 break-words rounded-3xl py-2 pl-4 pr-1 text-left hover:underline', FOCUS)}>{sentence(describe(criterion))}</button>
                    <button type="button" aria-label={`Retirer : ${describe(criterion)}`} onClick={() => remove(i, j)} className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-black/5', FOCUS)}><X className="h-4 w-4" /></button>
                  </span>
                </React.Fragment>
              ))}
              <button type="button" aria-label={`Ajouter un « ou » à : ${line.map((c) => describe(c)).join(' ou ')}`} onClick={() => onEdit({ line: i, position: line.length })} className={cn('min-h-10 rounded-full px-3 text-sm text-muted-foreground hover:bg-accent', FOCUS)}>ou…</button>
            </span>
          </React.Fragment>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => onEdit({ line: lines.length, position: 0 })}><Plus /> {addLabel}</Button>
      </div>
    </section>
  );
}

function NameDialog({ name, isPending, onSave, onClose }) {
  const [text, setText] = useState(name);
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isPending) onClose(); }}>
      <DialogContent className="max-w-md">
        <form className="contents" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSave(text.trim()); }}>
          <DialogHeader>
            <DialogTitle>Enregistrer l&apos;analyse</DialogTitle>
            <DialogDescription>Seuls les critères sont gardés. Le résultat se recalcule à chaque ouverture. N&apos;écrivez pas de nom de patient.</DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="analyse-nom">Nom</Label>
            <Input id="analyse-nom" value={text} onChange={(e) => setText(e.target.value)} maxLength={80} autoComplete="off" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>Annuler</Button>
            <Button type="submit" disabled={!text.trim() || isPending}>{isPending ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Une analyse ouverte : ses critères en haut, sa réponse en dessous, recalculée à chaque changement. */
export function Workbench({ initial, onBack, backLabel = 'Toutes les analyses' }) {
  const { user, analyses, hasColleagues, doctors, save } = useMyAnalyses();
  const canExport = usePermissions(user).hasPermission(PERMISSIONS.EXPORT_DATA);
  const [analysis, setAnalysis] = useState(initial);
  const [dialog, setDialog] = useState(null); // { half, line, position, criterion? }, 'name' ou { recall }
  const navigate = useNavigate();
  const writeTo = (list) => {
    const { patients, left } = writable(list.map(({ patient }) => patient), user);
    if (left.length) toast.info(`Pas repris : ${left.join(', ')}.`);
    if (!patients.length) return;
    keepRecipients('new', patients.map((p) => p.id));
    navigate(createPageUrl('Lettres'));
  };
  const [at] = useState(today);
  const { data, isError, isRefreshing, refetch } = useAnalysisData(entitiesFor(analysis));
  const scope = withScope(analysis, hasColleagues).scope;
  const result = useMemo(() => (data && user ? runAnalysis({ ...analysis, scope }, data.patients, data.index, { user, doctors, at }) : null), [analysis, scope, data, user, doctors, at]);
  const stored = analyses.find((a) => a.id === analysis.id);
  const isChanged = !stored || !sameQuestion(stored, analysis);
  const isEmpty = !analysis.population.length && !analysis.indicator.length;
  const change = (next) => setAnalysis((a) => ({ ...a, ...next }));
  const scopeText = !hasColleagues ? 'Patients du médecin' : scope === 'practice' ? 'Patients de tout le cabinet' : 'Patients du médecin, sans ceux de ses collègues';
  const question = [analysis.population.length ? describeLines(analysis.population, at) : 'tous les patients', analysis.indicator.length && `parmi eux ${describeLines(analysis.indicator, at)}`].filter(Boolean).join(' ; ');

  const setCriterion = ({ half, line, position }, criterion) => {
    const lines = analysis[half].map((l) => [...l]);
    if (!lines[line]) lines[line] = [];
    if (criterion) lines[line][position] = criterion;
    else lines[line].splice(position, 1);
    change({ [half]: lines.filter((l) => l.length) });
    setDialog(null);
  };
  const store = (name) => {
    const record = { id: analysis.id || crypto.randomUUID(), name, scope: analysis.scope, population: analysis.population, indicator: analysis.indicator };
    save.mutate((known) => (known.some((a) => a.id === record.id) ? known.map((a) => (a.id === record.id ? record : a)) : [...known, record]), {
      onSuccess: () => { setAnalysis(record); setDialog(null); toast.success('Analyse enregistrée'); },
    });
  };
  const remove = async () => {
    if (!await ask({ title: `Supprimer « ${stored.name} » ?`, text: 'Les dossiers des patients ne changent pas.', confirm: 'Supprimer', danger: true })) return;
    save.mutate((known) => known.filter((a) => a.id !== stored.id), { onSuccess: () => { toast.success('Analyse supprimée'); onBack(); } });
  };
  /** Compter les patients des collègues laisse une trace, que l'analyse soit nouvelle ou enregistrée. */
  const showsPractice = hasColleagues && scope === 'practice';
  useEffect(() => {
    if (showsPractice) recordAudit({ action: 'ANALYSIS_PRACTICE_VIEW', target_entity: 'Cabinet', target_id: user.cabinet_id, details: `Analyse sur tout le cabinet : ${question}`.slice(0, 500) });
  }, [showsPractice]);
  const exportPdf = async () => {
    try {
      const splits = Object.entries(SPLITS).filter(([key]) => key !== 'city').map(([key, { label }]) => ({ label, groups: split(result, key, at) }));
      (await analysisPdf({ analysis, result, splits, author: paperName(user) || 'FluxMed', scopeText, at })).save('analyse-patients.pdf');
      recordAudit({ action: 'ANALYSIS_EXPORT_PDF', target_entity: 'Patient', details: `Résumé sans nom : ${question}`.slice(0, 500) });
    } catch (error) {
      toast.error("Le PDF n'a pas pu être créé", { description: plainError(error) });
    }
  };
  const exportCsv = async () => {
    const rows = result.hasIndicator ? [...result.yes.map((x) => ({ ...x, answer: 'Oui' })), ...result.no.map((x) => ({ ...x, answer: 'Non' }))] : result.population.map((x) => ({ ...x, answer: '' }));
    if (!await ask({ title: `Télécharger la liste de ${rows.length} ${rows.length > 1 ? 'patients' : 'patient'} ?`, text: 'Le fichier contient leurs noms et des données de santé. Il quitte FluxMed : gardez-le en lieu sûr et effacez-le après usage.', confirm: 'Télécharger' })) return;
    // La trace d'abord : une liste de noms ne sort pas sans que chaque dossier le dise.
    const waiting = toast.loading('Préparation de la liste…');
    const isLogged = await recordPatientsExport(rows.map(({ patient }) => patient.id), { action: 'ANALYSIS_EXPORT_CSV', details: `${rows.length} patients : ${question}`.slice(0, 500) });
    toast.dismiss(waiting);
    if (!isLogged) {
      toast.error("La liste n'a pas été téléchargée", { description: "La trace de l'export n'a pas pu être notée. Vérifiez la connexion, puis réessayez." });
      return;
    }
    downloadCsv('analyse-patients.csv', [['Nom', 'Date de naissance', ...(result.hasIndicator ? ['Réponse'] : []), 'Dans le dossier'], ...rows.map(({ patient, why, answer }) => [getPatientFullName(patient), patient.birthDate || '', ...(result.hasIndicator ? [answer] : []), why.join('. ')])]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" aria-label={backLabel} onClick={onBack} className="-ml-2 shrink-0"><ArrowLeft /></Button>
          <h2 className="min-w-0 break-words text-xl font-bold leading-tight">{analysis.name || 'Nouvelle analyse'}</h2>
        </div>
        <div className="flex items-center gap-2">
          {!isEmpty && isChanged && <Button onClick={() => (stored ? store(stored.name) : setDialog('name'))} disabled={save.isPending}>Enregistrer</Button>}
          {(result || stored) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Autres actions"><Ellipsis /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!result?.population.length} onSelect={exportPdf}>Résumé en PDF, sans noms</DropdownMenuItem>
                {canExport && <DropdownMenuItem disabled={!result?.population.length} onSelect={exportCsv}>Liste pour Excel, avec les noms</DropdownMenuItem>}
                {stored && <DropdownMenuItem onSelect={() => setDialog('name')}>Renommer</DropdownMenuItem>}
                {stored && <DropdownMenuItem onSelect={remove}>Supprimer</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <div className="space-y-5 rounded-3xl bg-sidebar p-5 sm:p-6">
        {hasColleagues && (
          <div role="group" aria-label="Dossiers étudiés" className="flex w-fit max-w-full gap-1 rounded-full bg-card p-1">
            {[['mine', 'Mes patients'], ['practice', 'Tout le cabinet']].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={scope === key} onClick={() => change({ scope: key })} className={cn('min-h-10 rounded-full px-4 text-sm', FOCUS, scope === key && 'bg-primary font-medium text-primary-foreground')}>{label}</button>
            ))}
          </div>
        )}
        <Lines title="Patients étudiés" empty="Tous les patients actifs" addLabel="Critère" lines={analysis.population} onChange={(population) => change({ population })} onEdit={(where) => setDialog({ half: 'population', ...where })} />
        <Lines title="Parmi eux, je cherche" addLabel={analysis.indicator.length ? 'Critère' : 'Ce que je cherche'} lines={analysis.indicator} onChange={(indicator) => change({ indicator })} onEdit={(where) => setDialog({ half: 'indicator', ...where })} />
      </div>

      {isError ? <Failure onRetry={refetch} />
        : !result ? <p className="flex items-center justify-center gap-3 py-16 text-muted-foreground" role="status"><Loader2 className="h-5 w-5 animate-spin" /> Lecture des dossiers…</p>
          : (
            <AnalysisResult
              analysis={analysis} result={result} index={data.index} at={at} isRefreshing={isRefreshing}
              onShow={() => recordAudit({ action: 'ANALYSIS_PATIENTS_VIEW', target_entity: 'Patient', details: `${result.population.length} patients : ${question}`.slice(0, 500) })}
              onRecall={(list) => setDialog({ recall: list })}
              onWrite={writeTo}
            />
          )}

      {dialog?.half && (
        <CriterionDialog
          title={dialog.criterion ? 'Changer le critère' : dialog.position ? 'Ou bien…' : 'Ajouter un critère'}
          criterion={dialog.criterion} records={data?.records || {}} onClose={() => setDialog(null)}
          onSave={(criterion) => setCriterion(dialog, criterion)} onRemove={dialog.criterion && (() => setCriterion(dialog, null))}
        />
      )}
      {dialog === 'name' && <NameDialog name={analysis.name} isPending={save.isPending} onSave={store} onClose={() => setDialog(null)} />}
      {dialog?.recall && <RecallListDialog list={dialog.recall} suggestion={analysis.name || sentence(question)} onClose={() => setDialog(null)} />}
    </div>
  );
}

/** Mes analyses : leur réponse du jour se lit sans les ouvrir. */
function SavedAnalyses({ analyses, user, hasColleagues, onOpen }) {
  const readable = analyses.filter(isReadable);
  const { data, isError } = useAnalysisData(readable.flatMap(entitiesFor));
  const at = today();
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Mes analyses</h2>
      <ul className="divide-y overflow-hidden rounded-3xl border bg-card">
        {analyses.map((analysis) => {
          const isKnown = readable.includes(analysis);
          const result = isKnown && data ? runAnalysis(withScope(analysis, hasColleagues), data.patients, data.index, { user, at }) : null;
          return (
            <li key={analysis.id}>
              <button type="button" disabled={!isKnown} onClick={() => onOpen(analysis)} className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors enabled:hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
                <span className="min-w-0 break-words font-medium">{analysis.name}{!isKnown && <span className="block text-sm font-normal text-muted-foreground">Rechargez la page pour ouvrir cette analyse.</span>}</span>
                {result && (
                  <span className="tabular shrink-0 text-right">
                    <strong className="text-lg">{result.hasIndicator ? showPercent(result.yes.length, result.population.length) : result.population.length}</strong>
                    <span className="block text-sm text-muted-foreground">{result.hasIndicator ? `${result.yes.length} sur ${result.population.length}` : 'patients'}</span>
                  </span>
                )}
                {isKnown && !data && !isError && <Loader2 className="h-5 w-5 shrink-0 animate-spin text-muted-foreground" aria-label="Calcul en cours" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Compter et retrouver ses patients : ses analyses, des modèles, ou une question à soi. */
export default function PatientAnalysis() {
  const { user, analyses, hasColleagues } = useMyAnalyses();
  const [opened, setOpened] = useState(null);
  if (!user) return null;
  if (opened) return <Workbench key={opened.id || opened.name} initial={opened} onBack={() => setOpened(null)} />;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-blush px-5 py-5 sm:px-6">
        <p className="max-w-[60ch] min-w-0 flex-1 basis-72">Choisissez qui vous étudiez et ce que vous cherchez : vaccin, âge, maladie, médicament, labo, mesure. Le nombre s&apos;affiche, puis la liste si vous la demandez.</p>
        <Button onClick={() => setOpened(BLANK)}><Plus /> Nouvelle analyse</Button>
      </div>
      {analyses.length > 0 && <SavedAnalyses analyses={analyses} user={user} hasColleagues={hasColleagues} onOpen={setOpened} />}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Modèles</h2>
        <div className="grid items-start gap-x-6 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
          {MODELS.map(({ group, list }) => (
            <div key={group}>
              <h3 className="mb-2 text-sm font-medium text-muted-foreground">{group}</h3>
              <ul className="divide-y overflow-hidden rounded-3xl border bg-card">
                {list.map((model) => (
                  <li key={model.name}><button type="button" onClick={() => setOpened(model)} className="flex min-h-12 w-full items-center px-5 py-2.5 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">{model.name}</button></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
