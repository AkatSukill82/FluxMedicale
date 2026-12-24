import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lightbulb, Loader2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { APP_VERSION } from '@/lib/version';
import { errorText, IMPACTS, MAX_TEXT, progressOf, sendFeedback } from './feedback';

const KINDS = [
  { value: 'probleme', label: 'Un problème', icon: TriangleAlert, question: "Qu'est-ce qui ne va pas ?" },
  { value: 'idee', label: 'Une idée', icon: Lightbulb, question: "Qu'est-ce qui vous manque ?" },
];
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function MyFeedback({ userId }) {
  const { data: items = [] } = useQuery({
    queryKey: ['feedback', 'mine', userId],
    queryFn: () => base44.entities.Feedback.filter({ author_id: userId }, '-created_date', 5),
  });
  if (!items.length) return null;
  return (
    <section className="border-t pt-4">
      <h3 className="mb-2 font-semibold">Vos derniers retours</h3>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="line-clamp-2 min-w-0 break-words">{item.text}</p>
              <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium leading-5', item.status === 'fait' ? 'bg-green-100 text-green-900' : 'bg-secondary')}>
                {progressOf(item)}
              </span>
            </div>
            {item.reply && <p className="mt-0.5 break-words text-muted-foreground">Réponse : {item.reply}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Un problème ou une idée, envoyé à l'équipe FluxMed. Le texte reste là si on ferme sans envoyer. */
export default function FeedbackDialog({ user, open, onOpenChange }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState('probleme');
  const [impact, setImpact] = useState('gene');
  const [text, setText] = useState('');

  const send = useMutation({
    mutationFn: () => sendFeedback({ kind, impact, text }),
    onSuccess: () => {
      setText('');
      setImpact('gene');
      queryClient.invalidateQueries({ queryKey: ['feedback'] });
      onOpenChange(false);
      toast.success('Envoyé, merci. La suite se voit dans « Feedback ».');
    },
    onError: (error) => toast.error(errorText(error)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Aidez-nous à améliorer FluxMed</DialogTitle>
          <DialogDescription>L&apos;équipe FluxMed et son agent IA lisent votre message, avec la page ouverte et la version {APP_VERSION}.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); send.mutate(); }}>
          <div role="group" aria-label="Type de message" className="grid grid-cols-2 gap-3">
            {KINDS.map(({ value, label, icon: Icon }) => (
              <button
                key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}
                className={cn('flex min-h-14 items-center justify-center gap-2 rounded-2xl px-3 font-medium transition-colors', FOCUS, kind === value ? 'bg-blush text-blue-900' : 'bg-secondary hover:bg-accent')}
              >
                <Icon className="h-5 w-5 shrink-0" /> {label}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="feedback-text">{KINDS.find((k) => k.value === kind).question}</Label>
            <Textarea
              id="feedback-text" rows={4} maxLength={MAX_TEXT} value={text} onChange={(event) => setText(event.target.value)}
              aria-describedby="feedback-privacy"
            />
            <p id="feedback-privacy" className="text-sm text-muted-foreground">N&apos;écrivez pas le nom d&apos;un patient.</p>
          </div>
          {kind === 'probleme' && (
            <div role="group" aria-label="Est-ce que cela vous bloque ?" className="flex gap-1 rounded-full bg-secondary p-1">
              {IMPACTS.map(([value, label]) => (
                <button
                  key={value} type="button" aria-pressed={impact === value} onClick={() => setImpact(value)}
                  className={cn('min-h-10 flex-1 rounded-full px-1 text-sm', FOCUS, impact === value && 'bg-card font-medium')}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={text.trim().length < 3 || send.isPending}>
            {send.isPending && <Loader2 className="animate-spin" />} Envoyer
          </Button>
        </form>
        {user && <MyFeedback userId={user.id} />}
      </DialogContent>
    </Dialog>
  );
}
