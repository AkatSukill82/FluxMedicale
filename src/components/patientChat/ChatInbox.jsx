import React from 'react';
import { format } from 'date-fns';
import { ChevronRight, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { atTime, dateLocale } from '@/i18n/dateLocale';
import { createPageUrl } from '@/utils';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { usePatientChats } from './usePatientChat';

/** Messagerie : les patients qui ont écrit, ceux qui attendent une lecture en premier. */
export default function ChatInbox({ patients }) {
  const { data: chats = [], isLoading, isError, refetch } = usePatientChats(true);
  if (isLoading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" aria-label="Chargement des messages" /></div>;
  if (isError) return <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-orange-50 p-4 text-orange-950">Les messages n&apos;ont pas pu être chargés. <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></p>;
  if (!chats.length) return <p className="rounded-3xl bg-secondary px-5 py-10 text-center text-muted-foreground">Aucun message avec un patient. Ouvrez un dossier, puis « Plus » et « Messages ».</p>;
  return (
    <ul className="divide-y rounded-3xl border bg-card">
      {[...chats].sort((a, b) => Number(!!b.unread) - Number(!!a.unread)).map((chat) => (
        <li key={chat.id}>
          <Link to={createPageUrl(`Patients?patient=${chat.patient_id}&tab=messages`)} className="flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="min-w-0 flex-1">
              <span translate="no" className="block font-semibold">{getPatientDisplayName(patients.find((p) => p.id === chat.patient_id)) || <span translate="yes">Patient sans nom</span>}</span>
              <span className="block text-sm text-muted-foreground"><span>{chat.last_from === 'patient' ? 'Le patient a écrit' : 'Vous ou un collègue avez écrit'}</span>, <span className="tabular">{format(new Date(chat.last_at), atTime('d MMM yyyy'), { locale: dateLocale })}</span></span>
            </span>
            {chat.unread && <Badge>À lire</Badge>}
            <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
