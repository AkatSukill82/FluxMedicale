import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Problem } from '@/questionnaire/PatientPage';
import { showDay } from './calendar';
import { ask, BIG, StepTitle, Waiting } from './parts';

/** Annulation par le patient. Ouvrir le lien ne suffit pas : un logiciel de messagerie ouvre parfois les liens tout seul. */
export default function CancelVisit({ language, texts }) {
  const [annulation] = useState(() => window.location.hash.slice(1));
  const [visit, setVisit] = useState(null); // { etat, appointment, medecin, cabinet }
  const [problem, setProblem] = useState(null); // clé de TEXTS
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      setVisit(await ask('get_appointment', { annulation }));
    } catch (error) {
      setProblem(error.status === 404 ? 'badLink' : 'unreachable');
    }
  }, [annulation]);
  useEffect(() => { load(); }, [load]);

  const cancel = async () => {
    setIsBusy(true);
    setProblem(null);
    try {
      const { etat } = await ask('cancel_appointment', { annulation });
      setVisit((current) => ({ ...current, etat }));
    } catch (error) {
      if (error.status === 409) setVisit((current) => ({ ...current, etat: 'trop_tard' }));
      else setProblem(error.status === 404 ? 'badLink' : 'notCancelled');
    } finally {
      setIsBusy(false);
    }
  };

  if (!visit) {
    return problem ? (
      <div className="space-y-5">
        <StepTitle isFirst>{texts.cancelTitle}</StepTitle>
        <Problem>{texts[problem]}</Problem>
        {problem === 'unreachable' && <Button className={BIG} onClick={load}>{texts.retry}</Button>}
      </div>
    ) : <Waiting texts={texts} />;
  }

  const { etat, appointment, medecin, cabinet } = visit;
  return (
    <div className="space-y-5">
      <StepTitle key={etat} isFirst={etat === 'prevu'}>{etat === 'annule' ? texts.cancelled : texts.cancelTitle}</StepTitle>
      <p className="rounded-2xl bg-secondary px-5 py-4 text-xl">
        <strong className="tabular block font-semibold first-letter:uppercase">{texts.at(showDay(appointment.date, language), appointment.heure_debut)}</strong>
        {[medecin, cabinet].filter(Boolean).map((name) => <span key={name} className="block text-lg text-muted-foreground">{name}</span>)}
      </p>
      {etat === 'annule' && <p role="status" className="text-lg">{texts.told}</p>}
      {etat === 'trop_tard' && <Problem>{texts.tooLate}</Problem>}
      <Problem>{problem && texts[problem]}</Problem>
      {etat === 'prevu' && (
        <Button variant="destructive" className={BIG} onClick={cancel} disabled={isBusy} aria-busy={isBusy}>
          {isBusy && <Loader2 className="animate-spin" />} {texts.cancelButton}
        </Button>
      )}
    </div>
  );
}
