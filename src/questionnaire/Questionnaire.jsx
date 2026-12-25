import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Logo from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LANGUAGES, QUESTIONNAIRES } from '@/data/questionnaires';
import { LANG } from '@/i18n/language';
import { storedToken } from '@/lib/app-params';
import { cn } from '@/lib/utils';
import Questions, { Problem } from './Questions';
import { callServer, newReference } from './send';
import { TEXTS } from './texts';
import { useIdle } from './useIdle';

/** Langue de la tablette au départ, et après chaque patient. Le patient en choisit une autre d'un geste. */
const START = TEXTS[LANG] ? LANG : 'fr';
const THANKS_MS = 60_000;
const BIG = 'h-16 w-full rounded-2xl text-xl';

const isRealDate = (date) => {
  const time = Date.parse(`${date}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date && time < Date.now();
};

function CodeForm({ texts, onOpen, onSignedIn }) {
  const [code, setCode] = useState('');
  const [date, setDate] = useState({ day: '', month: '', year: '' });
  const [problem, setProblem] = useState(null); // clé de TEXTS
  const [isBusy, setIsBusy] = useState(false);
  const codeField = useRef(null);
  const dayField = useRef(null);

  const submit = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    if (storedToken()) return onSignedIn();
    const birthDate = `${date.year}-${date.month.padStart(2, '0')}-${date.day.padStart(2, '0')}`;
    const missing = code.length < 8 ? 'codeMissing' : isRealDate(birthDate) ? null : 'dateMissing';
    setProblem(missing);
    if (missing) return (missing === 'codeMissing' ? codeField : dayField).current.focus();
    setIsBusy(true);
    try {
      const { kind, practice } = await callServer({ action: 'open', code, birth_date: birthDate });
      if (!QUESTIONNAIRES[kind]) throw new Error('Réponse inattendue');
      return onOpen({ code, birthDate, kind, practice, ref: newReference() });
    } catch (error) {
      setIsBusy(false);
      return setProblem(error.status === 403 ? 'refused' : error.status ? 'unavailable' : 'unreachable');
    }
  };

  const digits = (length) => ({ inputMode: 'numeric', autoComplete: 'off', maxLength: length, className: 'tabular h-16 rounded-2xl text-center text-2xl font-semibold' });
  return (
    <form onSubmit={submit} noValidate autoComplete="off" className="space-y-7">
      <div>
        <h1 className="text-3xl font-semibold">{texts.title}</h1>
        <p className="mt-2 text-xl text-muted-foreground">{texts.intro}</p>
      </div>
      <Problem>{problem && texts[problem]}</Problem>
      <div>
        <label htmlFor="q-code" className="mb-2 block text-xl font-medium">{texts.code}</label>
        <Input
          ref={codeField} id="q-code" {...digits(9)} value={code.replace(/^(\d{4})(\d)/, '$1 $2')}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
          className="tabular h-16 rounded-2xl text-center text-3xl font-semibold tracking-[0.2em]"
        />
      </div>
      <fieldset>
        <legend className="mb-2 text-xl font-medium">{texts.birthDate}</legend>
        <div className="grid grid-cols-[1fr_1fr_1.5fr] gap-3">
          {[['day', 2], ['month', 2], ['year', 4]].map(([part, length]) => (
            <label key={part} className="text-lg text-muted-foreground">
              {texts[part]}
              <Input
                ref={part === 'day' ? dayField : undefined} {...digits(length)} value={date[part]}
                onChange={(event) => setDate((current) => ({ ...current, [part]: event.target.value.replace(/\D/g, '').slice(0, length) }))}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" className={BIG} disabled={isBusy} aria-busy={isBusy}>{isBusy && <Loader2 className="animate-spin" />} {texts.start}</Button>
    </form>
  );
}

/** Un patient ne doit jamais pouvoir revenir d'ici vers les dossiers. */
function SignedIn({ texts }) {
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  const signOut = async () => {
    setIsBusy(true);
    setHasFailed(false);
    try {
      // Le seul moment où cette page charge du code de l'application.
      const [{ purgeLocalData }, { base44 }, { closeSeance }] = await Promise.all([import('@/lib/sessionPurge'), import('@/api/base44Client'), import('@/lib/access')]);
      await Promise.all([closeSeance(base44.functions.invoke), purgeLocalData()]);
      base44.auth.logout(window.location.origin + window.location.pathname);
    } catch {
      setIsBusy(false);
      setHasFailed(true);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">{texts.signedInTitle}</h1>
      <p className="text-xl">{texts.signedIn}</p>
      <Problem>{hasFailed && texts.signOutFailed}</Problem>
      <Button className={cn(BIG, 'h-auto min-h-16 whitespace-normal py-3')} onClick={signOut} disabled={isBusy} aria-busy={isBusy}>
        {isBusy && <Loader2 className="animate-spin" />} {texts.signOut}
      </Button>
    </div>
  );
}

function Thanks({ texts, onNext }) {
  useEffect(() => {
    const timer = setTimeout(onNext, THANKS_MS);
    return () => clearTimeout(timer);
  }, [onNext]);
  return (
    <div role="status" className="space-y-5 py-10 text-center sm:py-20">
      <h1 className="text-balance text-3xl font-semibold sm:text-4xl">{texts.thanks}</h1>
      <p className="text-xl text-muted-foreground">{texts.sent}</p>
      <Button variant="ghost" className="min-h-12 text-lg text-muted-foreground" onClick={onNext}>{texts.next}</Button>
    </div>
  );
}

/**
 * Page donnée au patient sur une tablette du cabinet. Tout reste en mémoire : ni le code, ni la
 * date, ni les réponses ne sont écrits dans l'appareil, et tout disparaît d'un patient à l'autre.
 */
export default function Questionnaire() {
  const [language, setLanguage] = useState(START);
  const [visit, setVisit] = useState({ number: 0, step: 'code' });
  const [isSignedIn, setIsSignedIn] = useState(() => Boolean(storedToken()));
  const texts = TEXTS[language];

  const restart = useCallback(() => {
    setLanguage(START);
    setVisit(({ number }) => ({ number: number + 1, step: 'code' }));
    window.scrollTo(0, 0);
  }, []);
  const isAlmostIdle = useIdle(restart);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `${texts.title}, FluxMed`;
  }, [language, texts]);

  // Tirer la page vers le bas la rechargerait, et les réponses seraient perdues.
  useEffect(() => { document.documentElement.style.overscrollBehavior = 'none'; }, []);

  // Une session peut s'ouvrir dans un autre onglet pendant que la page attend.
  useEffect(() => {
    const check = () => setIsSignedIn(Boolean(storedToken()));
    window.addEventListener('storage', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('storage', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  const goTo = (step, session) => {
    setVisit(({ number }) => ({ number, step, session }));
    window.scrollTo(0, 0);
  };

  const screen = () => {
    if (isSignedIn) return <SignedIn texts={texts} />;
    if (visit.step === 'questions') return <Questions session={visit.session} language={language} texts={texts} onSent={() => goTo('done')} />;
    if (visit.step === 'done') return <Thanks texts={texts} onNext={restart} />;
    return <CodeForm texts={texts} onOpen={(session) => goTo('questions', session)} onSignedIn={() => setIsSignedIn(true)} />;
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5 pb-6 pt-4 [padding-bottom:max(1.5rem,env(safe-area-inset-bottom))] [padding-top:max(1rem,env(safe-area-inset-top))] sm:px-8">
      <header className="mb-7 flex items-center justify-between gap-3 sm:mb-10">
        <Logo className="h-11 w-11 shrink-0" />
        <div role="group" aria-label={texts.language} className="flex rounded-full bg-secondary p-1">
          {LANGUAGES.map(({ id, name }) => (
            <button
              key={id} type="button" lang={id} aria-pressed={language === id} onClick={() => setLanguage(id)}
              className={cn('min-h-11 rounded-full px-3 font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5 sm:text-lg', language === id && 'bg-card text-foreground shadow-md')}
            >{name}</button>
          ))}
        </div>
      </header>
      <main key={visit.number} className="flex-1">{screen()}</main>
      <p className="mt-10 text-muted-foreground">{texts.demo}</p>
      {visit.step === 'questions' && !isSignedIn && isAlmostIdle && (
        <p role="alert" className="fixed inset-x-4 bottom-4 mx-auto max-w-xl rounded-2xl bg-primary px-6 py-5 text-center text-xl font-medium text-primary-foreground shadow-xl">{texts.still}</p>
      )}
    </div>
  );
}
