import React, { useMemo, useState } from 'react';
import { differenceInYears, format, parseISO } from 'date-fns';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Loader2, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { recordAudit } from '@/lib/auditLog';
import { eachInTurn } from '@/lib/inTurn';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { entitiesFor, runAnalysis } from '../analysis/criteria';
import { Figure, FigureList, Reading } from '../analysis/figures';
import { Workbench } from '../analysis/PatientAnalysis';
import { useAnalysisData } from '../analysis/useAnalysisData';
import { usePractice } from '../cabinet/usePractice';
import { getPatientFullName } from '../prescriptions/prescriptionService';
import { LeaveWithPatients } from './Departure';
import { dmgAnalyses, sortDmg } from './dmg';

const FIRST = 20;
const AUDIT_STEP = 500;
const countOf = (n) => (n > 1 ? `${n} patients` : `${n} patient`);

/** DMG au cabinet, mais sans nom de médecin : chacun reprend les siens. */
function Unknown({ unknown, doctors, user }) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [limit, setLimit] = useState(FIRST);
  const [progress, setProgress] = useState(null);
  const likely = unknown.filter(({ isLikelyMine }) => isLikelyMine);

  const note = async (patients, doctor) => {
    setProgress({ done: 0, total: patients.length });
    const { done, failed, error } = await eachInTurn(patients, ({ id }) => base44.entities.Patient.update(id, { dmg_medecin_id: doctor.id, dmg_au_cabinet: true }), { onProgress: (count) => setProgress({ done: count, total: patients.length }) });
    for (let i = 0; i < done.length; i += AUDIT_STEP) {
      await recordAudit({ action: 'DMG_KEEPER_SET', target_entity: 'Patient', access_action: 'UPDATE', details: `DMG noté chez Dr ${doctor.full_name}`, patient_ids: done.slice(i, i + AUDIT_STEP).map(({ id }) => id) });
    }
    setProgress(null);
    ['analysis', 'patient', 'allPatients'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
    if (failed.length) toast.error(`${countOf(failed.length)} : le médecin n'a pas pu être noté`, { description: plainError(error) });
    else toast.success(patients.length > 1 ? `Médecin noté pour ${patients.length} patients` : 'Médecin noté');
  };
  const takeLikely = async () => {
    if (await ask({ title: likely.length > 1 ? `Vous tenez le DMG de ces ${likely.length} patients ?` : 'Vous tenez le DMG de ce patient ?', text: 'Vos collègues voient ce choix, et peuvent le corriger dans la fiche du patient.', items: likely.slice(0, 8).map(({ patient }) => getPatientFullName(patient)).concat(likely.length > 8 ? '…' : []), confirm: 'Oui, noter' })) note(likely.map(({ patient }) => patient), user);
  };

  return (
    <section className="space-y-4 rounded-3xl bg-orange-100 p-5 text-orange-950 sm:p-6">
      <div className="max-w-[80ch] space-y-1">
        <h2 className="text-lg font-semibold">{unknown.length > 1 ? `Chez qui est le DMG de ces ${unknown.length} patients ?` : 'Chez qui est le DMG de ce patient ?'}</h2>
        <p>Leur DMG est au cabinet, mais le médecin n&apos;est pas noté. Ils ne sont pas dans vos chiffres.</p>
      </div>
      {progress ? <p className="flex items-center gap-3" role="status"><Loader2 className="h-5 w-5 animate-spin" /> <span className="tabular">{`${progress.done} sur ${progress.total}`}</span></p> : (
        <div className="flex flex-wrap items-center gap-2">
          {likely.length > 0 && <Button onClick={takeLikely}>{likely.length > 1 ? `Noter chez moi les ${likely.length} que je vois le plus` : 'Noter chez moi celui que je vois le plus'}</Button>}
          <Button variant="outline" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}><ChevronDown className={cn('transition-transform', isOpen && 'rotate-180')} /> Choisir un par un</Button>
        </div>
      )}
      {isOpen && !progress && (
        <ul className="divide-y overflow-hidden rounded-2xl bg-card text-foreground">
          {unknown.slice(0, limit).map(({ patient, seenBy }) => (
            <li key={patient.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
              <div className="min-w-0 flex-1 basis-56">
                <Link to={createPageUrl(`Patients?patient=${patient.id}`)} translate="no" className="break-words font-medium hover:underline">{getPatientFullName(patient)}</Link>
                <p className="text-sm text-muted-foreground">{patient.birthDate && <span>{`${differenceInYears(new Date(), parseISO(patient.birthDate))} ans`}{seenBy && ', '}</span>}{seenBy && <span>{`vu surtout par Dr ${seenBy.full_name}`}</span>}</p>
              </div>
              <Select value="" onValueChange={(id) => note([patient], doctors.find((doctor) => doctor.id === id))}>
                <SelectTrigger className="w-full sm:w-60" aria-label={`Médecin qui tient le DMG de ${getPatientFullName(patient)}`}><SelectValue placeholder="Choisir le médecin" /></SelectTrigger>
                <SelectContent>{doctors.map((doctor) => <SelectItem key={doctor.id} value={doctor.id}><span translate="no">{`Dr ${doctor.full_name}`}</span></SelectItem>)}</SelectContent>
              </Select>
            </li>
          ))}
        </ul>
      )}
      {isOpen && !progress && unknown.length > limit && <Button variant="ghost" onClick={() => setLimit(limit + 50)}>Voir la suite</Button>}
    </section>
  );
}

/** Les patients dont le médecin connecté tient le DMG : combien, qui, et comment les emporter s'il quitte le cabinet. */
export default function MyDmgPanel() {
  const { user, shared, members } = usePractice();
  const [at] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [opened, setOpened] = useState(null);
  const doctors = useMemo(() => members.filter(({ role }) => role !== 'user').map((m) => ({ ...m, full_name: m.full_name || m.email })), [members]);
  const hasColleagues = shared && doctors.length > 1;
  const isKnown = !!user && (!shared || members.length > 0);
  const { base, figures } = useMemo(() => dmgAnalyses(user || { id: '' }, hasColleagues), [user, hasColleagues]);
  const { data, isError, refetch } = useAnalysisData(['Consultation', ...[base, ...figures.map(({ analysis }) => analysis)].flatMap(entitiesFor)]);
  const result = useMemo(() => {
    if (!data || !isKnown) return null;
    const count = (analysis) => runAnalysis(analysis, data.patients, data.index, { user, at });
    return {
      ...sortDmg(data, { user, doctors: hasColleagues ? doctors : [], at }),
      figures: figures.map((entry) => { const { yes, population } = count(entry.analysis); return { ...entry, count: yes.length, total: population.length }; }),
    };
  }, [data, isKnown, user, doctors, hasColleagues, figures, at]);
  if (opened) return <Workbench key={opened.name} initial={opened} onBack={() => setOpened(null)} backLabel="Retour à mes patients DMG" />;
  if (!result) return <Reading isError={isError} refetch={refetch} />;
  const { mine, unknown } = result;

  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section className="flex flex-col items-start gap-4 rounded-3xl bg-blush p-5 sm:p-6">
          <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-2xl bg-card"><Users className="h-5 w-5" /></span>
          <div>
            <p className="tabular text-5xl font-bold leading-none">{mine.length}</p>
            <p className="mt-2">{mine.length > 1 ? 'patients ont leur DMG chez vous' : 'patient a son DMG chez vous'}</p>
          </div>
          <Button variant="outline" disabled={!mine.length} onClick={() => setOpened(base)}>Voir et analyser</Button>
        </section>
        <FigureList title="Parmi eux">{result.figures.map((entry) => <Figure key={entry.label} entry={entry} onOpen={setOpened} />)}</FigureList>
      </div>
      {unknown.length > 0 && <Unknown unknown={unknown} doctors={doctors} user={doctors.find(({ id }) => id === user.id) || user} />}
      <p className="max-w-[80ch] text-sm text-muted-foreground">Le DMG se note en attestant, ou dans la fiche administrative du patient. FluxMed ne le vérifie pas encore auprès des mutuelles.</p>
      {shared && <LeaveWithPatients patients={mine} />}
    </div>
  );
}
