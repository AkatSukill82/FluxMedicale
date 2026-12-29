import React, { useLayoutEffect, useRef, useState } from 'react';
import { format, isToday, isValid } from 'date-fns';
import { Inbox, MailOpen, Paperclip, RefreshCw, Search, SearchX, SlidersHorizontal, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useMedia } from '@/hooks/useMedia';
import { PANES } from '@/lib/screens';
import { dateLocale } from '@/i18n/dateLocale';
import { glide } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { estMessageSortant } from '../ehealth/ehealthBoxUtils';
import EmptyState from '../EmptyState';
import { LoadingRows } from '../Loading';
import { BackToList } from '../patients/record/RecordList';
import { lookOfMessage, MESSAGE_TYPES, PRIORITIES, PRIORITY_TONES } from './messageLook';

const NO_FILTER = { status: 'all', type: 'all', priority: 'all' };
const CHOICES = [
  ['status', 'Messages', [['all', 'Tous (hors archives)'], ['unread', 'Non lus'], ['read', 'Lus'], ['assigned', 'Assignés'], ['archived', 'Archivés'], ['outgoing', 'Envois (simulés)']]],
  ['type', 'Type', [['all', 'Tous les types'], ...Object.entries(MESSAGE_TYPES).map(([key, { label }]) => [key, label])]],
  ['priority', 'Priorité', [['all', 'Toutes priorités'], ...Object.entries(PRIORITIES)]],
];

const shortDate = (value) => {
  const date = new Date(value || NaN);
  if (!isValid(date)) return 'Date inconnue';
  return format(date, isToday(date) ? 'HH:mm' : 'dd/MM', { locale: dateLocale });
};

/** Par défaut : courrier reçu et non archivé. Les archives et les envois ont leur propre filtre. */
function matches(message, { status, type, priority }, words) {
  const isSent = estMessageSortant(message);
  const state = message.status || 'UNREAD';
  if (status === 'outgoing' ? !isSent : isSent || (status === 'all' ? state === 'ARCHIVED' : state.toLowerCase() !== status)) return false;
  if (type !== 'all' && message.message_type !== type) return false;
  if (priority !== 'all' && (message.priority || 'NORMAL') !== priority) return false;
  return !words || [message.subject, message.sender_name, message.sender].some((value) => value?.toLowerCase().includes(words));
}

function Row({ message, isSelected, onOpen }) {
  const look = lookOfMessage(message);
  const isUnread = message.status === 'UNREAD' && !estMessageSortant(message);
  return (
    <li>
      <button
        type="button" aria-current={isSelected ? 'true' : undefined} onClick={() => onOpen(message)}
        className={cn(
          'flex w-full items-start gap-3 rounded-xl p-2 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          isSelected && 'bg-accent ring-1 ring-inset ring-blush hover:bg-accent',
        )}
      >
        <span aria-hidden="true" className={cn('relative grid h-9 w-9 shrink-0 place-items-center rounded-md', look.tile)}>
          <look.icon className="h-4 w-4" />
          {isUnread && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-primary ring-2 ring-background" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span translate="no" className={cn('line-clamp-2 min-w-0 break-words leading-snug', isUnread && 'font-semibold')}>{message.subject}</span>
            <span className="tabular shrink-0 text-sm text-muted-foreground">{shortDate(message.received_date)}</span>
          </span>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            {isUnread && <span className="sr-only">Non lu</span>}
            <span translate="no" className="min-w-0 flex-1 truncate">{message.sender_name || message.sender}</span>
            {PRIORITY_TONES[message.priority] && <Badge className={PRIORITY_TONES[message.priority]}>{PRIORITIES[message.priority]}</Badge>}
            {message.attachments?.length > 0 && <Paperclip aria-label="Avec un fichier" className="h-4 w-4 shrink-0" />}
            {message.assigned_to_patient_id && <UserCheck aria-label="Assigné" className="h-4 w-4 shrink-0 text-green-700" />}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Le courrier reçu : la liste à gauche, le message à droite. Sur téléphone, l'un puis l'autre. */
export default function Mailbox({ messages, isLoading, isError, isRefreshing, onRefresh, selected, onOpen, onBack, children }) {
  const isTablet = useMedia(PANES);
  const [filters, setFilters] = useState(NO_FILTER);
  const [search, setSearch] = useState('');
  const shown = messages.filter((message) => matches(message, filters, search.trim().toLowerCase()));
  const active = Object.values(filters).filter((value) => value !== 'all').length;
  const unread = messages.filter((message) => message.status === 'UNREAD' && !estMessageSortant(message)).length;
  const clear = () => { setFilters(NO_FILTER); setSearch(''); };

  const pane = useRef(null);
  const isReading = !!selected;
  const wasReading = useRef(isReading);
  useLayoutEffect(() => {
    if (wasReading.current === isReading) return;
    wasReading.current = isReading;
    if (!isTablet) glide(pane.current, { x: isReading ? 72 : -72, fade: true });
  }, [isReading, isTablet]);

  return (
    <div ref={pane} className="au-pli grid gap-4 pane:grid-cols-[minmax(17rem,2fr)_minmax(0,3fr)] xl:pane:grid-cols-[minmax(22rem,1fr)_minmax(0,2.4fr)]">
      <section aria-label="Messages reçus" className={cn('min-w-0 space-y-3 pane:sticky pane:top-2 pane:flex pane:max-h-[calc(100dvh-2rem)] pane:flex-col pane:self-start', isReading && 'flow:hidden')}>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" placeholder="Rechercher..." aria-label="Rechercher un message" value={search} onChange={(event) => setSearch(event.target.value)} className="rounded-full border-0 bg-secondary pl-10" />
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary" size="icon" className="relative shrink-0" aria-label={active ? `Filtres, ${active} choisi(s)` : 'Filtres'}>
                <SlidersHorizontal />
                {active > 0 && <span aria-hidden="true" className="absolute right-0 top-0 h-3 w-3 rounded-full bg-blush-deep ring-2 ring-background" />}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 space-y-3">
              {CHOICES.map(([key, label, options]) => (
                <div key={key} className="space-y-1">
                  <Label htmlFor={`courrier-${key}`}>{label}</Label>
                  <Select value={filters[key]} onValueChange={(value) => setFilters({ ...filters, [key]: value })}>
                    <SelectTrigger id={`courrier-${key}`}><SelectValue /></SelectTrigger>
                    <SelectContent>{options.map(([value, text]) => <SelectItem key={value} value={value}>{text}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              ))}
              {active > 0 && <Button variant="ghost" className="w-full" onClick={() => setFilters(NO_FILTER)}>Tout montrer</Button>}
            </PopoverContent>
          </Popover>
          <Button
            variant="ghost" size="icon" className="shrink-0" aria-label="Actualiser" onClick={onRefresh} disabled={isRefreshing || isLoading}
            title="Recharge les messages déjà enregistrés ; aucune connexion eHealthBox n'est active"
          ><RefreshCw className={isRefreshing ? 'animate-spin' : ''} /></Button>
        </div>

        {isLoading ? <LoadingRows label="Chargement des messages" />
          : isError && messages.length === 0 ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
              <p>Les messages n&apos;ont pas pu être chargés.</p>
              <Button variant="outline" onClick={onRefresh}>Réessayer</Button>
            </div>
          ) : shown.length === 0 ? (
            messages.length === 0
              ? <EmptyState isCompact icon={Inbox} tone="aqua" title="Aucun message" text="Les courriers et les résultats reçus arriveront ici." />
              : <EmptyState isCompact icon={SearchX} title="Aucun message ne correspond"><Button variant="outline" onClick={clear}>Tout montrer</Button></EmptyState>
          ) : (
            <>
              <p className="px-2 text-sm text-muted-foreground"><span className="tabular">{shown.length}</span> {shown.length > 1 ? 'messages' : 'message'}{unread > 0 && <>, <span className="tabular font-semibold text-foreground">{unread}</span> <span className="font-semibold text-foreground">{unread > 1 ? 'non lus' : 'non lu'}</span></>}</p>
              <ul className="space-y-0.5 pane:min-h-0 pane:overflow-y-auto">{shown.map((message) => <Row key={message.id} message={message} isSelected={message.id === selected?.id} onOpen={onOpen} />)}</ul>
            </>
          )}
      </section>

      <div className={cn('min-w-0 pane:min-h-[calc(100dvh-16rem)]', !isReading && 'flow:hidden')}>
        {isReading && <div className="pane:hidden"><BackToList onBack={onBack} /></div>}
        {isReading ? children : (
          <EmptyState icon={MailOpen} title="Choisissez un message" text="Il s'ouvre ici, avec ses fichiers." className="h-full rounded-3xl bg-secondary/60" />
        )}
      </div>
    </div>
  );
}
