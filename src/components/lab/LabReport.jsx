import React, { useState } from 'react';
import { ChevronDown, CircleCheck, Ellipsis, FileText, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { fileOf, openPatientFile } from '../documents/fileAddress';
import LabCurve, { shortDate, Sparkline } from './LabCurve';
import { describeRange, flagLabel, isAbnormal, readNumber, seriesKey, shownValue } from './labData';
import { useLabActions } from './useLabActions';

const openReport = (report) => openPatientFile(fileOf(report.pdf_url), {
  patientId: report.patient_id, resourceType: 'LabResult', resourceId: report.id,
});

const RECEIVED = { ehealthbox: 'reçu par eHealthBox', fichier: "ajouté d'un fichier", hub: 'reçu par un hub' };
/** D'où vient un rapport : le numéro du laboratoire, celui de la demande, et par quel chemin il est arrivé. */
const originOf = (report) => [
  report.laboratory_code && `INAMI ${report.laboratory_code}`, report.order_number && `demande ${report.order_number}`, RECEIVED[report.source],
].filter(Boolean).join(', ');

/** Valeur de la même analyse dans le bilan précédent. */
const previousOf = (serie, report) => {
  const at = serie?.values.findIndex((value) => value.reportId === report.id) ?? -1;
  return at > 0 ? serie.values[at - 1] : null;
};

/** Le résultat face aux limites imprimées par le laboratoire. Sans limite chiffrée, aucun dessin. */
function Position({ result, className = 'mt-1.5 w-28 bg-secondary' }) {
  const { reference_low: low, reference_high: high } = result;
  const value = result.numeric_value ?? readNumber(result.value);
  if (value == null) return null;
  // La zone normale, en pour cent du trait, et la place du résultat. Une valeur très loin reste au bord.
  const [start, end, place] = low != null && high > low ? [25, 75, 25 + ((value - low) / (high - low)) * 50]
    : low == null && high > 0 ? [0, 66, (value / high) * 66] : high == null && low > 0 ? [33, 100, (value / low) * 33] : [];
  if (place === undefined) return null;
  return (
    <span aria-hidden="true" className={cn('relative block h-2 rounded-full', className)}>
      <span className="absolute inset-y-0 rounded-full bg-green-200" style={{ left: `${start}%`, width: `${end - start}%` }} />
      <span className={cn('absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card', isAbnormal(result) ? 'bg-red-600' : 'bg-green-700')} style={{ left: `${Math.min(96, Math.max(4, place))}%` }} />
    </span>
  );
}

/** Le rapport en une phrase. Une valeur que le laboratoire n'a pas située n'est jamais dite normale. */
function Summary({ results }) {
  const abnormal = results.filter(isAbnormal).length;
  const unknown = results.filter((result) => !result.flag).length;
  const Icon = abnormal > 0 ? TriangleAlert : CircleCheck;
  const isQuiet = abnormal === 0 && unknown > 0;
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-md', abnormal > 0 ? 'bg-red-100 text-red-700' : isQuiet ? 'bg-secondary text-muted-foreground' : 'bg-green-100 text-green-700')}><Icon className="h-5 w-5" /></span>
      <p className="tabular min-w-0">
        <span className="block text-base font-semibold leading-snug">{abnormal > 0 ? `${abnormal} hors normes sur ${results.length}` : isQuiet ? 'Aucune valeur signalée hors normes' : 'Tout est dans les normes du laboratoire'}</span>
        {unknown > 0 && <span className="block text-sm text-muted-foreground">{unknown === 1 ? '1 résultat sans norme : à lire vous-même' : `${unknown} résultats sans norme : à lire vous-même`}</span>}
      </p>
    </div>
  );
}

/** Un résultat hors normes, en grand : c'est lui qu'on cherche en ouvrant le rapport. */
function Alert({ result, serie, before, isOpen, onToggle }) {
  const range = describeRange(result);
  const Tag = onToggle ? 'button' : 'div';
  return (
    <Tag
      {...(onToggle && { type: 'button', 'aria-expanded': isOpen, onClick: onToggle })}
      className={cn('flex w-full flex-col rounded-xl bg-red-50 p-3.5 text-left', onToggle && 'h-full transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isOpen && 'ring-1 ring-inset ring-red-300')}
    >
      <span className="flex items-start gap-2">
        <span translate="no" className="min-w-0 flex-1 break-words font-semibold leading-snug">{result.name}</span>
        <span className="shrink-0 rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-medium text-red-800">{flagLabel(result.flag)}</span>
      </span>
      <span className="mt-1 flex items-end justify-between gap-3">
        <span className="tabular min-w-0 break-words text-2xl font-semibold leading-tight text-red-700"><span translate="no" className="whitespace-pre-wrap">{shownValue(result)}</span> <span translate="no" className="text-sm font-normal">{result.unit}</span></span>
        {onToggle && <Sparkline points={serie.points} />}
      </span>
      <Position result={result} className="mt-2.5 w-full bg-card" />
      <span className="tabular mt-2 flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
        {range && <span>Norme : {range}</span>}
        {before && <span><span>Avant</span> <span translate="no" className="font-medium text-foreground">{shownValue(before)}</span>, {shortDate(before.date)}</span>}
      </span>
      {result.comment && <span translate="no" className="mt-1 whitespace-pre-wrap break-words text-sm">{result.comment}</span>}
    </Tag>
  );
}

/**
 * Un rapport de laboratoire : chaque analyse avec sa norme et la valeur d'avant, celles hors normes en grand. Toucher une analyse montre sa courbe.
 *
 * @param {object[]} series  évolution de chaque analyse (useLabResults)
 * @param {() => void} [onEdit]  corriger un rapport encodé à la main
 */
export default function LabReport({ report, series, currentUser, canEdit, onEdit }) {
  const [openKey, setOpenKey] = useState(null);
  const actions = useLabActions(report.patient_id);
  const results = report.results || [];
  // L'ordre du laboratoire est gardé dans chaque groupe.
  const rows = results.map((result, index) => {
    const key = seriesKey(result);
    const serie = series.find((s) => s.key === key);
    const canDraw = serie?.points.length > 1;
    const id = `${key}-${index}`;
    return { id, result, serie, canDraw, before: previousOf(serie, report), isOpen: canDraw && openKey === id, toggle: () => setOpenKey(openKey === id ? null : id) };
  });
  const alerts = rows.filter(({ result }) => isAbnormal(result));
  const others = rows.filter(({ result }) => !isAbnormal(result));
  const origin = originOf(report);
  const isText = results.length === 0 && Boolean(report.notes);
  const canCorrect = onEdit && report.source === 'manual';

  return (
    <div className="space-y-4">
      {report.status === 'partial' && <p className="rounded-xl bg-yellow-100 px-4 py-2.5 text-sm text-yellow-900">Rapport partiel : le laboratoire doit encore envoyer la suite.</p>}
      {isText ? <p className="text-sm text-muted-foreground">Ce laboratoire a envoyé un texte. Lisez-le en entier : FluxMed n&apos;y repère pas les valeurs hors normes et n&apos;en fait pas de courbe.</p> : results.length === 0 ? <p className="text-muted-foreground">Ce rapport ne contient pas de valeurs encodées.</p> : <Summary results={results} />}
      {alerts.length > 0 && (
        <ul className="grid grid-flow-row-dense grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-2.5">
          {alerts.map(({ id, result, serie, canDraw, before, isOpen, toggle }) => (
            <React.Fragment key={id}>
              <li><Alert result={result} serie={serie} before={before} isOpen={isOpen} onToggle={canDraw ? toggle : undefined} /></li>
              {isOpen && <li className="col-span-full rounded-xl border p-3 duration-200 animate-in fade-in"><LabCurve series={serie} /></li>}
            </React.Fragment>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <table className="tabular w-full text-left">
          <thead className="text-sm text-muted-foreground">
            <tr className="[&>th]:pb-1.5 [&>th]:pr-3 [&>th]:font-medium"><th>Analyse</th><th>Résultat</th><th className="max-sm:hidden">Norme</th><th>Avant</th></tr>
          </thead>
          {others.map(({ id, result, serie, canDraw, before, isOpen, toggle }) => {
            const range = describeRange(result);
            return (
              <tbody key={id} className="border-t">
                <tr className="[&>td]:py-2 [&>td]:pr-3 [&>td]:align-top [&>th]:py-2 [&>th]:pr-3 [&>th]:align-top">
                  <th scope="row" className="font-semibold">
                    {canDraw ? (
                      <button type="button" aria-expanded={isOpen} onClick={toggle} className="-my-2 flex min-h-10 items-center gap-1 rounded-lg text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <span translate="no" className="break-words">{result.name}</span>
                        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')} />
                      </button>
                    ) : <span translate="no" className="break-words">{result.name}</span>}
                    {range && <span className="block text-sm font-normal text-muted-foreground sm:hidden">{range}</span>}
                  </th>
                  <td>
                    <span className="font-semibold"><span translate="no" className="whitespace-pre-wrap break-words">{shownValue(result)}</span> <span translate="no" className="text-sm font-normal">{result.unit}</span></span>
                    {result.comment && <span translate="no" className="block whitespace-pre-wrap break-words text-sm text-muted-foreground">{result.comment}</span>}
                  </td>
                  <td className="text-muted-foreground max-sm:hidden">{range || 'Non indiquée'}<Position result={result} /></td>
                  <td className="text-muted-foreground">{before && <><span translate="no">{shownValue(before)}</span><span className="block text-sm">{shortDate(before.date)}</span></>}</td>
                </tr>
                {isOpen && <tr><td colSpan={4} className="pb-4 pt-1"><LabCurve series={serie} /></td></tr>}
              </tbody>
            );
          })}
        </table>
      )}
      {report.notes && <div>{!isText && <h3 className="text-sm font-semibold text-muted-foreground">Remarque</h3>}<p translate="no" className={cn('whitespace-pre-wrap break-words', report.raw_message && 'font-mono text-sm')}>{report.notes}</p></div>}
      {report.raw_message && !isText && (
        <details className="text-sm">
          <summary className="cursor-pointer py-1.5 text-muted-foreground hover:text-foreground">Message d&apos;origine du laboratoire</summary>
          <pre translate="no" className="mt-1 max-h-80 overflow-auto rounded-2xl bg-secondary p-4 font-mono">{report.raw_message}</pre>
        </details>
      )}
      {origin && <p className="tabular break-words text-sm text-muted-foreground">{origin}</p>}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {canEdit && !report.read_at && <Button size="sm" disabled={actions.isPending} onClick={() => actions.markRead(report, currentUser)}>Marquer comme lu</Button>}
        {report.pdf_url && <Button size="sm" variant="outline" onClick={() => openReport(report)}><FileText /> Rapport</Button>}
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="ml-auto" aria-label={`Autres actions, rapport du ${shortDate(report.sample_date)}`}><Ellipsis /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canCorrect && <DropdownMenuItem onSelect={onEdit}>Corriger</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => actions.remove(report)}>Retirer du dossier</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
