import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Ellipsis, FileText, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ask } from '@/components/ask';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { PERMISSIONS, usePermissions } from '../auth/RBACGuard';
import { fileOf, openPatientFile } from '../documents/fileAddress';
import LabCurve, { shortDate, Sparkline } from './LabCurve';
import LabResultForm from './LabResultForm';
import { describeRange, flagLabel, isAbnormal } from './labData';
import { useLabResults } from './useLabResults';

const openReport = (report) => openPatientFile(fileOf(report.pdf_url), {
  patientId: report.patient_id, resourceType: 'LabResult', resourceId: report.id,
});

const Flag = ({ flag }) => (
  <span className="whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-sm font-medium text-red-800">{flagLabel(flag)}</span>
);

/** Une analyse : sa dernière valeur, son allure et, une fois ouverte, sa courbe et toutes ses valeurs. */
function Analysis({ series, reports, isOpen, onToggle }) {
  const { name, unit, latest, points, values } = series;
  const range = describeRange(latest);
  return (
    <li>
      <button
        type="button" aria-expanded={isOpen} onClick={onToggle}
        className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-4 px-5 py-2.5 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_96px_6rem_1.25rem]"
      >
        <span className="min-w-0">
          <span className="block font-semibold">{name}</span>
          {range && <span className="tabular block text-sm text-muted-foreground">Normes : {range}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:justify-end">
          <span className={cn('tabular text-lg font-semibold', isAbnormal(latest) && 'text-red-700')}>{latest.value} <span className="text-sm font-normal">{unit}</span></span>
          {isAbnormal(latest) && <Flag flag={latest.flag} />}
        </span>
        <span className="hidden sm:block"><Sparkline points={points} /></span>
        <span className="tabular hidden text-sm text-muted-foreground sm:block">{shortDate(latest.date)}</span>
        <ChevronDown className={cn('h-5 w-5 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')} />
      </button>
      {isOpen && (
        <div className="space-y-4 px-5 pb-5 pt-1 duration-200 animate-in fade-in">
          {points.length > 1 ? <LabCurve series={series} />
            : <p className="text-sm text-muted-foreground">La courbe apparaît à partir de deux valeurs chiffrées.</p>}
          <table className="tabular w-full max-w-xl text-left text-sm">
            <thead className="text-muted-foreground"><tr><th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Valeur</th><th className="py-1 font-medium">Normes</th></tr></thead>
            <tbody>
              {[...values].reverse().map((v, index) => (
                <tr key={`${v.reportId}-${index}`} className="border-t">
                  <td className="py-1.5" title={reports.find((report) => report.id === v.reportId)?.laboratory_name}>{shortDate(v.date)}</td>
                  <td className={cn('py-1.5 font-medium', isAbnormal(v) && 'text-red-700')}>{v.value} {v.unit}{isAbnormal(v) && `, ${flagLabel(v.flag).toLowerCase()}`}</td>
                  <td className="py-1.5 text-muted-foreground">{describeRange(v) || 'Non indiquées'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </li>
  );
}

const RECEIVED = { ehealthbox: 'reçu par eHealthBox', fichier: "ajouté d'un fichier", hub: 'reçu par un hub' };
/** D'où vient un rapport : le laboratoire, son numéro, celui de la demande, et par quel chemin il est arrivé. */
const originOf = (report) => [
  report.laboratory_code && `INAMI ${report.laboratory_code}`, report.order_number && `demande ${report.order_number}`, RECEIVED[report.source],
].filter(Boolean).join(', ');

/** Laboratoire d'un patient : l'évolution de chaque analyse, puis les rapports reçus ou encodés. */
export default function LabResultsManager({ patientId }) {
  const queryClient = useQueryClient();
  const [openKey, setOpenKey] = useState(null);
  const [form, setForm] = useState(null); // { report } à corriger, {} pour un nouveau
  const { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  const { reports, series, isLoading, isError, refetch } = useLabResults(patientId);

  const update = useMutation({
    mutationFn: ({ id, data }) => base44.entities.LabResult.update(id, data),
    onSuccess: (_, { message }) => {
      queryClient.invalidateQueries({ queryKey: ['labResults', patientId] });
      toast.success(message);
    },
    onError: (error) => toast.error("Le changement n'a pas été enregistré", { description: plainError(error) }),
  });
  const markRead = (report) => update.mutate({
    id: report.id, message: 'Rapport marqué comme lu',
    data: { status: 'validated', read_by: currentUser.email, read_at: new Date().toISOString() },
  });
  const remove = async (report) => {
    if (await ask({
      title: `Retirer le rapport du ${shortDate(report.sample_date)} ?`,
      text: 'Il ne sera plus affiché ni compté dans les courbes.',
      confirm: 'Retirer',
      danger: true,
    })) {
      update.mutate({ id: report.id, data: { status: 'archived' }, message: 'Rapport retiré du dossier' });
    }
  };

  if (isLoading) return <p className="py-12 text-center text-muted-foreground">Chargement des résultats…</p>;
  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
        <p>Les résultats n&apos;ont pas pu être chargés.</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Laboratoire</h2>
          {canEdit && <Button onClick={() => setForm({})}><Plus /> Encoder un résultat</Button>}
        </div>
        {series.length === 0 ? (
          <p className="rounded-3xl bg-secondary px-5 py-10 text-center text-muted-foreground">
            {reports.length === 0 ? 'Aucun résultat pour ce patient.' : 'Les rapports de ce patient ne contiennent pas encore de valeurs encodées.'}
          </p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-3xl border bg-card">
            {series.map((s) => <Analysis key={s.key} series={s} reports={reports} isOpen={openKey === s.key} onToggle={() => setOpenKey(openKey === s.key ? null : s.key)} />)}
          </ul>
        )}
      </section>

      {reports.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Rapports</h2>
          <ul className="divide-y rounded-3xl border bg-card">
            {reports.map((report) => {
              const abnormal = (report.results || []).filter(isAbnormal);
              const isManual = report.source === 'manual';
              return (
                <li key={report.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="font-medium"><span className="tabular">{shortDate(report.sample_date)}</span>, {report.laboratory_name}</p>
                    {originOf(report) && <p className="tabular break-words text-sm text-muted-foreground">{originOf(report)}</p>}
                    <p className="break-words text-sm text-muted-foreground">
                      {[
                        `${report.results?.length || 0} analyse${report.results?.length > 1 ? 's' : ''}`,
                        abnormal.length > 0 && `hors normes : ${abnormal.map((r) => r.name).join(', ')}`,
                        report.notes,
                      ].filter(Boolean).join('. ')}
                    </p>
                  </div>
                  {canEdit && !report.read_at && <Button size="sm" disabled={update.isPending} onClick={() => markRead(report)}>Marquer comme lu</Button>}
                  {report.pdf_url && <Button size="sm" variant="outline" onClick={() => openReport(report)}><FileText /> Rapport</Button>}
                  {canEdit && isManual && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Autres actions, rapport du ${shortDate(report.sample_date)}`}><Ellipsis /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setForm({ report })}>Corriger</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => remove(report)}>Retirer du dossier</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {form && <LabResultForm patientId={patientId} series={series} reports={reports} report={form.report} onClose={() => setForm(null)} />}
    </div>
  );
}
