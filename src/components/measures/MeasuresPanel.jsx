import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ChevronDown, Ellipsis, FileDown, Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { PERMISSIONS, usePermissions } from '../auth/RBACGuard';
import { shortDate, Sparkline } from '../lab/LabCurve';
import MeasureCurve from './MeasureCurve';
import MeasureReportDialog from './MeasureReportDialog';
import { GoldDialog, KatzDialog } from './ScaleDialogs';
import { showNumber } from './measures';
import { beforeAfter, entriesOf } from './measureSeries';
import NewMeasureDialog from './NewMeasureDialog';
import { usePatientMeasures } from './usePatientMeasures';
import { LoadingRows } from '@/components/Loading';
import EmptyState from '@/components/EmptyState';

const time = (date) => new Date(date).getTime();
export const canDraw = (row) => row.lines.some((line) => line.points.length > 1);

export function BeforeAfter({ row, mark }) {
  return row.lines.map((line) => {
    const { before, after, countBefore, countAfter, change } = beforeAfter(line.points, mark);
    const count = (n) => `${n} mesure${n > 1 ? 's' : ''}`;
    return (
      <p key={line.key} className="tabular text-sm">
        {row.lines.length > 1 && <span className="font-medium">{line.name}. </span>}
        Avant : {before === null ? 'aucune mesure' : <><strong>{showNumber(Number(before.toFixed(1)))} {row.unit}</strong> en moyenne ({count(countBefore)})</>}.
        {' '}Après : {after === null ? 'aucune mesure' : <><strong>{showNumber(Number(after.toFixed(1)))} {row.unit}</strong> en moyenne ({count(countAfter)})</>}.
        {change !== null && <> Différence : <strong>{change > 0 ? '+' : ''}{showNumber(Number(change.toFixed(1)))} {row.unit}</strong>.</>}
      </p>
    );
  });
}

/** Une mesure en grand : sa courbe, à comparer avec une autre ou autour d'un jour, puis toutes ses valeurs. */
export function MeasureDetails({ row, others, mark, onMark }) {
  const [compared, setCompared] = useState('');
  const entries = entriesOf(row);
  const other = others.find((r) => r.key === compared);
  const times = [row, other].filter(Boolean).flatMap((r) => r.lines.flatMap((line) => line.points.map((p) => time(p.date))));
  const period = other && [Math.min(...times), Math.max(...times)];
  const domId = `mesure-${row.key.replace(/[^a-z0-9]/gi, '-')}`;

  return (
    <div className="space-y-4">
      {canDraw(row) ? (
        <>
          <MeasureCurve row={row} period={period} mark={mark} />
          {mark && <BeforeAfter row={row} mark={mark} />}
          {other && (
            <div className="space-y-2 border-t pt-4">
              <h3 className="font-semibold">{other.name}</h3>
              <MeasureCurve row={other} period={period} mark={mark} isShort />
              {mark && <BeforeAfter row={other} mark={mark} />}
            </div>
          )}
          <div className="flex flex-wrap items-end gap-4">
            {others.length > 0 && (
              <div className="w-full sm:w-64">
                <Label htmlFor={`${domId}-autre`}>Voir en même temps</Label>
                <Select value={compared || 'aucune'} onValueChange={(value) => setCompared(value === 'aucune' ? '' : value)}>
                  <SelectTrigger id={`${domId}-autre`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aucune">Aucune autre mesure</SelectItem>
                    {others.map((r) => <SelectItem key={r.key} value={r.key}>{r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label htmlFor={`${domId}-repere`}>Avant et après le</Label>
              <Input id={`${domId}-repere`} type="date" value={mark} onChange={(e) => onMark(e.target.value)} className="w-48" />
            </div>
          </div>
        </>
      ) : <p className="text-sm text-muted-foreground">La courbe apparaît à partir de deux valeurs chiffrées.</p>}
      <table className="tabular w-full max-w-xl text-left text-sm">
        <thead className="text-muted-foreground"><tr><th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Valeur</th></tr></thead>
        <tbody>
          {entries.map((entry, i) => (
            <tr key={entry.id} className="border-t align-top">
              <td className="py-1.5">{shortDate(entry.date)}</td>
              <td className="py-1.5"><span className="font-medium">{entry.text} {row.unit}</span>{entry.formula && entry.formula !== entries[i - 1]?.formula && <span className="block text-muted-foreground">{entry.formula}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Measure({ row, others, isOpen, onToggle, mark, onMark }) {
  const [latest] = entriesOf(row);

  return (
    <li>
      <button
        type="button" aria-expanded={isOpen} onClick={onToggle}
        className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-4 px-5 py-2.5 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_96px_6rem_1.25rem]"
      >
        <span className="min-w-0 break-words font-semibold">{row.name}</span>
        <span className="tabular text-lg font-semibold">{latest.text} <span className="text-sm font-normal">{row.unit}</span></span>
        <span className="hidden sm:block"><Sparkline points={row.lines[0].points} /></span>
        <span className="tabular hidden text-sm text-muted-foreground sm:block">{shortDate(latest.date)}</span>
        <ChevronDown className={cn('h-5 w-5 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')} />
      </button>
      {isOpen && (
        <div className="px-5 pb-5 pt-1 duration-200 animate-in fade-in"><MeasureDetails row={row} others={others} mark={mark} onMark={onMark} /></div>
      )}
    </li>
  );
}

/** Évolution de tout ce qui a été mesuré chez ce patient, en consultation ou à part. */
export default function MeasuresPanel({ patient }) {
  const [openKey, setOpenKey] = useState(null);
  const [mark, setMark] = useState('');
  const [dialog, setDialog] = useState(null);
  const { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.RECORD_MEASURES);
  const { rows, isLoading, isError, refetch } = usePatientMeasures(patient.id);
  const drawable = rows.filter(canDraw);

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Mesures</h2>
        <div className="flex flex-wrap gap-2">
          {rows.length > 0 && <Button variant="outline" onClick={() => setDialog('report')}><FileDown /> Bilan en PDF</Button>}
          {canEdit && <Button onClick={() => setDialog('new')}><Plus /> Nouvelle mesure</Button>}
          {canEdit && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Échelles"><Ellipsis /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setDialog('katz')}>Katz : forfait INAMI</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog('gold')}>BPCO (GOLD)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      {isLoading ? <LoadingRows label="Chargement des mesures" className="rounded-3xl border p-3" />
        : isError ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
            <p>Les mesures n&apos;ont pas pu être chargées.</p>
            <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={Activity} tone="aqua" title="Aucune mesure pour ce patient" text="La tension, le poids et vos propres mesures s'encodent dans la consultation, ou ici." className="rounded-3xl bg-secondary/60" />
        ) : (
          <ul className="divide-y overflow-hidden rounded-3xl border bg-card">
            {rows.map((row) => (
              <Measure
                key={row.key} row={row} others={drawable.filter((r) => r.key !== row.key)} mark={mark} onMark={setMark}
                isOpen={openKey === row.key} onToggle={() => setOpenKey(openKey === row.key ? null : row.key)}
              />
            ))}
          </ul>
        )}
      {dialog === 'new' && <NewMeasureDialog patient={patient} onClose={() => setDialog(null)} />}
      {dialog === 'katz' && <KatzDialog patient={patient} onClose={() => setDialog(null)} />}
      {dialog === 'gold' && <GoldDialog patient={patient} onClose={() => setDialog(null)} />}
      {dialog === 'report' && <MeasureReportDialog patient={patient} rows={rows} mark={mark} doctor={currentUser} onClose={() => setDialog(null)} />}
    </section>
  );
}
