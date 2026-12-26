import React from 'react';
import { Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { canDraw } from '../../measures/MeasuresPanel';
import { entriesOf } from '../../measures/measureSeries';
import QuestionnaireList from '../../questionnaire/QuestionnaireList';
import PatientNotes from '../PatientNotes';
import PatientTasks from '../PatientTasks';
import { HistorySection, ProfileSection, Section, TreatmentSection, VaccinesSection } from './FactSections';

const SHOWN = 6;
const [WIDTH, HEIGHT, MARGIN] = [240, 64, 5];
const COLORS = ['text-sky-600', 'text-purple-500'];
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
      {lines.map((points, index) => {
        const path = points.map((p) => `${x(p)},${y(p)}`).join(' ');
        const latest = points.reduce((a, b) => (time(b) > time(a) ? b : a));
        return (
          <g key={row.lines[index].key} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" className={COLORS[index]}>
            {index === 0 && <polygon points={`${x(points[0])},${HEIGHT} ${path} ${x(points[points.length - 1])},${HEIGHT}`} fill="currentColor" stroke="none" opacity="0.14" />}
            <polyline points={path} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            {/* Un trait sans longueur à bouts ronds reste un rond quand le dessin s'étire. */}
            <path d={`M${x(latest)} ${y(latest)}h0.01`} strokeWidth="8" vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </svg>
  );
}

function Measures({ query, openKey, onOpenMeasure, onOpenAll, canEdit }) {
  const { rows, isLoading, isPending, refetch } = query;
  if (isPending && !isLoading) return <p className="rounded-xl bg-card p-3 text-sm text-orange-900">Les mesures n&apos;ont pas pu être chargées. <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></p>;
  const drawable = rows.filter(canDraw);
  const curve = drawable.find((row) => row.key === openKey) || drawable.find((row) => row.key === 'base:weight') || drawable[0];
  return (
    <Section title="Mesures" look="mesure" isLoading={isLoading} isEmpty={rows.length === 0} empty="Aucune mesure encodée." onOpen={canEdit ? onOpenAll : undefined}>
      {curve && (
        <button
          type="button" onClick={() => onOpenMeasure(curve.key)} aria-label={`Agrandir la courbe : ${curve.name}`}
          className="mb-1.5 block w-full overflow-hidden rounded-lg bg-sky-50 text-left text-sm transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex items-center justify-between gap-2 px-3 pb-1 pt-2">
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
                className={cn('w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isOpen && 'bg-sky-50 hover:bg-sky-50')}
              >
                <span className="block truncate text-sm text-muted-foreground">{row.name}</span>
                <span className="tabular block truncate font-semibold">{latest.text} <span className="text-xs font-normal">{row.unit}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > SHOWN && <Button variant="ghost" size="sm" className="mt-1 px-2.5" onClick={onOpenAll}>Voir les {rows.length} mesures</Button>}
    </Section>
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
    <div className="space-y-2.5 rounded-3xl bg-secondary p-2.5 md:min-h-full">
      <Measures query={measures} openKey={openMeasure} onOpenMeasure={onOpenMeasure} onOpenAll={() => onOpenTab('suivi')} canEdit={canEdit} />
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
