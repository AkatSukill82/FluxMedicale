import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Send, Video } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { videoHost, videoLink } from '@/lib/videoLink';
import { cn } from '@/lib/utils';
import BirthDate, { isoDate, NO_DATE } from '@/questionnaire/BirthDate';
import PatientPage, { Problem } from '@/questionnaire/PatientPage';
import { callServer, newReference } from '@/questionnaire/send';
import { useIdle } from '@/questionnaire/useIdle';
import { showDay } from '@/rendezvous/calendar';
import { forgetLink, keepLink, keptLink, takeLink } from './path';
import { TEXTS } from './texts';

const browserLanguage = navigator.language?.slice(0, 2).toLowerCase();
const START = Object.hasOwn(TEXTS, browserLanguage || '') ? browserLanguage : 'fr';
const LOCALES = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' };
const EVERY = 60_000;
const MAX = 1000;
const BIG = 'h-auto min-h-14 w-full whitespace-normal rounded-2xl py-3 text-lg';

const ask = (body) => callServer(body, 'patientChat');
/** Clé de TEXTS qui explique ce refus. */
const reasonOf = ({ status }) => ({ 403: 'refused', 503: 'closed', 429: 'tooMany' }[status] || 'unreachable');

const Privacy = ({ texts }) => <a href="/confidentialite" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">{texts.privacy}</a>;

function Door({ code, language, texts, onOpen }) {
  const [date, setDate] = useState(NO_DATE);
  const [problem, setProblem] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const field = useRef(null);

  const submit = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    const birthDate = isoDate(date);
    setProblem(birthDate ? null : 'dateMissing');
    if (!birthDate) { field.current.focus(); return; }
    setIsBusy(true);
    try {
      onOpen(birthDate, await ask({ action: 'open', code, birth_date: birthDate, language }));
    } catch (error) {
      setProblem(reasonOf(error));
      setIsBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate autoComplete="off" className="space-y-7">
      <div>
        <h1 className="text-3xl font-semibold">{texts.title}</h1>
        <p className="mt-2 text-xl text-muted-foreground">{code ? texts.intro : texts.noLink}</p>
      </div>
      {code && (
        <>
          <Problem>{problem && texts[problem]}</Problem>
          <BirthDate ref={field} texts={texts} value={date} onChange={setDate} />
          <p className="text-lg text-muted-foreground">{texts.child}</p>
          <Button type="submit" className="h-16 w-full rounded-2xl text-xl" disabled={isBusy} aria-busy={isBusy}>{isBusy && <Loader2 className="animate-spin" />} {texts.open}</Button>
        </>
      )}
      <p className="text-lg">{texts.urgent}</p>
      <div className="text-muted-foreground">
        <p>{texts.before} {texts.others}</p>
        <Privacy texts={texts} />
      </div>
    </form>
  );
}

function Visits({ visits, language, texts }) {
  return visits.map(({ date, time, link }) => (
    <section key={`${date}${time}`} aria-label={texts.video} className="space-y-3 rounded-2xl bg-sky-50 p-5 text-sky-950">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Video className="h-5 w-5 shrink-0" /> {texts.video}</h2>
      <p className="tabular text-xl first-letter:uppercase">{texts.at(showDay(date, language), time)}</p>
      {videoLink(link) ? (
        <>
          <Button asChild className={BIG}><a href={videoLink(link)} target="_blank" rel="noopener noreferrer">{texts.join}</a></Button>
          <p>{texts.site(videoHost(link))}</p>
        </>
      ) : <p>{texts.sameDay}</p>}
    </section>
  ));
}

function Bubble({ message, language, texts }) {
  const isMine = message.from === 'patient';
  const when = new Intl.DateTimeFormat(LOCALES[language], { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(message.sent_at));
  return (
    <li className={cn('w-fit max-w-[85%] rounded-2xl px-4 py-3', isMine ? 'ml-auto bg-primary text-primary-foreground' : 'bg-secondary')}>
      <p className="whitespace-pre-wrap text-lg [overflow-wrap:anywhere]">{message.text}</p>
      <p className={cn('mt-1 text-sm', isMine ? 'opacity-80' : 'text-muted-foreground')}>{isMine ? texts.you : message.name}, {when}</p>
    </li>
  );
}

function Writer({ code, birthDate, language, texts, onSent }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const reference = useRef(newReference());
  const field = useRef(null);

  const submit = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    setProblem(text.trim() ? null : 'empty');
    if (!text.trim()) { field.current.focus(); return; }
    setIsBusy(true);
    try {
      await ask({ action: 'send', code, birth_date: birthDate, text, ref: reference.current, language });
      reference.current = newReference();
      setText('');
      onSent();
    } catch (error) {
      const reason = reasonOf(error);
      setProblem(reason === 'unreachable' ? 'notSent' : reason);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label htmlFor="m-text" className="block text-xl font-medium">{texts.write}</label>
      <Textarea ref={field} id="m-text" rows={4} maxLength={MAX} value={text} onChange={(event) => setText(event.target.value)} className="rounded-2xl text-lg" />
      {text.length > MAX - 200 && <p className="text-muted-foreground">{texts.left(MAX - text.length)}</p>}
      <Problem>{problem && texts[problem]}</Problem>
      <Button type="submit" className={BIG} disabled={isBusy} aria-busy={isBusy}>{isBusy ? <Loader2 className="animate-spin" /> : <Send />} {isBusy ? texts.sending : texts.send}</Button>
    </form>
  );
}

function Conversation({ code, birthDate, first, language, texts, onRefused }) {
  const [page, setPage] = useState(first);
  const [problem, setProblem] = useState(null);
  const [kept, setKept] = useState(() => (keptLink() === code ? 'kept' : null));
  const end = useRef(null);

  const load = useCallback(async () => {
    try {
      setPage(await ask({ action: 'open', code, birth_date: birthDate }));
      setProblem(null);
    } catch (error) {
      if (error.status === 403 || error.status === 503) onRefused();
      else setProblem('unreachable');
    }
  }, [code, birthDate, onRefused]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) load(); }, EVERY);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [page.messages.length]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">{texts.title}</h1>
        <p className="mt-1 text-xl text-muted-foreground" translate="no">{[page.doctor, page.practice].filter(Boolean).join(', ')}</p>
      </div>
      {kept === 'kept' ? <p role="status" className="text-muted-foreground">{texts.kept}</p> : (
        <section className="space-y-3 rounded-2xl bg-secondary p-5">
          <p className="text-lg">{kept ? texts[kept] : texts.back}</p>
          <Button variant="outline" className={BIG} onClick={() => setKept(keepLink(code) ? 'kept' : 'notKept')}>{texts.keep}</Button>
        </section>
      )}
      <Visits visits={page.visits} language={language} texts={texts} />
      {page.messages.length ? (
        <ul aria-live="polite" className="space-y-3">{page.messages.map((message) => <Bubble key={message.id} message={message} language={language} texts={texts} />)}</ul>
      ) : <p className="text-lg text-muted-foreground">{texts.none}</p>}
      <span ref={end} />
      <Problem>{problem && texts[problem]}</Problem>
      <Writer code={code} birthDate={birthDate} language={language} texts={texts} onSent={load} />
      <p className="rounded-2xl bg-orange-50 px-5 py-4 text-lg text-orange-950"><strong className="font-semibold">{texts.urgent}</strong> {texts.slow} {texts.notVisit}</p>
      <div className="space-y-2 text-muted-foreground">
        {kept === 'kept' && <Button variant="outline" className={BIG} onClick={() => { forgetLink(); setKept(null); }}>{texts.forget}</Button>}
        {texts.use.map((line) => <p key={line}>{line}</p>)}
        <p>{page.practice && texts.responsible(page.practice)} {texts.others}</p>
        <Privacy texts={texts} />
      </div>
    </div>
  );
}

/** Page du patient, sur son téléphone. La date de naissance reste en mémoire ; après cinq minutes sans y toucher, elle est redemandée. */
export default function Messages() {
  const [language, setLanguage] = useState(START);
  const [code, setCode] = useState(takeLink);
  const [opened, setOpened] = useState(null); // { birthDate, page }
  const texts = TEXTS[language];
  const close = useCallback(() => { setOpened(null); window.scrollTo(0, 0); }, []);
  useIdle(close);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `${texts.title}, FluxMed`;
  }, [language, texts]);
  // Un nouveau lien touché pendant que la page est ouverte ne la recharge pas.
  useEffect(() => {
    const change = () => { if (window.location.hash.length < 2) return; setOpened(null); setCode(takeLink()); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  return (
    <PatientPage language={language} onLanguage={setLanguage} texts={texts}>
      <main className="flex-1">
        {opened
          ? <Conversation code={code} birthDate={opened.birthDate} first={opened.page} language={language} texts={texts} onRefused={close} />
          : <Door key={code} code={code} language={language} texts={texts} onOpen={(birthDate, page) => { setOpened({ birthDate, page }); window.scrollTo(0, 0); }} />}
      </main>
    </PatientPage>
  );
}
