import React, { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Activity, ChevronDown, Droplets, FolderCheck, Pill } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { COLON } from '@/i18n/language';
import { recordAudit } from '@/lib/auditLog';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { entitiesFor, showPercent } from '../analysis/criteria';
import { Bar, Figure, FigureList, FOCUS, Reading } from '../analysis/figures';
import { Workbench } from '../analysis/PatientAnalysis';
import { useAnalysisData, useMyAnalyses } from '../analysis/useAnalysisData';
import { getPatientFullName } from '../prescriptions/prescriptionService';
import {
  analysesOf, antibioticPeriods, antibioticUse, barometerOf, BAROMETERS, computeBarometer, FIRST_CHOICE_TARGET, nextCollection, QUINOLONE_TARGET, totalsOf,
} from './barometers';
import CollectionReport from './CollectionReport';
import { isToSend } from './due';
import { useBarometerReports } from './reports';

const LOOKS = {
  diabete: [Droplets, 'bg-blush'], reins: [Activity, 'bg-blue-50'], antibiotiques: [Pill, 'bg-green-50'], dmi: [FolderCheck, 'bg-secondary'],
};
const showDay = (day) => format(parseISO(day), 'dd/MM/yyyy');
const today = () => format(new Date(), 'yyyy-MM-dd');
/** En dessous, un seul patient change tout : on montre le chiffre sans juger. */
const ENOUGH = 10;
const nameOf = ({ patient }) => getPatientFullName(patient);

function Chronic({ barometer, options, onOpen }) {
  const { base, prevalence, indicators, uncoded } = analysesOf(barometer);
  const { data, isError, refetch } = useAnalysisData([base, uncoded.analysis, ...prevalence.map((p) => p.analysis), ...indicators.map((i) => i.analysis)].flatMap(entitiesFor));
  const result = useMemo(() => (data ? computeBarometer(barometer, data, options) : null), [barometer, data, options]);
  if (!result) return <Reading isError={isError} refetch={refetch} />;
  return (
    <div className="space-y-6">
      <CollectionReport barometer={barometer} user={options.user} at={options.at} rows={() => totalsOf(barometer, { result })} />
      {result.uncoded.count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-orange-100 px-4 py-3 text-orange-950">
          <p className="min-w-0 flex-1 basis-64"><strong className="font-semibold">{result.uncoded.count} {result.uncoded.count > 1 ? 'patients ne sont pas comptés' : "patient n'est pas compté"}.</strong> « {uncoded.text} » se lit dans leur dossier, mais sans code. Ajoutez le code dans l&apos;antécédent.</p>
          <Button variant="outline" size="sm" onClick={() => onOpen(uncoded.analysis)}>Voir qui</Button>
        </div>
      )}
      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <FigureList title="Dans le cabinet, parmi les patients avec DMG">{result.prevalence.map((entry) => <Figure key={entry.label} entry={entry} onOpen={onOpen} />)}</FigureList>
        <FigureList title={`Suivi de ${result.total} ${result.total > 1 ? 'patients' : 'patient'}`}>{result.indicators.map((entry) => <Figure key={entry.label} entry={entry} onOpen={onOpen} />)}</FigureList>
      </div>
    </div>
  );
}

function Target({ label, count, total, target: [way, goal] }) {
  const isTelling = total >= ENOUGH;
  const isMet = isTelling && (way === 'max' ? count * 100 <= goal * total : count * 100 >= goal * total);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 text-sm">{label}</span><span className="tabular shrink-0 font-semibold">{total ? showPercent(count, total) : '-'}</span></div>
      <span className="relative block">
        <Bar count={count} total={total} />
        <span aria-hidden="true" className="absolute -inset-y-1 w-0.5 rounded bg-foreground" style={{ left: `calc(${goal}% - 1px)` }} />
      </span>
      <p className={cn('text-sm', !isTelling ? 'text-muted-foreground' : isMet ? 'text-green-800' : 'text-orange-800')}>
        {way === 'max' ? `Cible : ${goal} % au plus` : `Cible : ${goal} % au moins`}{isTelling && (isMet ? ', atteinte' : ', pas atteinte')}
      </p>
    </div>
  );
}

function Infection({ entry }) {
  const { infection, cases, count, treated, first, quinolone, byAge } = entry;
  const [isOpen, setIsOpen] = useState(false);
  const toggle = () => {
    if (!isOpen) recordAudit({ action: 'ANALYSIS_PATIENTS_VIEW', target_entity: 'Patient', details: `${cases.length} patients : baromètre antibiotiques, ${infection.name}` });
    setIsOpen(!isOpen);
  };
  return (
    <li className="flex flex-col gap-4 rounded-3xl border bg-card p-5">
      <div>
        <h3 className="text-lg font-semibold">{infection.name}</h3>
        <p className="tabular text-sm text-muted-foreground">{infection.aim.text}, {count} {count > 1 ? 'patients' : 'patient'}{count > 0 && count < ENOUGH && <>{COLON}<span>trop peu pour conclure</span></>}</p>
      </div>
      <Target label="Avec un antibiotique" count={treated} total={count} target={infection.target} />
      <Target label="Premier choix, parmi eux" count={first} total={treated} target={['min', FIRST_CHOICE_TARGET]} />
      <Target label="Quinolone, parmi eux" count={quinolone} total={treated} target={['max', QUINOLONE_TARGET]} />
      {cases.length > 0 && (
        <div className="mt-auto space-y-3">
          <Button variant="ghost" size="sm" aria-expanded={isOpen} onClick={toggle} className="-ml-3"><ChevronDown className={cn('transition-transform', isOpen && 'rotate-180')} /> Âges et patients</Button>
          {isOpen && (
            <>
              <table className="tabular w-full text-left text-sm">
                <thead><tr className="text-muted-foreground"><th className="py-1 font-normal">Âge</th><th className="py-1 text-right font-normal">Patients</th><th className="py-1 text-right font-normal">Antibiotique</th></tr></thead>
                <tbody>{byAge.filter((g) => g.count).map((g) => <tr key={g.age}><td className="py-1">{g.age}</td><td className="py-1 text-right">{g.count}</td><td className="py-1 text-right">{g.treated}</td></tr>)}</tbody>
              </table>
              <ul className="max-h-72 divide-y overflow-y-auto border-t text-sm">
                {[...cases].sort((a, b) => b.day.localeCompare(a.day)).map((found) => (
                  <li key={found.patient.id}>
                    <Link to={createPageUrl(`Patients?patient=${found.patient.id}`)} className="block py-2 hover:underline"><span className="font-medium">{nameOf(found)}</span> <span className="tabular block text-muted-foreground">{[showDay(found.day), found.drugs.join(', ') || 'sans antibiotique'].join(', ')}</span></Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Antibiotics({ barometer, options }) {
  const { data, isError, refetch } = useAnalysisData(['Patient', 'Consultation', 'Prescription']);
  const periods = antibioticPeriods(options.at);
  const [which, setWhich] = useState('last');
  const period = periods[which];
  const use = useMemo(() => (data ? antibioticUse(data, period, options) : null), [data, period.from, options]);
  if (!use) return <Reading isError={isError} refetch={refetch} />;
  return (
    <div className="space-y-5">
      <CollectionReport barometer={barometer} user={options.user} at={options.at} rows={() => totalsOf(barometer, { use: antibioticUse(data, periods.last, options), period: periods.last })} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Période" className="flex max-w-full flex-wrap gap-1 rounded-3xl bg-secondary p-1">
          {[['last', 'Dernière période'], ['current', 'En cours']].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={which === key} onClick={() => setWhich(key)} className={cn('min-h-10 rounded-full px-4 text-sm', FOCUS, which === key && 'bg-card font-medium')}>{label}</button>
          ))}
        </div>
        <p className="tabular text-sm text-muted-foreground">Du {showDay(period.from)} au {showDay(period.to)}</p>
      </div>
      <ul className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">{use.map((entry) => <Infection key={entry.infection.code} entry={entry} />)}</ul>
      <p className="max-w-[80ch] text-sm text-muted-foreground">Seules les consultations avec un code comptent (par exemple R78 ou J20.9). Un antibiotique compte s&apos;il est prescrit le jour de la consultation. L&apos;équivalence entre les codes CISP-2 et CIM-10 est celle de FluxMed. Ces chiffres décrivent vos habitudes : ils ne disent pas quoi prescrire à un patient.</p>
    </div>
  );
}

/** Les quatre baromètres officiels, calculés dans l'app, pour l'administrateur du cabinet. Rien ne part : voir docs/barometres.md. */
export default function BarometerPanel() {
  const { user, hasColleagues, doctors } = useMyAnalyses();
  const [at] = useState(today);
  const { reports } = useBarometerReports(user);
  const [params] = useSearchParams();
  const [chosen, setChosen] = useState(() => barometerOf(params.get('barometre'))?.id || 'diabete');
  const [opened, setOpened] = useState(null);
  const options = useMemo(() => ({ user, doctors, at }), [user, doctors, at]);
  const barometer = barometerOf(chosen);
  useEffect(() => {
    if (hasColleagues && user?.cabinet_id) recordAudit({ action: 'ANALYSIS_PRACTICE_VIEW', target_entity: 'Cabinet', target_id: user.cabinet_id, details: 'Baromètres sur tout le cabinet' });
  }, [hasColleagues, user?.cabinet_id]);
  if (!user) return null;
  if (opened) return <Workbench key={opened.name} initial={opened} onBack={() => setOpened(null)} backLabel="Retour aux baromètres" />;

  return (
    <div className="space-y-6">
      <p className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-950">
        <strong className="font-semibold">FluxMed n&apos;envoie rien lui-même.</strong> Il calcule les baromètres, mais n&apos;est pas encore relié à healthdata.be et n&apos;inscrit pas le cabinet. Envoyez-les avec un logiciel déjà relié, puis notez-le ici.
      </p>
      <div role="group" aria-label="Baromètre" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {BAROMETERS.map((b) => {
          const [Icon, color] = LOOKS[b.id];
          return (
            <button key={b.id} type="button" aria-pressed={chosen === b.id} onClick={() => setChosen(b.id)} className={cn('flex min-w-0 flex-col gap-2 rounded-3xl border-2 border-transparent p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:flex-row sm:items-center sm:gap-4', color, chosen === b.id && 'border-primary')}>
              <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-card"><Icon className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block break-words font-semibold leading-tight">{b.name}</span>{isToSend(b, reports, at)
                ? <span className="mt-1 inline-block rounded-full bg-orange-100 px-2 text-sm text-orange-950">À envoyer</span>
                : <span className="tabular mt-0.5 block text-sm text-muted-foreground">{`Collecte le ${showDay(nextCollection(b, at))}`}</span>}</span>
            </button>
          );
        })}
      </div>

      <section aria-label={barometer.name} className="space-y-6">
        <div className="max-w-[90ch] space-y-1">
          <h2 className="text-xl font-bold">{barometer.name}</h2>
          <p className="text-muted-foreground">{barometer.about && <span>{barometer.about}</span>} <span>À envoyer {barometer.every}.</span></p>
          {barometer.limits && <p className="text-muted-foreground">{barometer.limits}</p>}
        </div>
        {barometer.population && <Chronic key={barometer.id} barometer={barometer} options={options} onOpen={setOpened} />}
        {barometer.id === 'antibiotiques' && <Antibiotics barometer={barometer} options={options} />}
        {barometer.id === 'dmi' && <CollectionReport barometer={barometer} user={user} at={at} />}
      </section>
    </div>
  );
}
