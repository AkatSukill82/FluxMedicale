import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellPlus, ChevronRight, Mail } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { differenceInYears, format, parseISO } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { getPatientFullName } from '../prescriptions/prescriptionService';
import { canShowTrend, CRITERIA, percent, showPercent, split, SPLITS, trendOf } from './criteria';
import { LOCALE } from '@/i18n/language';

/** Une courte liste d'abord : les graphiques restent à portée. */
const FIRST = 10;
const PAGE = 50;
const plural = (count, one, many) => `${count.toLocaleString(LOCALE)} ${count > 1 ? many : one}`;

function Tabs({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-secondary p-1 [scrollbar-width:none]">
      {options.map(([key, text]) => (
        <button
          key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={cn('min-h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', value === key && 'bg-card font-medium')}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Meter({ share, className }) {
  return (
    <span aria-hidden="true" className={cn('block h-2.5 overflow-hidden rounded-full bg-secondary', className)}>
      <span className="block h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${share}%` }} />
    </span>
  );
}

function Breakdown({ result, at }) {
  const [by, setBy] = useState('age');
  const groups = useMemo(() => split(result, by, at), [result, by, at]);
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll ? groups : groups.slice(0, 8);
  const { hasIndicator, population } = result;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Répartition</h3>
        <Tabs label="Répartir par" value={by} onChange={(next) => { setBy(next); setShowsAll(false); }} options={Object.entries(SPLITS).map(([key, { label }]) => [key, label])} />
      </div>
      <table className="w-full text-left text-sm">
        <thead className="sr-only"><tr><th>{SPLITS[by].label}</th><th>Part</th><th>Patients</th></tr></thead>
        <tbody>
          {shown.map((g) => {
            const share = hasIndicator ? percent(g.count, g.total) : percent(g.total, population.length);
            return (
              <tr key={g.name}>
                <th scope="row" className="w-[38%] py-1.5 pr-3 align-middle font-normal sm:w-44"><span className="break-words">{g.name}</span></th>
                <td className="py-1.5"><Meter share={share} /></td>
                <td className="tabular w-28 py-1.5 pl-3 text-right sm:w-40">
                  {hasIndicator && <span className="text-muted-foreground">{g.count} sur {g.total}<span className="hidden sm:inline">, </span></span>}
                  <strong className={cn(hasIndicator && 'block sm:inline')}>{hasIndicator ? showPercent(g.count, g.total) : g.total}</strong>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {groups.length > 8 && <Button variant="ghost" size="sm" onClick={() => setShowsAll(!showsAll)}>{showsAll ? 'Réduire' : `Voir les ${groups.length} groupes`}</Button>}
    </section>
  );
}

const month = (day) => format(parseISO(day), 'MMM yy', { locale: dateLocale });

function MonthDetail({ active, payload }) {
  const point = active && payload?.[0]?.payload;
  if (!point) return null;
  return (
    <div className="rounded-2xl border bg-popover px-3 py-2 text-sm shadow-lg">
      <p className="tabular text-base font-semibold">{showPercent(point.count, point.total)}</p>
      <p className="tabular text-muted-foreground">{point.count} sur {point.total}, au {format(parseISO(point.day), 'dd/MM/yyyy')}</p>
    </div>
  );
}

function Trend({ analysis, result, index, at }) {
  const data = useMemo(() => trendOf(analysis, result.population, index, { at }).map((p) => ({ ...p, share: percent(p.count, p.total) })), [analysis, result, index, at]);
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">Évolution sur 12 mois</h3>
      <p className="text-sm text-muted-foreground">Les mêmes {plural(result.population.length, 'patient', 'patients')} qu&apos;aujourd&apos;hui, à la fin de chaque mois.</p>
      <div className="h-56" role="img" aria-label={`Évolution : de ${data[0].share} % à ${data.at(-1).share} % en 12 mois.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: 20, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis dataKey="day" tickFormatter={month} interval="preserveStartEnd" minTickGap={24} tick={{ fontSize: 13, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} width={52} tickFormatter={(v) => `${v} %`} tick={{ fontSize: 13, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} />
            <Tooltip content={<MonthDetail />} cursor={{ stroke: 'hsl(var(--input))' }} />
            <Line dataKey="share" stroke="hsl(var(--primary))" strokeWidth={2} isAnimationActive={false} dot={{ r: 4, fill: 'hsl(var(--primary))', stroke: 'hsl(var(--card))', strokeWidth: 2 }} activeDot={{ r: 6 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

const byName = (a, b) => getPatientFullName(a.patient).localeCompare(getPatientFullName(b.patient), 'fr');

/** Les noms ne s'affichent qu'à la demande, et leur lecture est notée dans le journal. */
function PatientList({ result, at, isRefreshing, onShow, onRecall, onWrite }) {
  const [isOpen, setIsOpen] = useState(false);
  const [side, setSide] = useState('yes');
  const [limit, setLimit] = useState(FIRST);
  const list = useMemo(() => [...(result.hasIndicator ? result[side] : result.population)].sort(byName), [result, side]);
  if (!result.population.length) return null;
  const open = () => { setIsOpen(true); onShow(); };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Patients</h3>
        {!isOpen ? <Button variant="outline" onClick={open}>Voir les patients</Button> : (
          <div className="flex max-w-full flex-wrap items-center gap-2">
            {result.hasIndicator && <Tabs label="Quels patients" value={side} onChange={(next) => { setSide(next); setLimit(FIRST); }} options={[['yes', `Oui (${result.yes.length})`], ['no', `Non (${result.no.length})`]]} />}
            {list.length > 0 && <Button variant="outline" disabled={isRefreshing} onClick={() => onRecall(list)}><BellPlus /> À rappeler</Button>}
            {list.length > 0 && <Button variant="outline" disabled={isRefreshing} onClick={() => onWrite(list)}><Mail /> Écrire</Button>}
          </div>
        )}
      </div>
      {isOpen && (list.length === 0 ? <p className="rounded-2xl bg-secondary px-5 py-6 text-center text-muted-foreground">Aucun patient ici.</p> : (
        <ul className="divide-y overflow-hidden rounded-2xl border">
          {list.slice(0, limit).map(({ patient, why }) => (
            <li key={patient.id}>
              <Link to={createPageUrl(`Patients?patient=${patient.id}`)} className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{getPatientFullName(patient)}</span>
                  {patient.birthDate && <span className="tabular text-sm text-muted-foreground">, {differenceInYears(parseISO(at), parseISO(patient.birthDate))} ans</span>}
                  {why.length > 0 && <span className="block break-words text-sm text-muted-foreground">{why.filter((w) => !/^\d+ ans$/.test(w)).join('. ')}</span>}
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      ))}
      {isOpen && list.length > limit && <Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>Voir {Math.min(PAGE, list.length - limit)} patients de plus</Button>}
    </section>
  );
}

const HAS_THRESHOLD = (c) => ['above', 'below', 'between', 'abnormal'].includes(c.op);

export default function AnalysisResult({ analysis, result, index, at, isRefreshing, isAdmin, onShow, onRecall, onWrite }) {
  const { population, yes, no, left, hasIndicator } = result;
  const total = population.length;
  const withoutValue = analysis.indicator.flat().some(HAS_THRESHOLD) ? no.filter((x) => x.missing).length : 0;
  const uncounted = [
    left.inactive && plural(left.inactive, 'patient inactif', 'patients inactifs'),
    left.objection && `${plural(left.objection, 'patient', 'patients')} qui ${left.objection > 1 ? 'refusent' : 'refuse'} cet usage ou dont le dossier est limité`,
    left.exempt && `${plural(left.exempt, 'patient', 'patients')} « non ${left.exempt > 1 ? 'concernés' : 'concerné'} » par ce dépistage`,
    left.noDoctor && `${plural(left.noDoctor, 'dossier', 'dossiers')} qu'aucun médecin n'a ${left.noDoctor > 1 ? 'créés' : 'créé'} (voir « Tout le cabinet »)`,
    isAdmin && left.elsewhere && `${plural(left.elsewhere, 'patient', 'patients')} hors de votre cabinet`,
    left.unknownAge && `${plural(left.unknownAge, 'patient', 'patients')} sans date de naissance`,
  ].filter(Boolean);
  const readsVaccines = [...analysis.population, ...analysis.indicator].flat().some((c) => CRITERIA[c.type]?.reads.includes('Vaccination'));

  return (
    <div className="space-y-8 rounded-3xl border bg-card p-5 sm:p-6">
      <section aria-live="polite" className="space-y-3">
        {hasIndicator ? (
          <>
            <p className="tabular flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-5xl font-extrabold leading-none tracking-tight">{total ? showPercent(yes.length, total) : '0'}</span>
              <span className="text-lg">{yes.length.toLocaleString(LOCALE)} sur {plural(total, 'patient', 'patients')}</span>
            </p>
            <Meter share={percent(yes.length, total)} className="h-3" />
          </>
        ) : <p className="tabular text-5xl font-extrabold leading-none tracking-tight">{total.toLocaleString(LOCALE)} <span className="text-lg font-normal tracking-normal">{total > 1 ? 'patients' : 'patient'}</span></p>}
        <p className="max-w-[75ch] text-pretty text-sm text-muted-foreground">
          {withoutValue > 0 && `${plural(withoutValue, 'patient', 'patients')} sans valeur sur cette période ${withoutValue > 1 ? 'sont comptés' : 'est compté'} dans « Non ». `}
          {uncounted.length > 0 && `Non comptés : ${uncounted.join(', ')}. `}
          {left.objection > 0 && 'Pour un soin urgent, vérifiez aussi leur dossier. '}
          Seul ce qui est encodé dans FluxMed est compté.{readsVaccines && ' Un vaccin fait en pharmacie n\'y est que si vous l\'avez noté.'}
          {isRefreshing && ' Mise à jour en cours…'}
        </p>
      </section>
      <PatientList key={JSON.stringify([analysis.population, analysis.indicator, analysis.scope])} result={result} at={at} isRefreshing={isRefreshing} onShow={onShow} onRecall={onRecall} onWrite={onWrite} />
      {total > 0 && <Breakdown result={result} at={at} />}
      {total > 0 && canShowTrend(analysis) && <Trend analysis={analysis} result={result} index={index} at={at} />}
    </div>
  );
}
