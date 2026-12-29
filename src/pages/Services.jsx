import React from 'react';
import { useNavigate } from 'react-router-dom';
import { format, isToday, isTomorrow, isYesterday } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { Check, ChevronDown, CircleHelp, CloudAlert, ExternalLink, Loader2, MessageSquarePlus, Minus, Unplug, X } from 'lucide-react';
import { useOnlineStatus } from '@/components/OfflineIndicator';
import Page from '@/components/Page';
import PageHeader from '@/components/PageHeader';
import { Task, TaskList } from '@/components/TaskList';
import { isWindows, useAutoReadStatus } from '@/components/eid/eidHelper';
import { SERVICES, STATES, isTroubled, listed, mutualityNames, summaryOf } from '@/components/services/serviceGuide';
import { useServiceStatus } from '@/components/services/useServiceStatus';
import { useToFix } from '@/components/services/useToFix';
import { Button } from '@/components/ui/button';
import { tr } from '@/i18n/translate';
import { isSimulated } from '@/lib/integrationStatus';
import { openPanel } from '@/lib/panels';
import { cn } from '@/lib/utils';

/** Une icône et un mot par état : la couleur ne dit jamais rien toute seule. */
const LOOKS = {
  ok: { icon: Check, badge: 'bg-green-100 text-green-900', banner: 'bg-green-50 text-green-950' },
  gene: { icon: CloudAlert, badge: 'bg-orange-100 text-orange-950', banner: 'bg-orange-100 text-orange-950' },
  panne: { icon: X, badge: 'bg-red-100 text-red-900' },
  inconnu: { icon: CircleHelp, badge: 'bg-secondary', banner: 'bg-secondary' },
  neutre: { icon: Minus, badge: 'bg-secondary', banner: 'bg-secondary' },
  attente: { icon: Loader2, badge: 'bg-secondary', banner: 'bg-secondary' },
};

const time = (value) => format(new Date(value), 'HH:mm');
function dayOf(value) {
  const date = new Date(value);
  if (isToday(date)) return 'aujourd\'hui';
  if (isYesterday(date)) return 'hier';
  if (isTomorrow(date)) return 'demain';
  return format(date, 'EEEE d MMMM', { locale: dateLocale });
}
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const nameOf = (id) => SERVICES.find((service) => service.id === id)?.name;
const topic = ({ services, mutualities }) => [...services.map(nameOf).filter(Boolean), ...mutualityNames(mutualities)].join(', ');

function StateBadge({ state, children }) {
  const { icon: Icon, badge } = LOOKS[state];
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium leading-5', badge)}>
      <Icon className="h-4 w-4" aria-hidden="true" /> {children || STATES[state]}
    </span>
  );
}

function Section({ title, children }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const OfficialLink = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 text-sm underline underline-offset-2">
    {children} <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
  </a>
);

const isUnlinked = ({ integration }) => !!integration && isSimulated(integration);

/** Un service : son état, et au toucher quoi faire en cas de panne. Ouvert d'office s'il y en a une. */
function Service({ service, state, incidents }) {
  const hasTrouble = isTroubled(state);
  return (
    <li>
      <details open={hasTrouble} className="group">
        <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl px-4 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 basis-36">
            <span className="block font-medium">{service.name}</span>
            <span className="block text-sm text-muted-foreground">{service.use}</span>
            {isUnlinked(service) && <span className="flex items-center gap-1.5 text-sm font-medium text-orange-800"><Unplug className="h-4 w-4 shrink-0" aria-hidden="true" /> Pas encore relié à FluxMed</span>}
          </span>
          {state === 'ok' && isUnlinked(service) ? <StateBadge state="neutre">Pas de panne</StateBadge> : <StateBadge state={state} />}
          <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="space-y-2 px-4 pb-3">
          {incidents.map((incident) => (
            <p key={incident.url + incident.title} className="font-medium">
              {incident.startedAt && `Depuis ${dayOf(incident.startedAt)} à ${time(incident.startedAt)}. `}
              {incident.mutualities.length > 0 && `Seuls les patients de ${listed(mutualityNames(incident.mutualities))} sont touchés.`}
            </p>
          ))}
          <p className="text-sm font-medium">{hasTrouble ? 'En attendant' : 'S\'il tombe en panne'}</p>
          <ul className="list-disc space-y-1 pl-5 marker:text-muted-foreground">
            {service.advice.map((line) => <li key={line}>{line}</li>)}
          </ul>
          {service.procedure && <OfficialLink href={service.procedure}>Procédure officielle</OfficialLink>}
        </div>
      </details>
    </li>
  );
}

const Fact = ({ name, detail, state, label }) => (
  <li className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5">
    <span className="min-w-0 flex-1 basis-36">
      <span className="block font-medium">{name}</span>
      {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
    </span>
    <StateBadge state={state}>{label}</StateBadge>
  </li>
);

const CARD_READER = {
  waiting: { state: 'ok', label: 'Prêt', detail: 'Insérez une carte : le dossier s\'ouvre.' },
  reading: { state: 'ok', label: 'Lecture', detail: 'Une carte est en cours de lecture.' },
  absent: { state: 'gene', label: 'Fermé', detail: 'Ouvrez le programme « FluxMed-Lecteur-eID » sur ce PC.' },
  refused: { state: 'gene', label: 'Bloqué', detail: 'Clic droit sur la croix rose près de l\'horloge, « Oublier les sites autorisés », puis réactivez dans Paramètres, onglet Affichage.' },
  off: { state: 'neutre', label: 'Pas activé', detail: 'L\'ouverture automatique s\'active dans Paramètres, onglet Affichage.' },
};

function remindersFact(reminders) {
  if (!reminders) return { state: 'inconnu' };
  if (reminders.isLate) return { state: 'panne', label: 'Arrêtés', detail: 'L\'administrateur est prévenu. D\'ici là, vérifiez vous-même les labos et les renouvellements.' };
  const { lastSuccessAt } = reminders;
  return lastSuccessAt
    ? { state: 'ok', label: 'Passent', detail: `Dernier passage ${dayOf(lastSuccessAt)} à ${time(lastSuccessAt)}.` }
    : { state: 'inconnu', label: 'En attente', detail: 'Le premier passage n\'a pas encore eu lieu.' };
}

/**
 * Les services de santé fonctionnent-ils ? Pour ne plus se demander si un refus vient de soi,
 * de FluxMed ou de la mutuelle. En haut, ce qui attend un geste.
 */
export default function Services() {
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const cardReader = useAutoReadStatus();
  const { data, isLoading, isError } = useServiceStatus();
  const { items, isPartial } = useToFix();

  // Une réponse d'avant la panne ne dit plus rien de maintenant.
  const states = isOnline && !isError ? data?.services : undefined;
  const incidents = states ? data.incidents : [];
  const repaired = incidents.filter(({ isOver, ...incident }) => isOver && topic(incident));
  const works = states ? data.works.filter(topic) : [];
  const notConnected = SERVICES.filter(isUnlinked).map(({ name }) => tr(name));
  const summary = summaryOf({ states, incidents, isOnline, isLoading, isPartlyConnected: notConnected.length > 0 });
  const { icon: Icon, banner } = LOOKS[summary.state];

  return (
    <Page className="space-y-7 pb-10">
      <PageHeader title="État des services" />

      {notConnected.length > 0 && (
        <p className="flex items-start gap-3 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-orange-950">
          <Unplug className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            <strong className="font-semibold">FluxMed n&apos;est pas encore relié à {notConnected.join(', ')}.</strong> Ses envois y sont simulés : rien ne part.
            Cette page montre seulement si ces services marchent en Belgique.
          </span>
        </p>
      )}

      <div role="status" className={cn('flex items-start gap-4 rounded-3xl px-5 py-4', banner)}>
        <Icon className={cn('mt-1 h-6 w-6 shrink-0', summary.state === 'attente' && 'animate-spin')} aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xl font-semibold leading-snug">{summary.title}</p>
          <p className="mt-0.5">{summary.text}</p>
        </div>
      </div>

      {(items.length > 0 || isPartial) && (
        <Section title="À régler">
          {items.length > 0 && (
            <TaskList>
              {items.map(({ id, to, onAction, ...item }) => <Task key={id} {...item} onAction={onAction || (() => navigate(to))} />)}
            </TaskList>
          )}
          {isPartial && <p className="text-sm text-muted-foreground">Une partie de cette liste n&apos;a pas pu être lue. Rouvrez la page dans un instant.</p>}
        </Section>
      )}

      <Section title="Services de santé">
        <ul className="divide-y rounded-2xl border bg-card">
          {SERVICES.map((service) => (
            <Service
              // Une panne qui commence ou se termine ouvre ou referme la ligne.
              key={`${service.id}-${isTroubled(states?.[service.id])}`}
              service={service}
              state={states?.[service.id] ?? (isLoading && isOnline ? 'attente' : 'inconnu')}
              incidents={incidents.filter(({ isOver, services }) => !isOver && services.includes(service.id))}
            />
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Source : <a href="https://status.ehealth.fgov.be/fr" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">eHealth Status</a>
          {states && data.checkedAt && `, lu ${dayOf(data.checkedAt)} à ${time(data.checkedAt)}`}. La page se met à jour toute seule.
        </p>
      </Section>

      {(works.length > 0 || repaired.length > 0) && (
        <Section title="Annoncé et réparé">
          <ul className="divide-y rounded-2xl border bg-card">
            {works.map((work) => (
              <li key={work.url + work.startsAt} className="px-4 py-2.5">
                <p className="font-medium">{topic(work)} : coupure possible</p>
                <p className="text-sm text-muted-foreground">
                  {capital(dayOf(work.startsAt))} à partir de {time(work.startsAt)}, jusqu&apos;à {time(work.endsAt)}
                  {dayOf(work.startsAt) !== dayOf(work.endsAt) && ` ${dayOf(work.endsAt)}`}. Travaux prévus.
                </p>
              </li>
            ))}
            {repaired.map((incident) => (
              <li key={incident.url + incident.title} className="px-4 py-2.5">
                <p className="font-medium">{topic(incident)} : réparé</p>
                {incident.endedAt && <p className="text-sm text-muted-foreground">{capital(dayOf(incident.endedAt))} à {time(incident.endedAt)}. Vous pouvez réessayer.</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Chez vous">
        <ul className="divide-y rounded-2xl border bg-card">
          <Fact name="Internet" {...(isOnline ? { state: 'ok', label: 'Connecté' } : { state: 'panne', label: 'Coupé', detail: 'Vérifiez le Wi-Fi ou la box.' })} />
          <Fact
            name="FluxMed"
            {...(!isOnline || isLoading ? { state: 'inconnu' }
              : isError ? { state: 'gene', label: 'Ne répond pas', detail: 'Ce n\'est pas vous. Attendez une minute, puis rechargez la page.' }
                : { state: 'ok', label: 'Répond' })}
          />
          <Fact name="Rappels automatiques" {...remindersFact(isError ? null : data?.reminders)} />
          {isWindows() && <Fact name="Lecteur de carte eID" {...CARD_READER[cardReader]} />}
        </ul>
      </Section>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-3xl bg-secondary px-5 py-4">
        <div className="min-w-0 flex-1 basis-72">
          <p className="font-semibold">Votre souci n&apos;est pas ici ?</p>
          <p>Écrivez-nous en une phrase. Les pannes de l&apos;app nous arrivent aussi toutes seules, sans aucune donnée de patient.</p>
        </div>
        <Button onClick={() => openPanel('feedback')}><MessageSquarePlus /> Nous écrire</Button>
      </div>
    </Page>
  );
}
