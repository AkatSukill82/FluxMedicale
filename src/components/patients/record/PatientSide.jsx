import React from 'react';
import { Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { canDraw } from '../../measures/MeasuresPanel';
import { entriesOf } from '../../measures/measureSeries';
import QuestionnaireList from '../../questionnaire/QuestionnaireList';
import PatientNotes from '../PatientNotes';
import PatientTasks from '../PatientTasks';
import { HistorySection, ProfileSection, TreatmentSection, VaccinesSection } from './FactSections';

const SHOWN = 6;
const [WIDTH, HEIGHT, MARGIN] = [240, 64, 5];
const COLORS = ['hsl(var(--primary))', 'hsl(var(--chart-3))'];
const time = (point) => new Date(point.date).getTime();

/** L'allure d'une mesure ; les chiffres sont dans la courbe en grand. */
function SmallCurve({ row }) {
  const lines = row.lines.map((line) => line.points).filter((points) => points.length > 1);
  const all = lines.flat();
  const [start, end] = [Math.min(...all.map(time)), Math.max(...all.map(time))];
  const [min, max] = [Math.min(...all.map((p) => p.number)), Math.max(...all.map((p) => p.number))];
  const x = (p) => MARGIN + ((time(p) - start) / (end - start || 1)) * (WIDTH - 2 * MARGIN);
  const y = (p) => (max === min ? HEIGHT / 2 : HEIGHT - MARGIN - ((p.number - min) / (max - min)) * (HEIGHT - 2 * MARGIN));
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" className="block h-16 w-full">
      {lines.map((points, index) => (
        <polyline
          key={row.lines[index].key} points={points.map((p) => `${x(p)},${y(p)}`).join(' ')} fill="none" stroke={COLORS[index]} strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

function Measures({ query, openKey, onOpenMeasure, onOpenAll }) {
  const { rows, isLoading, isPending, refetch } = query;
  if (isLoading) return <p className="text-sm text-muted-foreground">Chargement des mesures…</p>;
  if (isPending) return <p className="text-sm text-orange-900">Les mesures n&apos;ont pas pu être chargées. <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></p>;
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Aucune mesure encodée.</p>;
  const drawable = rows.filter(canDraw);
  const curve = drawable.find((row) => row.key === openKey) || drawable.find((row) => row.key === 'base:weight') || drawable[0];
  return (
    <section aria-label="Mesures">
      {curve && (
        <button
          type="button" onClick={() => onOpenMeasure(curve.key)} aria-label={`Agrandir la courbe : ${curve.name}`}
          className="mb-2 block w-full rounded-2xl bg-card p-3 text-left text-sm shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="mb-1.5 flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-semibold">{curve.name}</span>
            <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">Agrandir <Maximize2 className="h-4 w-4" /></span>
          </span>
          <SmallCurve row={curve} />
        </button>
      )}
      <ul className="grid grid-cols-[minmax(max-content,1.2fr)_minmax(0,1fr)] gap-1">
        {rows.slice(0, SHOWN).map((row) => {
          const [latest] = entriesOf(row);
          const isOpen = row.key === openKey;
          return (
            <li key={row.key}>
              <button
                type="button" aria-pressed={isOpen} onClick={() => onOpenMeasure(row.key)}
                className={cn('w-full rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isOpen && 'bg-card shadow-sm')}
              >
                <span className="block truncate text-sm text-muted-foreground">{row.name}</span>
                <span className="tabular block truncate font-semibold">{latest.text} <span className="text-xs font-normal">{row.unit}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > SHOWN && <Button variant="ghost" size="sm" className="mt-1 px-2.5" onClick={onOpenAll}>Voir les {rows.length} mesures</Button>}
    </section>
  );
}

/**
 * À gauche du dossier : ce qu'on sait du patient. La petite courbe d'abord, puis ce qui reste à faire, ses maladies,
 * son traitement et les notes du médecin.
 *
 * @param {object} measures  résultat de usePatientMeasures
 * @param {string} [openMeasure]  mesure montrée en grand à droite
 * @param {(tab: string) => void} onOpenTab
 * @param {(medications: object[]) => void} [onRenew]
 */
export default function PatientSide({ patient, safetyData, currentUser, canEdit, measures, openMeasure, onOpenMeasure, onOpenTab, onRenew }) {
  return (
    <div className="space-y-4 rounded-3xl bg-secondary p-3 md:min-h-full [&>section]:px-1">
      <div><Measures query={measures} openKey={openMeasure} onOpenMeasure={onOpenMeasure} onOpenAll={() => onOpenTab('suivi')} /></div>
      <PatientTasks patient={patient} currentUser={currentUser} />
      <HistorySection patient={patient} onOpen={canEdit ? () => onOpenTab('antecedents') : undefined} />
      <TreatmentSection safetyData={safetyData} onOpen={canEdit ? () => onOpenTab('ordonnances') : undefined} onRenew={onRenew} />
      <PatientNotes patient={patient} currentUser={currentUser} canEdit={canEdit} />
      <ProfileSection patient={patient} onOpen={() => onOpenTab('admin')} />
      <VaccinesSection patientId={patient.id} onOpen={canEdit ? () => onOpenTab('antecedents') : undefined} />
      <QuestionnaireList patientId={patient.id} />
    </div>
  );
}
