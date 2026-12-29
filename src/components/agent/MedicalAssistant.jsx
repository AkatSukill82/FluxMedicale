import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Send,
  X,
  Minimize2,
  Maximize2,
  Loader2,
  Bot,
  AlertCircle,
  CheckCircle
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import ReactMarkdown from 'react-markdown';
import { AiContentNotice, AiGate } from '@/components/ai/AiGate';
import { removeIdentity } from '@/lib/ai';
import { recordAudit } from '@/lib/auditLog';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';

// En accord avec base44/agents/assistant_medical.jsonc : aucun accès aux dossiers
const SUGGESTIONS = [
  'Quel est le code INAMI d\'une consultation au cabinet ?',
  'Quels modèles de certificat sont disponibles ?',
  'Où encoder une allergie dans FluxMed ?'
];

const MARKDOWN = {
  p: ({ children }) => <p className="leading-relaxed my-2">{children}</p>,
  ul: ({ children }) => <ul className="my-2 ml-5 list-disc space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 ml-5 list-decimal space-y-1">{children}</ol>,
  code: ({ children }) => <code className="rounded bg-slate-100 px-1 py-0.5 text-sm">{children}</code>,
  // Un lien écrit par l'IA n'est pas cliquable : il pourrait emporter des données ou tromper
  a: ({ children }) => <span>{children}</span>
};

function ToolCall({ status }) {
  const isError = status === 'error' || status === 'failed';
  const isRunning = status === 'running' || status === 'in_progress';
  return (
    <p className={`mt-2 flex items-center gap-2 text-sm ${isError ? 'text-red-800' : 'text-muted-foreground'}`}>
      {isError ? <AlertCircle className="w-5 h-5" /> : isRunning ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
      {isError ? 'Recherche impossible' : isRunning ? 'Recherche en cours' : 'Référentiel consulté'}
    </p>
  );
}

function Message({ message }) {
  if (message.role === 'user') {
    return (
      <div className="mb-4 flex justify-end">
        <p className="max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-tr-sm bg-primary px-4 py-3 text-sm text-primary-foreground">
          {message.content}
        </p>
      </div>
    );
  }
  if (message.role !== 'assistant') return null;
  return (
    <div className="mb-4 max-w-[90%] rounded-2xl rounded-tl-sm bg-white px-4 py-3">
      <div className="break-words text-sm [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
        <ReactMarkdown disallowedElements={['img']} components={MARKDOWN}>
          {message.content || ''}
        </ReactMarkdown>
      </div>
      {(message.tool_calls || []).map((toolCall, idx) => <ToolCall key={idx} status={toolCall.status} />)}
    </div>
  );
}

export default function MedicalAssistant({ isOpen, onClose }) {
  const { features } = useCabinetFeatures();
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const conversationRef = useRef(null);
  const unsubscribeRef = useRef(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Désabonnement au démontage (l'abonnement survivait à la déconnexion).
  useEffect(() => () => unsubscribeRef.current?.(), []);

  // Une réponse qui n'arrive jamais ne doit pas bloquer la saisie indéfiniment.
  useEffect(() => {
    if (!isTyping) return undefined;
    const timer = setTimeout(() => setIsTyping(false), 60000);
    return () => clearTimeout(timer);
  }, [isTyping, messages]);

  useEffect(() => {
    if (messages.length > 0) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (isOpen && !isMinimized) inputRef.current?.focus();
  }, [isOpen, isMinimized]);

  // La conversation n'est créée qu'au premier message : ouvrir le panneau n'envoie rien
  const getConversation = async () => {
    if (!conversationRef.current) {
      const conversation = await base44.agents.createConversation({
        agent_name: 'assistant_medical',
        metadata: { name: 'Assistant FluxMed' }
      });
      unsubscribeRef.current = base44.agents.subscribeToConversation(conversation.id, (data) => {
        const received = data.messages || [];
        const last = received[received.length - 1];
        setMessages(received);
        // En attente tant que la dernière réponse de l'assistant n'a pas de texte.
        setIsTyping(Boolean(last) && (last.role === 'user' || !last.content));
      });
      conversationRef.current = conversation;
    }
    return conversationRef.current;
  };

  const handleSendMessage = async () => {
    const typed = inputValue.trim();
    if (!typed || isSending || isTyping) return;
    // Un numéro national, un e-mail ou un téléphone tapé par erreur ne part pas
    const content = removeIdentity(typed);
    const previous = messages;

    setInputValue('');
    setMessages([...previous, { role: 'user', content }]);
    setIsSending(true);
    setIsTyping(true);
    try {
      await base44.agents.addMessage(await getConversation(), { role: 'user', content });
      recordAudit({
        action: 'IA_ENVOI',
        target_entity: 'Assistant',
        details: JSON.stringify({ usage: 'assistant', type: 'texte' })
      });
    } catch (error) {
      console.error('Assistant :', error);
      toast.error("L'assistant ne répond pas. Votre message n'est pas parti.");
      setMessages(previous);
      setInputValue(current => current || typed);
      setIsTyping(false);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  if (!isOpen) return null;

  return (
    <Card className={`fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-4 z-50 md:bottom-6 md:right-6 max-w-[calc(100vw-2rem)] bg-white shadow-2xl flex flex-col ${
      isMinimized ? 'w-80' : 'w-[450px] h-[600px] max-h-[calc(100dvh-7rem)] md:max-h-[calc(100dvh-3rem)]'
    }`}>
      <CardHeader className={`shrink-0 bg-primary p-4 text-primary-foreground ${isMinimized ? 'rounded-[inherit]' : 'rounded-t-[inherit]'}`}>
        <div className="flex items-center gap-3">
          <Bot className="w-8 h-8 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <CardTitle className="text-lg">Assistant FluxMed</CardTitle>
            {isTyping && <p className="text-sm">Écrit une réponse...</p>}
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsMinimized(!isMinimized)}
            aria-label={isMinimized ? "Agrandir l'assistant" : "Réduire l'assistant"}
            className="text-white hover:bg-papier/20 hover:text-white"
          >
            {isMinimized ? <Maximize2 /> : <Minimize2 />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onClose()}
            aria-label="Fermer l'assistant"
            className="text-white hover:bg-papier/20 hover:text-white"
          >
            <X />
          </Button>
        </div>
      </CardHeader>

      {!isMinimized && (
        <>
          <CardContent className="flex-1 overflow-y-auto bg-sidebar p-4">
            <AiGate>
              <div className="mb-4 space-y-3">
                <AiContentNotice>
                  Réponses produites par une IA, qui peut se tromper. Vérifiez chaque code et chaque tarif sur le site de l&apos;INAMI.
                </AiContentNotice>
                <div className="space-y-2 rounded-2xl bg-white p-4 text-sm">
                  <p>Je peux vous aider à retrouver un code de nomenclature, un tarif ou un modèle de document, et à utiliser FluxMed.</p>
                  <p className="font-semibold">
                    Je n&apos;ai accès à aucun dossier. Ne saisissez ni nom de patient, ni numéro national, ni élément de dossier.
                  </p>
                </div>
              </div>

              {messages.length === 0 && (
                <ul className="space-y-2">
                  {SUGGESTIONS.map((text) => (
                    <li key={text}>
                      <button
                        type="button"
                        onClick={() => { setInputValue(text); inputRef.current?.focus(); }}
                        className="min-h-11 w-full rounded-2xl bg-white px-4 py-2 text-left text-sm text-primary hover:bg-accent"
                      >
                        {text}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {messages.map((message, index) => <Message key={index} message={message} />)}

              {isTyping && messages[messages.length - 1]?.role !== 'assistant' && (
                <Loader2 className="w-6 h-6 animate-spin text-primary" aria-label="Réponse en cours" />
              )}
            </AiGate>
            <div ref={messagesEndRef} />
          </CardContent>

          {features.ai_text_enabled && (
            <div className="flex shrink-0 gap-2 border-t p-4">
              <Input
                ref={inputRef}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Votre question, sans nom de patient"
                aria-label="Question à l'assistant"
                disabled={isSending || isTyping}
                className="flex-1"
              />
              <Button
                size="icon"
                onClick={handleSendMessage}
                aria-label="Envoyer"
                disabled={!inputValue.trim() || isSending || isTyping}
              >
                {isSending ? <Loader2 className="animate-spin" /> : <Send />}
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
