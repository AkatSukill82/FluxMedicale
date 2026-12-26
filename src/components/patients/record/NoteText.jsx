import React, { useMemo } from 'react';
import { CalendarClock, Check, ClipboardList, FileCheck, HeartPulse, Microscope, Minus, Pill, ReceiptText, Send } from 'lucide-react';
import { cn } from '@/lib/utils';
import { COLON } from '@/i18n/language';
import { answerOf, readNote } from './readNote';

/** Un dessin pour les parties que la consultation écrit elle-même, dans les trois langues. */
const PARTS = [
  [/^(Médicaments prescrits|Voorgeschreven geneesmiddelen|Prescribed medicines)/, Pill],
  [/^(Suivi|Opvolging|Follow-up)/, CalendarClock],
  [/^(Examens complémentaires|Aanvullende onderzoeken|Additional tests)/, Microscope],
  [/^(Certificat|Attest)/, FileCheck],
  [/^(Renvoi|Verwijzing|Referral)/, Send],
  [/^(Prestations|Te factureren|Services to bill)/, ReceiptText],
  [/^(Antécédents|Relevante|Relevant)/, HeartPulse],
];
const partIcon = (title) => PARTS.find(([start]) => start.test(title))?.[1] || ClipboardList;

/** Les éléments de même genre qui se suivent se montrent ensemble : l'ordre du médecin reste. */
const viewOf = (item) => (item.type === 'fact' && answerOf(item.value) ? 'answer' : item.type);
const groupsOf = (items) => items.reduce((groups, item) => {
  const view = viewOf(item);
  if (groups.at(-1)?.view === view) groups.at(-1).items.push(item);
  else groups.push({ view, items: [item] });
  return groups;
}, []);

function Answer({ label, value }) {
  const isYes = answerOf(value) === 'yes';
  const Icon = isYes ? Check : Minus;
  return (
    <li className={cn('flex items-center gap-1.5 rounded-full py-1 pl-2 pr-3', isYes ? 'bg-purple-100 font-semibold' : 'bg-secondary text-muted-foreground')}>
      <Icon aria-hidden="true" className="h-4 w-4" /><span translate="no" className="min-w-0 break-words">{label}{COLON}{value}</span>
    </li>
  );
}

function Medicine({ text }) {
  const [, name, rest] = /^(.+?), (.+)$/.exec(text) || [null, text, ''];
  return (
    <li className="flex items-start gap-2.5 rounded-lg bg-green-50 px-3 py-2">
      <Pill aria-hidden="true" className="mt-0.5 h-4 w-4 text-green-700" />
      <span className="min-w-0 break-words"><span translate="no" className="font-semibold">{name}</span>{rest && <span translate="no" className="text-muted-foreground">, {rest}</span>}</span>
    </li>
  );
}

function Group({ view, items, isMedicine }) {
  if (view === 'answer') return <ul className="flex flex-wrap gap-1.5">{items.map((item, index) => <Answer key={index} {...item} />)}</ul>;
  if (view === 'fact') {
    return (
      <dl className="grid gap-x-8 [@container(min-width:34rem)]:grid-cols-2">
        {items.map(({ label, value }, index) => (
          <div key={index} className={cn('flex flex-wrap justify-between gap-x-4 border-b border-dashed py-1.5', value.length > 34 && '[@container(min-width:34rem)]:col-span-2')}>
            <dt translate="no" className="text-muted-foreground">{label}</dt><dd translate="no" className="min-w-0 break-words font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    );
  }
  if (view === 'point' && isMedicine) return <ul className="grid gap-1.5">{items.map((item, index) => <Medicine key={index} {...item} />)}</ul>;
  if (view === 'point') {
    return (
      <ul className="space-y-1.5">
        {items.map((item, index) => (
          <li key={index} className="flex max-w-[75ch] gap-2.5"><span aria-hidden="true" className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full bg-purple-400" /><span translate="no" className="min-w-0 break-words">{item.text}</span></li>
        ))}
      </ul>
    );
  }
  return items.map((item, index) => <p key={index} translate="no" className="max-w-[75ch] break-words">{item.text}</p>);
}

/** Un texte écrit par un médecin, mis en forme sans changer un mot. Il ne se traduit pas : `translate="no"` se met sur chaque élément qui porte du texte. */
export default function NoteText({ text }) {
  const sections = useMemo(() => readNote(text), [text]);
  return (
    <div className="space-y-4 [container-type:inline-size]">
      {sections.map(({ title, items }, index) => {
        const Icon = title && partIcon(title);
        return (
          <section key={index} className="space-y-2">
            {title && <h4 translate="no" className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><Icon aria-hidden="true" className="h-4 w-4" />{title}</h4>}
            {groupsOf(items).map((group, at) => <Group key={at} {...group} isMedicine={Icon === Pill} />)}
          </section>
        );
      })}
    </div>
  );
}
