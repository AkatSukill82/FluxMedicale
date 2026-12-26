import React from 'react';
import { Activity, Annoyed, Droplet, Droplets, HeartPulse, Ruler, Thermometer, Weight, Wind } from 'lucide-react';
import { shortDate } from '../../lab/LabCurve';
import { entriesOf } from '../../measures/measureSeries';
import SmallCurve from '../../measures/SmallCurve';
import { vitalLines } from '../../measures/vitalLines';
import { tr } from '@/i18n/translate';
import NoteText from './NoteText';

const ICONS = {
  tension: HeartPulse, 'base:systolic': HeartPulse, 'base:diastolic': HeartPulse, 'base:heart_rate': Activity, 'base:temperature': Thermometer,
  'base:spo2': Droplets, 'base:respiratory_rate': Wind, 'base:weight': Weight, 'base:height': Ruler, 'base:bmi': Weight, 'base:glycemia': Droplet, 'base:pain_score': Annoyed,
};
const TILE = 'flex min-w-0 flex-col overflow-hidden rounded-xl bg-card px-2.5 pt-3 text-left';

/** Une valeur, celle d'avant et l'allure de la courbe jusqu'à ce jour. Aucun jugement : ni couleur, ni norme. */
function Measure({ row, value, before, onOpen }) {
  const Icon = ICONS[row.key] || Activity;
  const lines = row.lines.map((line) => ({ ...line, points: line.points.filter((point) => point.date <= value.date) }));
  return (
    <button
      type="button" onClick={onOpen} title={tr(`Agrandir la courbe : ${row.name}`)}
      className={`${TILE} transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
    >
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><Icon aria-hidden="true" className="h-4 w-4 text-sky-700" /><span className="truncate">{row.name}</span></span>
      <span className="tabular mt-0.5 break-words text-lg font-semibold"><span translate="no">{value.text}</span> <span className="text-xs font-normal text-muted-foreground">{row.unit}</span></span>
      <span className="tabular pb-2 text-xs text-muted-foreground">
        {before ? <>Avant : <span translate="no" className="font-medium text-foreground">{before.text}</span><span className="block">{shortDate(before.date)}</span></> : 'Première mesure'}
      </span>
      {lines.some((line) => line.points.length > 1) && <span className="-mx-2.5 mt-auto block"><SmallCurve row={{ ...row, lines }} className="h-8" /></span>}
    </button>
  );
}

/**
 * Ce qui a été mesuré pendant une consultation. Toucher une valeur ouvre sa courbe.
 *
 * @param {object} vital  fiche VitalSigns
 * @param {object[]} rows  mesures du patient (usePatientMeasures)
 * @param {(key: string) => void} onOpenMeasure
 */
export default function VisitMeasures({ vital, rows, onOpenMeasure }) {
  const measured = rows.flatMap((row) => {
    const values = entriesOf(row);
    const at = values.findIndex((value) => value.id === vital.id);
    return at < 0 ? [] : [{ row, value: values[at], before: values[at + 1] }];
  });
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.6rem),1fr))] gap-2.5">
        {measured.length > 0
          ? measured.map((measure) => <Measure key={measure.row.key} {...measure} onOpen={() => onOpenMeasure(measure.row.key)} />)
          : vitalLines({ ...vital, notes: '' }).map(([label, value]) => (
            <div key={label} className={`${TILE} pb-3`}><span className="text-sm text-muted-foreground">{tr(label)}</span><span translate="no" className="tabular break-words text-xl font-semibold">{value}</span></div>
          ))}
      </div>
      {vital.notes && <div className="rounded-xl bg-card p-4"><NoteText text={vital.notes} /></div>}
    </>
  );
}
