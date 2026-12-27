import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarPlus, ChevronRight, Copy, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import PatientPage, { Problem } from '@/questionnaire/PatientPage';
import { cn } from '@/lib/utils';
import { calendarFile, showDay } from './calendar';
import CancelVisit from './CancelVisit';
import Captcha from './Captcha';
import { FIELDS, MAX_REASON } from './fields';
import { ask, BIG, StepTitle, Waiting } from './parts';
import { bookingRoute, cancelAddress, newCancelCode } from './path';
import { TEXTS } from './texts';

/** Langue du téléphone du patient, s'il parle une des trois. Il en choisit une autre d'un geste. */
const browserLanguage = navigator.language?.slice(0, 2).toLowerCase();
const START = Object.hasOwn(TEXTS, browserLanguage || '') ? browserLanguage : 'fr';
const DAYS_AT_ONCE = 10;
const EMPTY = { patient_prenom: '', patient_nom: '', patient_telephone: '', motif: '' };
const CHOICE = 'rounded-2xl border border-input bg-card text-lg font-medium transition-colors hover:border-blush-deep hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Le service est éteint, la page est coupée ou le code n'existe pas : le patient n'a pas à savoir lequel. */
const isClosed = (error) => [404, 503].includes(error.status);

const Back = ({ texts, onClick }) => (
  <Button variant="ghost" className="-ml-3 min-h-11 text-lg text-muted-foreground" onClick={onClick}><ArrowLeft /> {texts.back}</Button>
);

function Days({ texts, language, days, onPick }) {
  const [shown, setShown] = useState(DAYS_AT_ONCE);
  if (!days.some(({ complet }) => !complet)) return <p className="text-lg">{texts.noDay}</p>;
  return (
    <section aria-labelledby="rdv-jours" className="space-y-3">
      <h2 id="rdv-jours" className="text-xl font-semibold">{texts.chooseDay}</h2>
      <ul className="space-y-2">
        {days.slice(0, shown).map(({ date, complet }) => (
          <li key={date}>
            <button
              type="button" disabled={complet} onClick={() => onPick(date)}
              className={cn(CHOICE, 'flex min-h-14 w-full items-center justify-between gap-3 px-5 py-2 text-left', complet && 'cursor-not-allowed border-transparent bg-secondary font-normal text-muted-foreground hover:border-transparent hover:bg-secondary')}
            >
              <span className="inline-block first-letter:uppercase">{showDay(date, language)}</span>
              {complet ? <span>{texts.full}</span> : <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />}
            </button>
          </li>
        ))}
      </ul>
      {days.length > shown && <Button variant="outline" className={BIG} onClick={() => setShown(shown + DAYS_AT_ONCE)}>{texts.moreDays}</Button>}
    </section>
  );
}

function Times({ code, day, texts, language, notice, onPick, onBack, onClosed }) {
  const [times, setTimes] = useState(null);
  const [hasFailed, setHasFailed] = useState(false);

  const load = useCallback(async () => {
    setHasFailed(false);
    try {
      setTimes((await ask('get_available_slots', { code, date: day })).slots.map(({ time }) => time));
    } catch (error) {
      if (isClosed(error)) onClosed();
      else setHasFailed(true);
    }
  }, [code, day, onClosed]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-5">
      <Back texts={texts} onClick={onBack} />
      <StepTitle>{texts.chooseTime}</StepTitle>
      <p className="text-xl first-letter:uppercase">{showDay(day, language)}</p>
      <Problem>{hasFailed ? texts.unreachable : notice && texts[notice]}</Problem>
      {hasFailed && <Button className={BIG} onClick={load}>{texts.retry}</Button>}
      {!times && !hasFailed && <Waiting texts={texts} />}
      {times?.length === 0 && <p role="status" className="text-lg">{texts.noTime}</p>}
      {times?.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {times.map((time) => (
            <li key={time}><button type="button" onClick={() => onPick(time)} className={cn(CHOICE, 'tabular min-h-14 w-full')}>{time}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Details({ code, page, day, time, person, onPerson, annulation, texts, language, onBooked, onTaken, onClosed, onBack }) {
  const [missing, setMissing] = useState(null); // identifiant du champ à remplir
  const [problem, setProblem] = useState(null); // clé de TEXTS
  const [isSending, setIsSending] = useState(false);
  const [token, setToken] = useState('');
  const [attempt, setAttempt] = useState(0);
  const refuseRobot = useCallback(() => { setToken(''); setProblem('robotFailed'); }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (isSending) return;
    const empty = FIELDS.find(({ id, pattern }) => !pattern.test(person[id].trim()));
    setMissing(empty?.id || null);
    setProblem(null);
    if (empty) {
      document.getElementById(empty.id).focus();
      return;
    }
    if (!token) {
      setProblem('robotWait');
      return;
    }
    setIsSending(true);
    try {
      const { appointment } = await ask('book_appointment', { code, date: day, heure_debut: time, ...person, annulation, captcha_token: token });
      if (!appointment?.debut) throw new Error('Réponse inattendue');
      onBooked(appointment);
    } catch (error) {
      if (error.status === 409) return onTaken();
      if (isClosed(error)) return onClosed();
      // Cloudflare n'accepte sa réponse qu'une fois : la vérification recommence.
      setToken('');
      setAttempt((count) => count + 1);
      setProblem({ 400: 'invalid', 403: 'robotFailed', 429: 'tooMany' }[error.status] || 'notSent');
      setIsSending(false);
    }
    return undefined;
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <Back texts={texts} onClick={onBack} />
      <StepTitle>{texts.you}</StepTitle>
      <p className="tabular rounded-2xl bg-secondary px-5 py-4 text-xl font-semibold first-letter:uppercase">{texts.at(showDay(day, language), time)}</p>
      {FIELDS.map(({ id, label, missing: sentence, pattern, ...field }) => (
        <div key={id}>
          <label htmlFor={id} className="mb-1.5 block text-lg font-medium">{texts[label]}</label>
          <Input
            id={id} {...field} value={person[id]} onChange={(event) => { onPerson({ ...person, [id]: event.target.value }); if (missing === id) setMissing(null); }}
            required aria-invalid={missing === id || undefined} aria-describedby={missing === id ? `${id}-note` : undefined} className="h-14 rounded-2xl px-5 text-lg"
          />
          {missing === id && <p id={`${id}-note`} role="alert" className="mt-1.5 font-medium text-red-700">{texts[sentence]}</p>}
        </div>
      ))}
      <div>
        <label htmlFor="motif" className="block text-lg font-medium">{texts.reason}</label>
        <p id="motif-note" className="mb-1.5 text-muted-foreground">{texts.reasonHint}</p>
        <Textarea
          // Un correcteur ou une saisie automatique du navigateur garderait ou enverrait ailleurs ce qui est écrit.
          id="motif" rows={2} maxLength={MAX_REASON} autoComplete="off" spellCheck={false} aria-describedby="motif-note"
          value={person.motif} onChange={(event) => onPerson({ ...person, motif: event.target.value })} className="resize-none rounded-2xl px-5 py-3 text-lg"
        />
      </div>
      <Captcha key={attempt} siteKey={page.cle_captcha} language={language} title={texts.robot} onToken={setToken} onFail={refuseRobot} />
      <div className="space-y-1.5 rounded-2xl bg-secondary px-5 py-4">
        <p>{texts.use}</p>
        <p className="text-muted-foreground">{(page.cabinet || page.medecin) && `${texts.responsible(page.cabinet || page.medecin)} `}{texts.others}</p>
        <a href="/confidentialite" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">{texts.privacy}</a>
      </div>
      <Problem>{problem && texts[problem]}</Problem>
      <Button type="submit" className={BIG} disabled={isSending} aria-busy={isSending}>
        {isSending && <Loader2 className="animate-spin" />} {isSending ? texts.sending : texts.confirm}
      </Button>
    </form>
  );
}

function Booked({ appointment, page, annulation, texts, language }) {
  const [isCopied, setIsCopied] = useState(false);
  const link = cancelAddress(window.location.origin, annulation);
  const file = useMemo(() => URL.createObjectURL(new Blob([calendarFile(appointment, {
    title: [texts.event, page.medecin].filter(Boolean).join(', '), place: page.cabinet, note: `${texts.toCancel} ${link}`,
  })], { type: 'text/calendar;charset=utf-8' })), [appointment, page, texts, link]);
  useEffect(() => () => URL.revokeObjectURL(file), [file]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setIsCopied(true);
    } catch {
      setIsCopied(false); // le lien reste à l'écran, à copier à la main
    }
  };

  return (
    <div className="space-y-6">
      <StepTitle>{texts.done}</StepTitle>
      <p className="rounded-2xl bg-secondary px-5 py-4 text-xl">
        <strong className="tabular block font-semibold first-letter:uppercase">{texts.at(showDay(appointment.date, language), appointment.heure_debut)}</strong>
        {[page.medecin, page.cabinet].filter(Boolean).map((name) => <span key={name} className="block text-lg text-muted-foreground">{name}</span>)}
      </p>
      <p className="text-lg">{texts.noEmail}</p>
      <Button asChild className={BIG}><a href={file} download="rendez-vous.ics"><CalendarPlus /> {texts.addToCalendar}</a></Button>
      <div className="space-y-3 border-t pt-5">
        <p id="rdv-annuler" className="text-lg">{texts.cancelHint}</p>
        <Input readOnly value={link} aria-label={texts.cancelLink} aria-describedby="rdv-annuler" onFocus={(event) => event.target.select()} className="h-12 rounded-2xl" />
        <Button variant="outline" className={BIG} onClick={copy}><Copy /> <span role="status">{isCopied ? texts.copied : texts.copy}</span></Button>
      </div>
    </div>
  );
}

/** Jour, heure, coordonnées, confirmation. Le serveur vérifie tout à nouveau : cet écran ne fait que proposer. */
function Booking({ code, texts, language }) {
  const [page, setPage] = useState(null); // { medecin, cabinet, accueil, cle_captcha, jours }
  const [problem, setProblem] = useState(null); // 'closed' ou 'unreachable'
  const [step, setStep] = useState({ name: 'day', isFirst: true }); // { name, day, time, notice }
  const [person, setPerson] = useState(EMPTY);
  const [appointment, setAppointment] = useState(null);
  // Le même pour toute la page : une demande dont la réponse s'est perdue n'est pas prise deux fois.
  const [annulation] = useState(newCancelCode);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      const answer = await ask('page', { code });
      if (!Array.isArray(answer?.jours)) throw new Error('Réponse inattendue');
      setPage(answer);
    } catch (error) {
      setProblem(isClosed(error) ? 'closed' : 'unreachable');
    }
  }, [code]);
  useEffect(() => { load(); }, [load]);
  const close = useCallback(() => setProblem('closed'), []);

  if (problem === 'closed') {
    return <div className="space-y-5"><StepTitle isFirst>{texts.closed}</StepTitle><p className="text-xl">{texts.call}</p><p className="text-lg text-muted-foreground">{texts.urgent}</p></div>;
  }
  if (problem) {
    return <div className="space-y-5"><StepTitle isFirst>{texts.title}</StepTitle><Problem>{texts[problem]}</Problem><Button className={BIG} onClick={load}>{texts.retry}</Button></div>;
  }
  if (!page) return <Waiting texts={texts} />;
  if (appointment) return <Booked appointment={appointment} page={page} annulation={annulation} texts={texts} language={language} />;

  const { name, day, time } = step;
  if (name === 'details') {
    return (
      <Details
        code={code} page={page} day={day} time={time} person={person} onPerson={setPerson} annulation={annulation} texts={texts} language={language}
        onBooked={setAppointment} onTaken={() => setStep({ name: 'time', day, notice: 'taken' })} onClosed={close} onBack={() => setStep({ name: 'time', day })}
      />
    );
  }
  if (name === 'time') {
    return (
      <Times
        code={code} day={day} texts={texts} language={language} notice={step.notice} onClosed={close}
        onPick={(chosen) => setStep({ name: 'details', day, time: chosen })}
        // Un jour a pu se remplir entre-temps.
        onBack={() => { setStep({ name: 'day' }); load(); }}
      />
    );
  }
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <StepTitle isFirst={step.isFirst}>{texts.title}</StepTitle>
        {page.medecin && <p className="text-xl">{texts.with(page.medecin)}</p>}
        {page.cabinet && <p className="text-lg text-muted-foreground">{page.cabinet}</p>}
      </div>
      {page.accueil && <p className="rounded-2xl bg-secondary px-5 py-4 text-lg [overflow-wrap:anywhere]">{page.accueil}</p>}
      <p className="text-lg text-muted-foreground">{texts.urgent}</p>
      <Days texts={texts} language={language} days={page.jours} onPick={(chosen) => setStep({ name: 'time', day: chosen })} />
    </div>
  );
}

/** Page publique du patient. Tout reste en mémoire : ni ses coordonnées, ni le lien d'annulation ne sont écrits dans l'appareil. */
export default function RendezVous() {
  const [language, setLanguage] = useState(START);
  const { isCancel, code } = bookingRoute(window.location.pathname);
  const texts = TEXTS[language];

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `${isCancel ? texts.cancelTitle : texts.title}, FluxMed`;
  }, [language, texts, isCancel]);

  return (
    <PatientPage language={language} onLanguage={setLanguage} texts={texts}>
      <main className="flex-1">
        {isCancel ? <CancelVisit texts={texts} language={language} /> : <Booking code={code} texts={texts} language={language} />}
      </main>
    </PatientPage>
  );
}
