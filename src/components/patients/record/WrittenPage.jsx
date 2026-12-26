import React, { useMemo } from 'react';
import { CalendarDays, FileText, Hash, Info, PenLine, Syringe, Timer, UserRound } from 'lucide-react';
import { sanitizeRichText } from '@/lib/sanitizeHtml';
import { cn } from '@/lib/utils';
import { useI18n } from '../../i18n/i18nContext';

/** Libellés écrits dans la langue du jour où le document a été créé. */
const PATIENT = /^pati[eë]nt$/i;
const SIGNATURE = /^(médecin|arts|doctor|n° inami|inami|riziv|nihdi)/i;
const EMPTY = /^(non renseigné|niet ingevuld|not provided|n\/a)$/i;
const ICONS = [[/^vaccin/i, Syringe], [/^(lot|batch|partij)/i, Hash], [/^(date|datum|premier|dernier|eerste|laatste|first|last)/i, CalendarDays], [/^(durée|duur|duration|validité)/i, Timer]];
const iconOf = (label) => ICONS.find(([start]) => start.test(label))?.[1] || Info;

/** « <p><strong>Vaccin :</strong> Zona</p> » : un titre et sa valeur, sans autre mise en forme. */
function factOf(node) {
  if (node.nodeName !== 'P' || node.children.length !== 1 || !/^(STRONG|B)$/.test(node.firstElementChild.nodeName)) return null;
  const name = node.firstElementChild.textContent.trim();
  const [, label] = /^(.{1,40}?)\s?:$/.exec(name) || [];
  const text = node.textContent.trim();
  return label && text.startsWith(name) && text.length > name.length ? { label, value: text.slice(name.length).trim() } : null;
}

/** Un document déjà nettoyé, en morceaux dans l'ordre : { title }, { facts } ou { html }. */
function readPage(html) {
  const parts = [];
  for (const node of new DOMParser().parseFromString(html, 'text/html').body.childNodes) {
    if (!node.textContent.trim() && !node.querySelector?.('img')) continue;
    const last = parts.at(-1);
    const fact = node.nodeType === Node.ELEMENT_NODE ? factOf(node) : null;
    if (fact) { if (last?.facts) last.facts.push(fact); else parts.push({ facts: [fact] }); }
    else if (parts.length === 0 && /^H[1-3]$/.test(node.nodeName) && node.children.length === 0) parts.push({ title: node.textContent.trim() });
    else {
      const holder = document.createElement('div');
      holder.append(node.cloneNode(true));
      if (last?.html) last.html += holder.innerHTML; else parts.push({ html: holder.innerHTML });
    }
  }
  return parts.map((part) => (part.html ? { html: sanitizeRichText(part.html) } : part));
}

const PROSE = 'overflow-x-auto break-words [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_p]:mb-2 [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:grid [&_ol]:gap-2 [&_ol]:[counter-reset:item] [&_ol>li]:relative [&_ol>li]:rounded-lg [&_ol>li]:bg-yellow-50 [&_ol>li]:py-2.5 [&_ol>li]:pl-12 [&_ol>li]:pr-4 [&_ol>li]:[counter-increment:item] [&_ol>li]:before:absolute [&_ol>li]:before:left-4 [&_ol>li]:before:font-semibold [&_ol>li]:before:text-yellow-700 [&_ol>li]:before:content-[counter(item)]';

function Fact({ label, value }) {
  const Icon = iconOf(label);
  const isMissing = EMPTY.test(value);
  return (
    <div className={cn('rounded-xl p-3.5', isMissing ? 'border border-dashed' : 'bg-yellow-50')}>
      <dt translate="no" className="flex items-center gap-1.5 text-sm text-muted-foreground"><Icon aria-hidden="true" className="h-4 w-4 text-yellow-700" />{label}</dt>
      <dd translate="no" className={cn('tabular mt-0.5 break-words', isMissing ? 'text-muted-foreground' : 'text-xl font-semibold')}>{value}</dd>
    </div>
  );
}

/** Un certificat ou une attestation écrits par l'app : le titre et le patient en haut, l'essentiel en grand, qui signe en bas. */
export default function WrittenPage({ document }) {
  const { t } = useI18n();
  const parts = useMemo(() => readPage(sanitizeRichText(document.content_html)), [document.content_html]);
  const title = parts[0]?.title;
  const patient = parts.flatMap((part) => part.facts || []).find(({ label }) => PATIENT.test(label));
  const lastFacts = parts.at(-1)?.facts || [];
  const signature = lastFacts.filter(({ label }) => SIGNATURE.test(label));
  const isElsewhere = (fact) => (title && fact === patient) || signature.includes(fact);
  const Icon = parts.some((part) => part.facts?.some(({ label }) => /^vaccin/i.test(label))) ? Syringe : FileText;

  return (
    <div className="mx-auto w-full max-w-3xl overflow-hidden rounded-xl bg-card shadow-md">
      {title && (
        <div className="flex items-center gap-4 bg-gradient-to-r from-yellow-200 to-yellow-100 p-5 xl:px-7">
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-card text-yellow-700"><Icon className="h-6 w-6" /></span>
          <div className="min-w-0">
            <h3 translate="no" className="break-words text-xl font-semibold">{title}</h3>
            {patient && <p className="mt-0.5 flex items-center gap-1.5"><UserRound aria-hidden="true" className="h-4 w-4" /><span translate="no" className="sr-only">{patient.label} : </span><span translate="no" className="min-w-0 break-words">{patient.value}</span></p>}
          </div>
        </div>
      )}
      <div className="space-y-5 p-5 empty:hidden xl:p-7">
        {parts.map((part, index) => {
          if (part.html) return <div key={index} translate="no" className={PROSE} dangerouslySetInnerHTML={{ __html: part.html }} />;
          const facts = part.facts?.filter((fact) => !isElsewhere(fact)) || [];
          return facts.length > 0 && <dl key={index} className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-2.5">{facts.map((fact, at) => <Fact key={at} {...fact} />)}</dl>;
        })}
      </div>
      {(signature.length > 0 || document.status) && (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-dashed px-5 py-4 xl:px-7">
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {signature.map(({ label, value }) => <div key={label}><dt translate="no" className="text-sm text-muted-foreground">{label}</dt><dd translate="no" className="tabular break-words font-semibold">{value}</dd></div>)}
          </dl>
          {document.status && (
            <p className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-sm font-medium"><PenLine aria-hidden="true" className="h-4 w-4" />{document.status === 'DRAFT' ? 'Brouillon à relire et à signer' : t(`docs.status.${document.status.toLowerCase()}`)}</p>
          )}
        </div>
      )}
    </div>
  );
}
