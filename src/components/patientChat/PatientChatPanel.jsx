import React, { useEffect, useRef, useState } from 'react';
import { addYears, format } from 'date-fns';
import { Ellipsis, Loader2, MessageCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { atTime, dateLocale } from '@/i18n/dateLocale';
import { recordAudit } from '@/lib/auditLog';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { emailPatient, emailRefusal } from '@/lib/patientEmail';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { messagesAddress } from '@/messages/path';
import { newReference } from '@/questionnaire/send';
import ChatLink from './ChatLink';
import { chatRefusal, useChatAction, usePatientChat } from './usePatientChat';

const MAX = 2000;
const isMinor = ({ birthDate }) => !!birthDate && addYears(new Date(birthDate), 18) > new Date();
const at = (value) => format(new Date(value), atTime('d MMM yyyy'), { locale: dateLocale });

function Bubble({ message, isMine, isLastMine }) {
  const isPatient = message.from === 'patient';
  return (
    <li className={cn('w-fit max-w-[min(85%,44rem)] rounded-xl px-4 py-2.5', isPatient ? 'bg-secondary' : 'ml-auto bg-primary text-primary-foreground')}>
      <p translate="no" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>
      <p className={cn('mt-1 text-xs', isPatient ? 'text-muted-foreground' : 'opacity-80')}>
        {isPatient ? <span>Patient</span> : isMine ? <span>Vous</span> : <span translate="no">{message.author_name}</span>}, <span className="tabular">{at(message.sent_at)}</span>
        {isLastMine && <>, <span>{message.read_at ? 'lu par le patient' : 'pas encore lu'}</span></>}
      </p>
    </li>
  );
}

/** Pas de conversation : l'accord du patient, puis son lien. */
function Start({ patient, isAgain, isBusy, onStart }) {
  const [agrees, setAgrees] = useState(false);
  return (
    <section className="space-y-4 rounded-xl bg-card p-5">
      <h3 className="flex items-center gap-2 text-lg font-semibold"><MessageCircle className="h-5 w-5" /> {isAgain ? 'La conversation est fermée' : 'Écrire à ce patient'}</h3>
      <p className="max-w-prose">Le patient lit et répond sur son téléphone, avec un lien et sa date de naissance. Vos messages et les siens restent dans son dossier.</p>
      <div className="max-w-prose">
        <h4 className="font-medium">Dites-lui d&apos;abord</h4>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>Ce n&apos;est pas pour une urgence.</li>
          <li>Les médecins et l&apos;administrateur du cabinet peuvent lire, pas l&apos;accueil.</li>
          <li>Tout reste dans son dossier. Il peut arrêter quand il veut.</li>
        </ul>
      </div>
      {isMinor(patient) && <p className="max-w-prose rounded-xl bg-orange-50 p-4 text-orange-950">Ce patient a moins de 18 ans. Décidez avec lui et ses parents qui reçoit le lien. La personne qui l&apos;a lit tout ce qui s&apos;écrit ici et voit ses rendez-vous vidéo.</p>}
      <label className="flex min-h-11 cursor-pointer items-center gap-3"><Checkbox checked={agrees} onCheckedChange={(value) => setAgrees(value === true)} /> Je l&apos;ai expliqué au patient, et il est d&apos;accord</label>
      <Button disabled={!agrees || isBusy} onClick={onStart}>{isBusy && <Loader2 className="animate-spin" />} Donner un lien au patient</Button>
    </section>
  );
}

/** Messages entre le patient et ses médecins, dans son dossier. */
export default function PatientChatPanel({ patient, currentUser, canWrite, onDirtyChange }) {
  const { features, config } = useCabinetFeatures();
  const { data, isLoading, isError, refetch } = usePatientChat(patient.id);
  const [link, setLink] = useState(null);
  const [text, setText] = useState('');
  const reference = useRef(newReference());
  const end = useRef(null);
  const { chat = null, messages = [], isUnread = false } = data || {};
  const isOn = features.patient_messages_enabled;
  const refusal = chatRefusal(patient);
  const isOpen = chat?.status === 'ouvert';
  const isExpired = isOpen && (new Date(chat.expires_at) <= new Date() || chat.attempts >= 5 || chat.errors >= 20);
  const lastMine = messages.findLast((m) => m.from === 'medecin');
  const mailRefusal = emailRefusal(patient);

  const start = useChatAction(patient.id, {
    onSuccess: ({ code }) => setLink(code),
    onError: (error) => toast.error("Le lien n'a pas été créé", { description: plainError(error) }),
  });
  const close = useChatAction(patient.id, {
    onSuccess: () => { setLink(null); toast.success('Conversation fermée'); },
    onError: (error) => toast.error("La conversation n'a pas été fermée", { description: plainError(error) }),
  });
  const { mutate: markRead } = useChatAction(patient.id);
  const write = useChatAction(patient.id, {
    onSuccess: async () => {
      reference.current = newReference();
      setText('');
      // Un seul e-mail tant que le patient n'a pas lu : le suivant ne lui apprendrait rien.
      if (mailRefusal || (lastMine && !lastMine.read_at)) return;
      await emailPatient({ patient, kind: 'message', details: { page: messagesAddress(window.location.origin) }, cabinet: config?.cabinet_name, phone: config?.contact?.phone })
        .then(() => toast.success('Message envoyé, patient prévenu par e-mail'), (error) => toast.warning("Message envoyé, mais l'e-mail n'est pas parti : prévenez le patient.", { description: plainError(error) }));
    },
    onError: (error) => toast.error("Le message n'est pas parti", { description: plainError(error) }),
  });

  const isDirty = text.trim().length > 0;
  useEffect(() => { onDirtyChange?.(isDirty); return () => onDirtyChange?.(false); }, [isDirty, onDirtyChange]);
  useEffect(() => {
    if (!isUnread) return;
    markRead({ action: 'read' });
    recordAudit({ action: 'VIEW_PATIENT_CHAT', target_entity: 'PatientChat', target_id: patient.id, patient_id: patient.id, access_action: 'READ', resource_type: 'Messages du patient' });
  }, [isUnread, patient.id, markRead]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);

  if (isLoading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" aria-label="Chargement des messages" /></div>;
  if (isError) return <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-orange-50 p-4 text-orange-950">Les messages n&apos;ont pas pu être chargés. <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></p>;

  const giveLink = () => start.mutate({ action: 'start', agreed: true });
  const renew = async () => { if (await ask({ title: 'Donner un nouveau lien ?', text: "L'ancien lien ne marchera plus. Vérifiez que le patient est toujours d'accord.", confirm: 'Nouveau lien' })) giveLink(); };
  const end_ = async () => { if (await ask({ title: 'Fermer la conversation ?', text: 'Le patient ne pourra plus lire ni écrire. Les messages restent dans son dossier.', confirm: 'Fermer' })) close.mutate({ action: 'close' }); };
  const mayWrite = canWrite && isOn && !refusal;

  return (
    <div className="mx-auto max-w-4xl space-y-4 rounded-2xl bg-secondary/60 p-3 sm:p-4">
      {(isOpen || messages.length > 0) && (
        <header className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Messages avec le patient</h2>
            {isOpen && chat.errors >= 5 && <p className="text-sm font-medium text-orange-900">{`${chat.errors} dates de naissance fausses ont été essayées avec ce lien.`}</p>}
            {isOpen && <p className="text-sm text-muted-foreground">{chat.opened_at ? 'Le patient a déjà ouvert son lien.' : "Le patient n'a pas encore ouvert son lien."}</p>}
          </div>
          {isOpen && canWrite && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Autres actions"><Ellipsis /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {mayWrite && <DropdownMenuItem onSelect={renew}>Donner un nouveau lien</DropdownMenuItem>}
                <DropdownMenuItem onSelect={end_}>Fermer la conversation</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </header>
      )}
      {!isOn && <p className="rounded-xl bg-card p-5">Les messages avec les patients sont éteints. Un administrateur les allume dans Utilisateurs, « Services externes ».</p>}
      {isOn && refusal && <p className="rounded-xl bg-orange-50 p-4 text-orange-950">{refusal}</p>}
      {link && <ChatLink code={link} onDone={() => setLink(null)} />}
      {messages.length > 0 && (
        <ul aria-live="polite" className="space-y-2.5 rounded-xl bg-card p-4">
          {messages.map((message) => <Bubble key={message.id} message={message} isMine={message.author_email === currentUser?.email} isLastMine={message === lastMine} />)}
        </ul>
      )}
      <span ref={end} />
      {mayWrite && !isOpen && !link && <Start patient={patient} isAgain={!!chat} isBusy={start.isPending} onStart={giveLink} />}
      {mayWrite && isExpired && !link && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-orange-50 p-4 text-orange-950">Le lien du patient ne marche plus. <Button size="sm" variant="outline" onClick={renew} disabled={start.isPending}>Donner un nouveau lien</Button></p>
      )}
      {mayWrite && isOpen && !isExpired && (
        <form className="space-y-2.5 rounded-xl bg-card p-4" onSubmit={(event) => { event.preventDefault(); if (isDirty && !write.isPending) write.mutate({ action: 'write', text, ref: reference.current }); }}>
          <p className="text-sm text-muted-foreground">N&apos;écrivez ici ni résultat grave, ni sujet que le patient cacherait à ses proches.</p>
          <Textarea aria-label="Votre message" placeholder="Votre message" rows={3} maxLength={MAX} value={text} onChange={(event) => setText(event.target.value)} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">{mailRefusal ? <><span>Aucun e-mail ne le prévient.</span> <span>{mailRefusal}</span></> : "Un e-mail le prévient, sans rien dire du message."}</p>
            <Button type="submit" disabled={!isDirty || write.isPending}>{write.isPending ? <Loader2 className="animate-spin" /> : <Send />} Envoyer</Button>
          </div>
        </form>
      )}
    </div>
  );
}
