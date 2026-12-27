import React, { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Activity, ChevronDown, ChevronRight, Download, Droplets, FolderCheck, Loader2, Pill } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { COLON } from '@/i18n/language';
import { recordAudit } from '@/lib/auditLog';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { entitiesFor, percent, showPercent } from '../analysis/criteria';
import { Failure, Workbench } from '../analysis/PatientAnalysis';
import { useAnalysisData, useMyAnalyses } from '../analysis/useAnalysisData';
import { getPatientFullName } from '../prescriptions/prescriptionService';
import { downloadCsv } from '../utils/csv';
import {
  analysesOf, antibioticPeriods, antibioticUse, barometerOf, BAROMETERS, computeBarometer, FIRST_CHOICE_TARGET, nextCollection, QUINOLONE_TARGET, totalsOf,
} from './barometers';

const LOOKS = {
  diabete: [Droplets, 'bg-blush'], reins: [Activity, 'bg-blue-50'], antibiotiques: [Pill, 'bg-green-50'], dmi: [FolderCheck, 'bg-secondary'],
};
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
const showDay = (day) => format(parseISO(day), 'dd/MM/yyyy');
const today = () => format(new Date(), 'yyyy-MM-dd');
/** En dessous, un seul patient change tout : on montre le chiffre sans juger. */
const ENOUGH = 10;
const nameOf = ({ patient }) => getPatientFullName(patient);

function Bar({ count, total, className }) {
  return (
    <span aria-hidden="true" className={cn('block h-2.5 overflow-hidden rounded-full bg-secondary', className)}>
      <span className="block h-full rounded-full bg-primary" style={{ width: `${total ? percent(count, total) : 0}%` }} />
    </span>
  );
}

/** Un chiffre du baromètre : on le touche pour voir qui il manque. */
function Indicator({ entry, onOpen }) {
  const { label, when, count, total } = entry;
  return (
    <li>
      <button type="button" disabled={!total} onClick={() => onOpen(entry.analysis)} className={cn('grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 text-left transition-colors enabled:hover:bg-accent sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_8.5rem_1.25rem] sm:px-5', FOCUS)}>
        <span className="min-w-0"><span className="block break-words font-medium">{label}</span>{when && <span className="block text-sm text-muted-foreground">{when}</span>}</span>
        <Bar count={count} total={total} className="order-4 col-span-3 sm:order-none sm:col-span-1" />
        <span className="tabular text-right">{total ? <><strong className="text-lg">{showPercent(count, total)}</strong> <span className="block text-sm text-muted-foreground">{count} sur {total}</span></> : <span className="text-sm text-muted-foreground">Aucun patient</span>}</span>
        <ChevronRight className={cn('h-5 w-5 text-muted-foreground', !total && 'invisible')} />
      </button>
    </li>
  );
}

const List = ({ title, children }) => (
  <section className="space-y-2.5">
    <h3 className="text-lg font-semibold">{title}</h3>
    <ul className="divide-y overflow-hidden rounded-3xl border bg-card">{children}</ul>
  </section>
);

function Reading({ isError, refetch }) {
  if (isError) return <Failure onRetry={refetch} />;
  return <p className="flex items-center justify-center gap-3 py-16 text-muted-foreground" role="status"><Loader2 className="h-5 w-5 animate-spin" /> Lecture des dossiers…</p>;
}

const DownloadTotals = ({ barometer, rows }) => (
  <Button variant="outline" size="sm" onClick={() => {
    downloadCsv(`barometre-${barometer.id}.csv`, rows());
    recordAudit({ action: 'BAROMETER_EXPORT_CSV', target_entity: 'Patient', details: `Totaux sans nom : ${barometer.name}` });
  }}><Download /> Télécharger les totaux</Button>
);

function Chronic({ barometer, options, onOpen }) {
  const { base, prevalence, indicators, uncoded } = analysesOf(barometer);
  const { data, isError, refetch } = useAnalysisData([base, uncoded.analysis, ...prevalence.map((p) => p.analysis), ...indicators.map((i) => i.analysis)].flatMap(entitiesFor));
  const result = useMemo(() => (data ? computeBarometer(barometer, data, options) : null), [barometer, data, options]);
  if (!result) return <Reading isError={isError} refetch={refetch} />;
  return (
    <div className="space-y-6">
      {result.uncoded.count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-orange-100 px-4 py-3 text-orange-950">
          <p className="min-w-0 flex-1 basis-64"><strong className="font-semibold">{result.uncoded.count} {result.uncoded.count > 1 ? 'patients ne sont pas comptés' : "patient n'est pas compté"}.</strong> « {uncoded.text} » se lit dans leur dossier, mais sans code. Ajoutez le code dans l&apos;antécédent.</p>
          <Button variant="outline" size="sm" onClick={() => onOpen(uncoded.analysis)}>Voir qui</Button>
        </div>
      )}
      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <List title="Dans le cabinet, parmi les patients avec DMG">{result.prevalence.map((entry) => <Indicator key={entry.label} entry={entry} onOpen={onOpen} />)}</List>
        <List title={`Suivi de ${result.total} ${result.total > 1 ? 'patients' : 'patient'}`}>{result.indicators.map((entry) => <Indicator key={entry.label} entry={entry} onOpen={onOpen} />)}</List>
      </div>
      <DownloadTotals barometer={barometer} rows={() => totalsOf(barometer, { result })} />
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
      <DownloadTotals barometer={barometer} rows={() => totalsOf(barometer, { use, period })} />
    </div>
  );
}

/** Les quatre baromètres officiels, calculés dans l'app. Rien ne part : voir docs/barometres.md. */
export default function BarometerPanel() {
  const { user, hasColleagues, doctors } = useMyAnalyses();
  const [chosen, setChosen] = useState('diabete');
  const [opened, setOpened] = useState(null);
  const [at] = useState(today);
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
        <strong className="font-semibold">Rien n&apos;est envoyé.</strong> FluxMed calcule vos chiffres, mais n&apos;est pas encore relié à healthdata.be et ne vous inscrit pas. Pour la prime de pratique intégrée, inscrivez le cabinet dans un logiciel déjà relié.
      </p>
      <div role="group" aria-label="Baromètre" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {BAROMETERS.map((b) => {
          const [Icon, color] = LOOKS[b.id];
          return (
            <button key={b.id} type="button" aria-pressed={chosen === b.id} onClick={() => setChosen(b.id)} className={cn('flex min-w-0 flex-col gap-2 rounded-3xl border-2 border-transparent p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:flex-row sm:items-center sm:gap-4', color, chosen === b.id && 'border-primary')}>
              <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-card"><Icon className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="block break-words font-semibold leading-tight">{b.name}</span><span className="tabular mt-0.5 block text-sm text-muted-foreground">Collecte le {showDay(nextCollection(b, at))}</span></span>
            </button>
          );
        })}
      </div>

      <section aria-label={barometer.name} className="space-y-6">
        <div className="max-w-[90ch] space-y-1">
          <h2 className="text-xl font-bold">{barometer.name}</h2>
          <p className="text-muted-foreground">{barometer.about && <span>{barometer.about}</span>} <span>Officiellement envoyé {barometer.every}.</span> <span>Envois de FluxMed : aucun.</span></p>
          {barometer.limits && <p className="text-muted-foreground">{barometer.limits}</p>}
        </div>
        {barometer.population && <Chronic key={barometer.id} barometer={barometer} options={options} onOpen={setOpened} />}
        {barometer.id === 'antibiotiques' && <Antibiotics barometer={barometer} options={options} />}
      </section>
    </div>
  );
}
