import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { Ellipsis, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { APP_VERSION } from '@/lib/version';
import { errorText, isOpen, PRIORITIES, progressOf, updateFeedback } from './feedback';

const PRIORITY_STYLES = { 1: 'bg-red-100 text-red-900', 2: 'bg-orange-100 text-orange-900', 3: 'bg-secondary' };
const KIND_LABELS = { probleme: 'Problème', idee: 'Idée', panne: 'Panne notée par l\'app' };
const dateTime = (value) => format(new Date(value), 'd MMM, HH:mm', { locale: dateLocale });
const IMPACT_LABELS = { bloque: 'bloquant', gene: 'gênant', detail: 'un détail' };

const ANSWERS = {
  fait: { title: 'Marquer comme fait', button: "C'est fait", hint: 'Facultatif. La personne est prévenue.' },
  refuse: { title: 'Pas prévu', button: 'Répondre', hint: 'La personne lira cette réponse.', isRequired: true },
};

function AnswerDialog({ item, status, onClose, change }) {
  const [reply, setReply] = useState(item.reply || '');
  const { title, button, hint, isRequired } = ANSWERS[status];
  const submit = (event) => {
    event.preventDefault();
    change.mutate(
      { id: item.id, status, reply: reply.trim(), ...(status === 'fait' && { fixed_in: item.fixed_in || APP_VERSION }) },
      { onSuccess: onClose },
    );
  };
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="line-clamp-3">{item.text}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-1.5">
            <Label htmlFor="feedback-reply">{status === 'refuse' ? 'Pourquoi ?' : `Réponse à ${item.author_name || 'la personne'}`}</Label>
            <Textarea id="feedback-reply" rows={3} maxLength={2000} value={reply} onChange={(event) => setReply(event.target.value)} />
            <p className="text-sm text-muted-foreground">{hint}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={change.isPending || (isRequired && !reply.trim())}>{button}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Item({ item, change, remove, onAnswer }) {
  const waitsForMe = item.status === 'a_valider';
  const isFault = item.kind === 'panne';
  const facts = [
    ...(isFault
      ? [item.count > 1 ? `${item.count} fois, la dernière le ${dateTime(item.last_seen || item.created_date)}` : dateTime(item.created_date)]
      : [item.author_name || item.author_email, dateTime(item.created_date)]),
    item.page, item.app_version && `version ${item.app_version}`, item.screen, item.browser,
  ].filter(Boolean);
  const isBusy = change.isPending;

  return (
    <li className="py-5 first:pt-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-h-10 flex-wrap items-center gap-2 text-sm">
          <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium leading-5', PRIORITY_STYLES[item.priority])}>{PRIORITIES[item.priority]}</span>
          <span className="font-medium">{KIND_LABELS[item.kind]}{item.impact ? `, ${IMPACT_LABELS[item.impact]}` : ''}</span>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Autres actions"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {Object.entries(PRIORITIES).filter(([value]) => Number(value) !== item.priority).map(([value, label]) => (
              <DropdownMenuItem key={value} disabled={isBusy} onSelect={() => change.mutate({ id: item.id, priority: Number(value) })}>
                Mettre en {label.toLowerCase()}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            {isOpen(item)
              ? <DropdownMenuItem onSelect={() => (isFault ? change.mutate({ id: item.id, status: 'fait', fixed_in: APP_VERSION }) : onAnswer({ item, status: 'fait' }))}>C&apos;est déjà fait</DropdownMenuItem>
              : <DropdownMenuItem disabled={isBusy} onSelect={() => change.mutate({ id: item.id, status: 'recu' })}>Rouvrir</DropdownMenuItem>}
            <DropdownMenuItem
              className="text-destructive"
              onSelect={async () => {
                if (await ask({ title: 'Supprimer définitivement ce retour ?', confirm: 'Supprimer', danger: true })) remove.mutate(item.id);
              }}
            >
              Supprimer
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <p className="mt-1 max-w-[75ch] whitespace-pre-wrap break-words">{item.text}</p>
      <p className="mt-1 break-words text-sm text-muted-foreground">{facts.join(', ')}</p>
      {item.proposal && (
        <div className={cn('mt-3 max-w-[75ch] rounded-2xl px-4 py-3', waitsForMe ? 'bg-orange-100 text-orange-950' : 'bg-secondary')}>
          <p className="text-sm font-semibold">{waitsForMe ? "L'agent demande votre accord" : "Proposition de l'agent"}</p>
          <p className="whitespace-pre-wrap break-words">{item.proposal}</p>
          {item.files?.length > 0 && <p className="mt-1 break-words text-xs">Fichiers sensibles à changer : {item.files.join(', ')}</p>}
        </div>
      )}
      {item.reply && <p className="mt-2 max-w-[75ch] break-words text-sm">Réponse : {item.reply}</p>}
      {isOpen(item) ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {item.status === 'valide'
            ? <p className="mr-2 font-medium text-green-800">Accord donné, à faire</p>
            : <Button size="sm" disabled={isBusy} onClick={() => change.mutate({ id: item.id, status: 'valide', proposal_id: item.proposal_id })}>{waitsForMe ? "D'accord" : 'À faire'}</Button>}
          {isFault
            ? <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => change.mutate({ id: item.id, status: 'refuse' })}>Ne plus signaler</Button>
            : <Button size="sm" variant="secondary" onClick={() => onAnswer({ item, status: 'refuse' })}>Pas prévu</Button>}
        </div>
      ) : <p className="mt-3 font-medium">{progressOf(item)}</p>}
    </li>
  );
}

/** Les plus urgents d'abord ; à urgence égale, ce qui attend une décision. */
const rank = (item) => item.priority * 2 + (item.status === 'a_valider' ? 0 : 1);

/** Retours reçus, pour l'administrateur. */
export default function FeedbackInbox() {
  const queryClient = useQueryClient();
  const [showClosed, setShowClosed] = useState(false);
  const [answer, setAnswer] = useState(null);
  const { data: items = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['feedback', 'all'],
    queryFn: () => base44.entities.Feedback.list('-created_date', 500),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['feedback'] });
  const change = useMutation({
    mutationFn: ({ id, ...values }) => updateFeedback(id, values),
    onError: (error) => toast.error(errorText(error)),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id) => base44.entities.Feedback.delete(id),
    onError: () => toast.error("Le retour n'est pas supprimé. Réessayez."),
    onSettled: refresh,
  });

  if (isLoading) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin" aria-label="Chargement" />;
  if (isError) {
    return <p>Les retours ne se chargent pas. <Button variant="secondary" size="sm" onClick={() => refetch()}>Réessayer</Button></p>;
  }
  const open = items.filter(isOpen).sort((a, b) => rank(a) - rank(b));
  const closed = items.filter((item) => !isOpen(item));
  const shown = showClosed ? closed : open;

  return (
    <div className="space-y-5">
      <div role="group" aria-label="Retours affichés" className="inline-flex gap-1 rounded-full bg-secondary p-1">
        {[[false, `À traiter (${open.length})`], [true, `Traités (${closed.length})`]].map(([value, label]) => (
          <button
            key={label} type="button" aria-pressed={showClosed === value} onClick={() => setShowClosed(value)}
            className={cn('min-h-10 rounded-full px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', showClosed === value && 'bg-card font-medium')}
          >
            {label}
          </button>
        ))}
      </div>
      {shown.length > 0
        ? <ul className="divide-y">{shown.map((item) => <Item key={item.id} item={item} change={change} remove={remove} onAnswer={setAnswer} />)}</ul>
        : <p className="py-6 text-muted-foreground">{showClosed ? 'Aucun retour traité pour le moment.' : 'Aucun retour à traiter.'}</p>}
      {answer && <AnswerDialog {...answer} change={change} onClose={() => setAnswer(null)} />}
    </div>
  );
}
