import React, { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { tr } from '@/i18n/translate';
import { usePractice } from '../../cabinet/usePractice';
import { useI18n } from '../../i18n/i18nContext';
import { formatDate } from '../../prescriptions/drugSafety';
import { getDoctorLabel } from '../../prescriptions/prescriptionService';
import PregnancySection from '../../pregnancy/PregnancySection';
import AllergyPill from '../AllergyPill';
import { askRecord, excerptOf } from './askRecord';
import { kindOf } from './entries';
import { HistorySection, TreatmentSection, VaccinesSection } from './FactSections';
import { LookIcon, LOOKS } from './look';

const SHOWN = 4;
const LONG = 600;
const DATE_FORMS = { day: 'd MMMM yyyy', month: 'MMMM yyyy', year: 'yyyy', yearly: 'd MMMM' };
/** « 1998-12 » n'est pas une date complète : le premier jour suffit pour l'écrire. */
const written = ({ kind, start }) => formatDate({ day: start, month: `${start}-01`, year: `${start}-01-01`, yearly: `2024${start}` }[kind], DATE_FORMS[kind]);

function Source({ entry, words, isFull, currentUser, onOpen }) {
  const { t } = useI18n();
  const { nameOf } = usePractice();
  const excerpt = !isFull && (excerptOf(entry, words) || (entry.fields[0] && { label: entry.fields[0][0], text: entry.fields[0][1].slice(0, 150) }));
  const fields = isFull ? entry.fields.map(([name, text]) => ({ label: name, text: text.length > LONG ? `${text.slice(0, LONG)}…` : text })) : [excerpt].filter(Boolean);
  return (
    <li className="space-y-1.5 rounded-2xl border bg-card p-3">
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        <LookIcon look={entry.kind} className="h-7 w-7" />
        <span className={cn('font-medium', LOOKS[entry.kind].ink)}>{kindOf(entry.kind).label}</span><span className="tabular">{formatDate(entry.day, 'd MMMM yyyy')}{entry.author && `, ${getDoctorLabel(entry.author, currentUser, nameOf)}`}</span>
      </p>
      {entry.kind !== 'ordonnance' && <p translate="no" className="break-words font-semibold">{entry.title || t('consultation.general')}</p>}
      {fields.map(({ label: name, text }) => (
        <div key={name} className="text-sm"><p className="text-muted-foreground">{name}</p><p translate="no" className="whitespace-pre-wrap break-words">{text}</p></div>
      ))}
      <Button size="sm" variant="outline" onClick={() => onOpen(entry.id)}>Ouvrir</Button>
    </li>
  );
}

function Sources({ entries, ...props }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? entries : entries.slice(0, SHOWN);
  return (
    <>
      <ul className="space-y-2">{visible.map((entry) => <Source key={entry.id} entry={entry} isFull={entries.length <= 2} {...props} />)}</ul>
      {visible.length < entries.length && <Button size="sm" variant="ghost" onClick={() => setShowAll(true)}>Voir les {entries.length} fiches</Button>}
    </>
  );
}

function sentenceOf(answer) {
  const { type, entries = [], date, isFirst, isLatest } = answer;
  if (type === 'refus') return 'Je ne conseille pas de traitement et je ne pose pas de diagnostic. Je peux retrouver ce qui est déjà noté ou prescrit.';
  if (type === 'vide') return 'Donnez-moi une date, un mot ou un médicament.';
  if (type === 'dernier') return entries.length ? 'Voici la fiche la plus récente.' : "Il n'y a pas de fiche de ce genre dans ce dossier.";
  if (type === 'date') {
    if (entries.length === 0) return date.kind === 'day' || date.kind === 'yearly' ? `Rien n'est noté le ${written(date)} dans ce dossier.` : `Rien n'est noté en ${written(date)} dans ce dossier.`;
    return date.kind === 'day' || date.kind === 'yearly' ? `Voici ce qui est noté le ${written(date)}.` : `Voici ce qui est noté en ${written(date)}.`;
  }
  if (entries.length === 0) return "Je n'ai rien trouvé avec ces mots. Essayez un autre mot, ou une date.";
  if (isFirst) return 'Voici où cela apparaît, la fiche la plus ancienne d’abord.';
  if (isLatest) return 'Voici la fiche la plus récente qui en parle.';
  return entries.length === 1 ? 'Une fiche en parle.' : `${entries.length} fiches en parlent.`;
}

function Answer({ answer, patient, currentUser, allergyInfo, safetyData, onOpen, onOpenMeasure }) {
  if (answer.type === 'faits') {
    if (answer.fact === 'allergies') return <AllergyPill info={allergyInfo} />;
    if (answer.fact === 'grossesse') return <div className="rounded-xl border"><PregnancySection patient={patient} isAsked /></div>;
    const Fact = { traitement: TreatmentSection, vaccins: VaccinesSection }[answer.fact] || HistorySection;
    return <div className="rounded-xl border"><Fact patient={patient} patientId={patient.id} safetyData={safetyData} /></div>;
  }
  if (answer.type === 'mesure') {
    const { name, values, onShow } = answer.measure;
    return (
      <div className="space-y-2">
        <p><span className="font-semibold">{name}</span></p>
        <ul className="tabular space-y-0.5">
          {values.slice(0, 3).map(({ id, text, date }) => <li key={id}><span translate="no" className="font-semibold">{text}</span> <span className="text-muted-foreground">{formatDate(date, 'd MMMM yyyy')}</span></li>)}
        </ul>
        <Button size="sm" variant="outline" onClick={() => onOpenMeasure(onShow)}>Voir la courbe</Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p>{sentenceOf(answer)}</p>
      {answer.entries?.length > 0 && <Sources entries={answer.entries} words={answer.words} currentUser={currentUser} onOpen={onOpen} />}
      {answer.near?.length > 0 && <><p className="text-sm text-muted-foreground">Les dates les plus proches</p><Sources entries={answer.near} currentUser={currentUser} onOpen={onOpen} /></>}
    </div>
  );
}

/**
 * Assistant du dossier ouvert. Il cherche dans ce qui est écrit, sur l'appareil : rien ne part vers une IA.
 *
 * @param {object} record  résultat de useRecord
 * @param {{ name: string, values: { id, text, date }[], onShow: object }[]} measures  mesures et analyses, avec ce qui les montre en grand
 * @param {object[]} talk  questions et réponses, gardées tant que le dossier est ouvert
 */
export default function RecordAssistant({ record, measures, talk, onTalk, onClose, onAskAi, ...facts }) {
  const [question, setQuestion] = useState('');
  const input = useRef(null);
  const end = useRef(null);
  useEffect(() => { if (window.matchMedia('(pointer: fine)').matches) input.current?.focus(); }, []);
  useEffect(() => { if (talk.length > 0) end.current?.scrollIntoView({ block: 'nearest' }); }, [talk]);

  // Une réponse tirée d'un dossier lu à moitié serait fausse.
  const isReading = record.isLoading || record.late.length > 0;
  const askNow = (text) => {
    if (!text.trim() || isReading) return;
    onTalk([...talk, { id: talk.length, question: text.trim(), answer: askRecord(text, record.entries, measures) }]);
    setQuestion('');
  };
  const lastVisit = record.entries.find((entry) => entry.kind === 'consultation');
  const examples = [
    lastVisit && `Qu'ai-je noté le ${formatDate(lastVisit.day, 'd MMMM yyyy')} ?`, 'Dernière prise de sang', 'Quel est son traitement ?',
  ].filter(Boolean);

  return (
    <section aria-label="Assistant du dossier" className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Assistant</h2>
          <p className="text-sm text-muted-foreground">Je cherche dans ce dossier. Rien ne part vers une IA, et je ne donne pas d&apos;avis médical.</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Fermer l'assistant" onClick={onClose}><X /></Button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 pane:overflow-y-auto">
        {talk.map(({ id, question: asked, answer }) => (
          <div key={id} className="space-y-2">
            <p translate="no" className="ml-auto w-fit max-w-[85%] break-words rounded-2xl rounded-tr-sm bg-primary px-4 py-2 text-primary-foreground">{asked}</p>
            <Answer answer={answer} {...facts} />
          </div>
        ))}
        {record.unread.length > 0 && <p role="alert" className="text-sm text-orange-900">Une partie du dossier n&apos;a pas pu être lue : la réponse peut être incomplète.</p>}
        {talk.length === 0 && (
          <ul className="space-y-1.5">
            {examples.map((text) => <li key={text}><Button variant="secondary" className="h-auto min-h-11 whitespace-normal text-left" onClick={() => askNow(tr(text))}>{text}</Button></li>)}
          </ul>
        )}
        <div ref={end} />
      </div>
      <form className="flex shrink-0 gap-2" onSubmit={(event) => { event.preventDefault(); askNow(question); }}>
        <Input ref={input} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Une date, un mot, un médicament" aria-label="Question sur ce dossier" className="flex-1" />
        <Button type="submit" size="icon" aria-label="Demander" disabled={!question.trim() || isReading}><Send /></Button>
      </form>
      {onAskAi && <Button variant="ghost" size="sm" className="shrink-0 self-start text-muted-foreground" onClick={onAskAi}>Un tarif ou l&apos;usage de FluxMed : demander à l&apos;IA</Button>}
    </section>
  );
}
