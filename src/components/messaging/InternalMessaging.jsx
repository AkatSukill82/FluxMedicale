import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import {
  MessageSquare,
  Send,
  Plus,
  Search,
  Paperclip,
  Users,
  UserCircle,
  AlertCircle,
  Check,
  CheckCheck,
  X,
  MoreVertical,
  Archive,
  ArrowLeft,
  Loader2
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { format, formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import { toast } from 'sonner';
import NewThreadDialog from './NewThreadDialog';
import { handleError } from '../utils/ErrorHandler';

const dateValide = (valeur) => {
  const date = new Date(valeur || NaN);
  return Number.isNaN(date.getTime()) ? null : date;
};

const lienSur = (url) => (/^https?:\/\//i.test(url || '') ? url : undefined);

export default function InternalMessaging({ patientContext = null }) {
  const queryClient = useQueryClient();
  const [threadOuvert, setThreadOuvert] = useState(null);
  const [newMessage, setNewMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewThread, setShowNewThread] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const brouillons = useRef({}); // texte et pièces jointes non envoyés, par conversation
  const lecturesTentees = useRef(new Set());

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  const { data: threads = [], isLoading: threadsLoading, isError: threadsError } = useQuery({
    queryKey: ['messageThreads', currentUser?.email],
    queryFn: async () => {
      const allThreads = await base44.entities.MessageThread.filter(
        { is_archived: false },
        '-last_message_at'
      );
      // Filtrer pour ne garder que les threads où l'utilisateur est participant
      return allThreads.filter(t => t.participants?.includes(currentUser?.email));
    },
    enabled: !!currentUser,
    refetchInterval: 30000
  });

  // La version de la liste est la plus fraîche ; à défaut, celle qui vient d'être créée.
  const selectedThread = threadOuvert && (threads.find(t => t.id === threadOuvert.id) || threadOuvert);

  // Un brouillon ne doit jamais partir dans une autre conversation que la sienne.
  const ouvrirThread = (thread) => {
    if (threadOuvert) brouillons.current[threadOuvert.id] = { newMessage, attachments };
    const brouillon = thread ? brouillons.current[thread.id] : null;
    setNewMessage(brouillon?.newMessage || '');
    setAttachments(brouillon?.attachments || []);
    setThreadOuvert(thread);
  };

  const { data: messages = [], isLoading: messagesLoading } = useQuery({
    queryKey: ['threadMessages', selectedThread?.id],
    queryFn: () => base44.entities.InternalMessage.filter(
      { thread_id: selectedThread.id },
      'created_date'
    ),
    enabled: !!selectedThread,
    refetchInterval: 5000 // Polling toutes les 5 secondes
  });

  const { data: users = [] } = useQuery({
    queryKey: ['allUsers'],
    queryFn: () => base44.entities.User.list()
  });

  // Marquer les messages comme lus. Un message n'est modifiable que par son auteur ou un
  // administrateur : on n'essaie donc qu'une fois, sinon l'échec se répéterait toutes les 5 s.
  const threadId = selectedThread?.id;
  const monEmail = currentUser?.email;
  useEffect(() => {
    if (!threadId || !monEmail) return;
    const nonLus = messages.filter(m =>
      m.sender_email !== monEmail && !m.read_by?.includes(monEmail) && !lecturesTentees.current.has(m.id)
    );
    if (nonLus.length === 0) return;
    nonLus.forEach(m => lecturesTentees.current.add(m.id));

    Promise.allSettled(nonLus.map(m =>
      base44.entities.InternalMessage.update(m.id, { read_by: [...(m.read_by || []), monEmail] })
    )).then(resultats => {
      if (resultats.some(r => r.status === 'fulfilled')) {
        queryClient.invalidateQueries({ queryKey: ['threadMessages', threadId] });
      }
    });
  }, [messages, threadId, monEmail, queryClient]);

  // Scroll vers le bas quand nouveaux messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, threadId]);

  const sendMutation = useMutation({
    mutationFn: async (messageData) => {
      // `content` est obligatoire : un envoi sans texte cite ses pièces jointes.
      const content = messageData.content.trim()
        || `Pièce jointe : ${messageData.attachments.map(a => a.name).join(', ')}`;
      const message = await base44.entities.InternalMessage.create({
        thread_id: messageData.threadId,
        sender_email: currentUser.email,
        sender_name: currentUser.full_name || currentUser.email,
        content,
        attachments: messageData.attachments,
        read_by: [currentUser.email]
      });

      // L'aperçu n'est modifiable que par le créateur de la conversation : son échec
      // ne doit pas faire passer pour perdu un message bien enregistré.
      await base44.entities.MessageThread.update(messageData.threadId, {
        last_message_at: new Date().toISOString(),
        last_message_preview: content.substring(0, 100)
      }).catch(() => {});

      return message;
    },
    onSuccess: (_, { threadId: envoyeDans }) => {
      delete brouillons.current[envoyeDans];
      if (threadOuvert?.id === envoyeDans) {
        setNewMessage('');
        setAttachments([]);
      }
      queryClient.invalidateQueries({ queryKey: ['threadMessages', envoyeDans] });
      queryClient.invalidateQueries({ queryKey: ['messageThreads'] });
    },
    onError: (error) => handleError(error, 'Envoi du message')
  });

  const handleSend = () => {
    if (!newMessage.trim() && attachments.length === 0) return;
    if (!currentUser || !selectedThread || sendMutation.isPending || isUploading) return;
    sendMutation.mutate({ threadId: selectedThread.id, content: newMessage, attachments });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    setIsUploading(true);
    try {
      const uploadedFiles = await Promise.all(
        files.map(async (file) => {
          const { file_url } = await base44.integrations.Core.UploadFile({ file });
          return {
            name: file.name,
            url: file_url,
            type: file.type,
            size: file.size
          };
        })
      );
      setAttachments(prev => [...prev, ...uploadedFiles]);
      toast.success(`${files.length} fichier(s) ajouté(s)`);
    } catch (error) {
      handleError(error, 'Ajout de la pièce jointe');
    } finally {
      setIsUploading(false);
      // Sans remise à zéro, re-choisir le même fichier ne déclenche plus rien.
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const archiveThread = async (id) => {
    try {
      await base44.entities.MessageThread.update(id, { is_archived: true });
      queryClient.invalidateQueries({ queryKey: ['messageThreads'] });
      ouvrirThread(null);
      toast.success('Conversation archivée');
    } catch (error) {
      handleError(error, 'Archivage de la conversation');
    }
  };

  // Seuls le créateur et un administrateur peuvent modifier une conversation.
  const peutArchiver = !!currentUser && !!selectedThread
    && (currentUser.role === 'admin' || !selectedThread.created_by || selectedThread.created_by === currentUser.email);

  const filteredThreads = threads.filter(t => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      getThreadTitle(t).toLowerCase().includes(query) ||
      t.patient_name?.toLowerCase().includes(query) ||
      t.last_message_preview?.toLowerCase().includes(query)
    );
  });

  function getThreadTitle(thread) {
    if (thread.title) return thread.title;
    if (thread.type === 'patient' && thread.patient_name) {
      return `Patient : ${thread.patient_name}`;
    }
    const otherParticipants = thread.participants?.filter(p => p !== currentUser?.email) || [];
    if (otherParticipants.length === 1) {
      const user = users.find(u => u.email === otherParticipants[0]);
      return user?.full_name || otherParticipants[0];
    }
    return `Groupe (${otherParticipants.length + 1})`;
  }

  const getInitials = (name) => {
    if (!name) return '?';
    return name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
  };

  const getUnreadCount = (thread) => {
    if (!thread.unread_count || !currentUser) return 0;
    return thread.unread_count[currentUser.email] || 0;
  };

  return (
    <div className="flex h-[calc(100vh-12rem)] bg-white rounded-lg border overflow-hidden">
      {/* Liste des conversations */}
      <div className={`${selectedThread ? 'hidden md:flex' : 'flex'} w-full md:w-80 border-r flex-col`}>
        <div className="p-4 border-b">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="font-semibold text-lg">Messages</h2>
            <Button size="sm" aria-label="Nouvelle conversation" onClick={() => setShowNewThread(true)}>
              <Plus className="w-4 h-4" />
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <Input
              placeholder="Rechercher..."
              aria-label="Rechercher une conversation"
              className="pl-9"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <ScrollArea className="flex-1">
          {threadsLoading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            </div>
          ) : threadsError ? (
            <p role="alert" className="p-4 text-center text-red-600">Les conversations n'ont pas pu être chargées.</p>
          ) : filteredThreads.length === 0 ? (
            <div className="p-4 text-center text-slate-500">
              <MessageSquare className="w-12 h-12 mx-auto mb-2 text-slate-300" />
              <p>Aucune conversation</p>
            </div>
          ) : (
            filteredThreads.map(thread => {
              const unread = getUnreadCount(thread);
              const isSelected = selectedThread?.id === thread.id;
              
              return (
                <button
                  type="button"
                  key={thread.id}
                  onClick={() => ouvrirThread(thread)}
                  className={`w-full text-left p-3 border-b cursor-pointer hover:bg-slate-50 transition-colors ${
                    isSelected ? 'bg-blue-50 border-l-4 border-l-blue-500' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Avatar className="w-10 h-10">
                      <AvatarFallback className={`text-xs ${
                        thread.type === 'patient' ? 'bg-green-100 text-green-700' :
                        thread.type === 'group' ? 'bg-purple-100 text-purple-700' :
                        'bg-blue-100 text-blue-700'
                      }`}>
                        {thread.type === 'patient' ? <UserCircle className="w-5 h-5" /> :
                         thread.type === 'group' ? <Users className="w-5 h-5" /> :
                         getInitials(getThreadTitle(thread))}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className={`font-medium truncate ${unread > 0 ? 'text-slate-900' : 'text-slate-700'}`}>
                          {getThreadTitle(thread)}
                        </h3>
                        {unread > 0 && (
                          <Badge className="bg-blue-600 text-xs ml-2">{unread}</Badge>
                        )}
                      </div>
                      {thread.is_urgent && (
                        <Badge variant="destructive" className="text-xs mb-1">
                          <AlertCircle className="w-3 h-3 mr-1" /> Urgent
                        </Badge>
                      )}
                      <p className={`text-sm truncate ${unread > 0 ? 'text-slate-700 font-medium' : 'text-slate-500'}`}>
                        {thread.last_message_preview || 'Nouvelle conversation'}
                      </p>
                      {dateValide(thread.last_message_at) && (
                        <p className="text-xs text-slate-400 mt-1">
                          {formatDistanceToNow(dateValide(thread.last_message_at), { 
                            addSuffix: true, 
                            locale: fr 
                          })}
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </ScrollArea>
      </div>

      {/* Zone de conversation */}
      <div className={`${selectedThread ? 'flex' : 'hidden md:flex'} flex-1 min-w-0 flex-col`}>
        {selectedThread ? (
          <>
            {/* Header de la conversation */}
            <div className="p-4 border-b flex flex-wrap items-center justify-between bg-slate-50 gap-3">
              <div className="flex items-center gap-3">
                <Button variant="ghost" size="icon" className="md:hidden" aria-label="Retour aux conversations" onClick={() => ouvrirThread(null)}>
                  <ArrowLeft className="w-4 h-4" />
                </Button>
                <Avatar>
                  <AvatarFallback className={`${
                    selectedThread.type === 'patient' ? 'bg-green-100 text-green-700' :
                    selectedThread.type === 'group' ? 'bg-purple-100 text-purple-700' :
                    'bg-blue-100 text-blue-700'
                  }`}>
                    {selectedThread.type === 'patient' ? <UserCircle className="w-5 h-5" /> :
                     selectedThread.type === 'group' ? <Users className="w-5 h-5" /> :
                     getInitials(getThreadTitle(selectedThread))}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <h3 className="font-semibold">{getThreadTitle(selectedThread)}</h3>
                  <p className="text-xs text-slate-500">
                    {selectedThread.participants?.length} participant(s)
                  </p>
                </div>
              </div>
              {peutArchiver && <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Actions de la conversation">
                    <MoreVertical className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => archiveThread(selectedThread.id)}>
                    <Archive className="w-4 h-4 mr-2" /> Archiver
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>}
            </div>

            {/* Messages */}
            <ScrollArea className="flex-1 p-4">
              {messagesLoading ? (
                <div className="flex items-center justify-center h-full">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((message, index) => {
                    const isOwn = message.sender_email === currentUser?.email;
                    const showAvatar = index === 0 || 
                      messages[index - 1]?.sender_email !== message.sender_email;
                    
                    return (
                      <div
                        key={message.id}
                        className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}
                      >
                        <div className={`flex items-end gap-2 max-w-[70%] ${isOwn ? 'flex-row-reverse' : ''}`}>
                          {showAvatar && !isOwn && (
                            <Avatar className="w-8 h-8">
                              <AvatarFallback className="text-xs bg-slate-200">
                                {getInitials(message.sender_name)}
                              </AvatarFallback>
                            </Avatar>
                          )}
                          {!showAvatar && !isOwn && <div className="w-8" />}
                          
                          <div>
                            {showAvatar && !isOwn && (
                              <p className="text-xs text-slate-500 mb-1 ml-1">
                                {message.sender_name}
                              </p>
                            )}
                            <div
                              className={`rounded-2xl px-4 py-2 ${
                                isOwn
                                  ? 'bg-blue-600 text-white rounded-br-md'
                                  : 'bg-slate-100 text-slate-900 rounded-bl-md'
                              }`}
                            >
                              <p className="whitespace-pre-wrap break-words">{message.content}</p>
                              {message.attachments?.length > 0 && (
                                <div className="mt-2 space-y-1">
                                  {message.attachments.map((att, i) => (
                                    <a
                                      key={i}
                                      href={lienSur(att.url)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`flex items-center gap-2 text-sm underline ${
                                        isOwn ? 'text-blue-100' : 'text-blue-600'
                                      }`}
                                    >
                                      <Paperclip className="w-3 h-3" />
                                      {att.name}
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className={`flex items-center gap-1 mt-1 text-xs text-slate-400 ${isOwn ? 'justify-end' : ''}`}>
                              <span>
                                {dateValide(message.created_date) ? format(dateValide(message.created_date), 'dd/MM HH:mm') : ''}
                              </span>
                              {isOwn && (
                                message.read_by?.length > 1 ? (
                                  <CheckCheck className="w-3 h-3 text-blue-500" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </ScrollArea>

            {/* Zone de saisie */}
            <div className="p-4 border-t bg-white">
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {attachments.map((att, i) => (
                    <Badge key={i} variant="secondary" className="gap-1">
                      <Paperclip className="w-3 h-3" />
                      {att.name}
                      <button type="button" aria-label={`Retirer ${att.name}`} onClick={() => setAttachments(attachments.filter((_, idx) => idx !== i))}>
                        <X className="w-3 h-3 ml-1" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  multiple
                  onChange={handleFileUpload}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Joindre un fichier"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                >
                  {isUploading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Paperclip className="w-5 h-5" />
                  )}
                </Button>
                <Textarea
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Écrivez votre message..."
                  aria-label="Votre message"
                  className="flex-1 min-h-[44px] max-h-32 resize-none"
                  rows={1}
                />
                <Button 
                  onClick={handleSend}
                  aria-label="Envoyer"
                  disabled={(!newMessage.trim() && attachments.length === 0) || sendMutation.isPending || isUploading}
                >
                  {sendMutation.isPending ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Send className="w-5 h-5" />
                  )}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-slate-500">
            <div className="text-center">
              <MessageSquare className="w-16 h-16 mx-auto mb-4 text-slate-300" />
              <h3 className="font-medium text-lg mb-2">Sélectionnez une conversation</h3>
              <p className="text-sm">ou créez-en une nouvelle</p>
              <Button className="mt-4" onClick={() => setShowNewThread(true)}>
                <Plus className="w-4 h-4 mr-2" /> Nouvelle conversation
              </Button>
            </div>
          </div>
        )}
      </div>

      <NewThreadDialog
        open={showNewThread}
        onOpenChange={setShowNewThread}
        users={users}
        currentUser={currentUser}
        patientContext={patientContext}
        onThreadCreated={(thread) => {
          ouvrirThread(thread);
          queryClient.invalidateQueries({ queryKey: ['messageThreads'] });
        }}
      />
    </div>
  );
}