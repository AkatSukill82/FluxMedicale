import React, { useEffect, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AiContentNotice, AiGate, aiMention } from '@/components/ai/AiGate';
import { aiListeningRefusal, askAiAboutFile, IN_LANGUAGE, isAiRefusal } from '@/lib/ai';
import { cn } from '@/lib/utils';
import { formatTime, VoiceBar, VoiceError } from './VoiceBar';
import {
  heardSections, LISTENING_SCHEMA, listeningPrompt, MAX_SECONDS, VOICE_BITS_PER_SECOND, WARNING_SECONDS,
} from './listening';
import useVoiceRecorder, { isListening } from './useVoiceRecorder';

/** Une tablette qui s'endort couperait le micro au milieu de la visite. */
function useScreenAwake(isNeeded) {
  useEffect(() => {
    if (!isNeeded) return undefined;
    const lock = navigator.wakeLock?.request('screen').catch(() => null);
    return () => { lock?.then((held) => held?.release()); };
  }, [isNeeded]);
}

/**
 * Écoute de toute la visite. L'IA range ce qui a été dit dans les rubriques de la note ;
 * `onAdd(rubrique, texte)` n'est appelé qu'après relecture, avec la mention d'origine.
 */
export default function VisitListening({ patient, onAdd, onBusyChange }) {
  const [isSending, setIsSending] = useState(false);
  const [sections, setSections] = useState([]); // à relire : [{ field, label, text }]
  const [error, setError] = useState(null);
  // En mémoire tant que l'IA n'a pas répondu : une coupure ne fait pas perdre la visite.
  const [voice, setVoice] = useState(null);

  const send = async (file) => {
    setVoice(file);
    setError(null);
    setIsSending(true);
    try {
      const heard = heardSections(await askAiAboutFile({
        purpose: 'écoute de la consultation',
        patient,
        refusalOf: aiListeningRefusal,
        files: [file],
        prompt: listeningPrompt(IN_LANGUAGE),
        schema: LISTENING_SCHEMA,
      }));
      if (heard.length === 0) {
        setError("L'IA n'a rien trouvé à ranger. Rien n'a été ajouté à la consultation.");
        return;
      }
      setSections(heard);
      setVoice(null);
    } catch (err) {
      console.error('Écoute :', err?.name);
      setError(isAiRefusal(err) ? err.message : "L'IA n'a pas répondu. Rien n'a été ajouté à la consultation.");
    } finally {
      setIsSending(false);
    }
  };

  const recorder = useVoiceRecorder({
    patient, refusalOf: aiListeningRefusal, fileName: 'consultation', maxSeconds: MAX_SECONDS, audioBitsPerSecond: VOICE_BITS_PER_SECOND, onRecorded: send,
  });
  const { status, seconds } = recorder;
  const isOpen = isListening(status);
  const isPaused = status === 'paused';
  const isNearEnd = status === 'recording' && seconds >= MAX_SECONDS - WARNING_SECONDS;
  const isReviewing = sections.length > 0;
  const isStuck = !!voice && !isSending; // l'envoi a échoué, la voix attend
  const isBusy = status !== 'idle' || !!voice || isReviewing;
  useEffect(() => { onBusyChange(isBusy); }, [isBusy, onBusyChange]);
  useScreenAwake(isOpen);

  const start = async () => {
    setError(null);
    setError(await recorder.start());
  };
  const forget = () => {
    setVoice(null);
    setError(null);
  };
  const edit = (field, text) => setSections((prev) => prev.map((s) => (s.field === field ? { ...s, text } : s)));
  const remove = (field) => setSections((prev) => prev.filter((s) => s.field !== field));
  const written = sections.filter(({ text }) => text.trim());
  const addAll = () => {
    written.forEach(({ field, text }) => onAdd(field, `${text.trim()}\n${aiMention()}`));
    setSections([]);
    toast.success('Ajouté à la suite de vos notes, à relire');
  };

  return (
    <AiGate feature="ai_media_enabled">
      {/* Micro ouvert : le chrono reste en vue pendant que le médecin écrit plus haut. */}
      <Card className={cn(isOpen && 'sticky bottom-2 z-10 shadow-lg max-md:bottom-24')}>
        <CardContent className="space-y-3 p-4">
          {!isReviewing && !isStuck && (
            <VoiceBar
              recorder={recorder} isSending={isSending} onStart={start} startLabel="Commencer l'écoute"
              title={isPaused ? `En pause, ${formatTime(seconds)}`
                : isOpen ? `Enregistrement en cours, ${formatTime(seconds)}`
                  : isSending ? "L'IA range ce qui a été dit" : 'Écouter la consultation'}
              hint={isPaused ? "Rien n'est enregistré pendant la pause."
                : isOpen ? 'Touchez le carré pour terminer.'
                  : isSending ? 'Vous pouvez continuer à écrire.' : "30 minutes au plus. L'IA range ce qui a été dit, vous relisez."}
            >
              {isPaused && <Button variant="ghost" onClick={recorder.drop}>Jeter</Button>}
              {isOpen && (
                <Button variant="outline" onClick={isPaused ? recorder.resume : recorder.pause} className={cn(!isPaused && 'max-sm:w-11 max-sm:px-0')}>
                  {isPaused ? <Play /> : <Pause />} <span className={cn(!isPaused && 'max-sm:sr-only')}>{isPaused ? 'Reprendre' : 'Pause'}</span>
                </Button>
              )}
            </VoiceBar>
          )}

          {isNearEnd && (
            <p role="status" className="rounded-2xl bg-orange-50 p-3 text-sm text-orange-900">
              Il reste moins de 2 minutes. Ensuite, l&apos;écoute s&apos;arrête seule et part à l&apos;IA.
            </p>
          )}

          {!isOpen && !isSending && !isReviewing && !isStuck && (
            <p className="text-sm text-muted-foreground">
              La voix du patient est enregistrée aussi. Elle part telle quelle chez le fournisseur d&apos;IA, puis reste
              dans le stockage privé de Base44. Demandez d&apos;abord l&apos;accord du patient et des personnes présentes.
            </p>
          )}

          {error && <VoiceError>{error}</VoiceError>}
          {isStuck && (
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => send(voice)}>Réessayer</Button>
              <Button variant="ghost" onClick={forget}>Jeter l&apos;enregistrement</Button>
            </div>
          )}

          {isReviewing && (
            <>
              <AiContentNotice>
                Proposition d&apos;une IA, à partir de ce qui a été dit. Relisez surtout les médicaments, les doses et les
                négations. Rien ne va dans l&apos;ordonnance.
              </AiContentNotice>
              {sections.map(({ field, label, text }) => (
                <section key={field} aria-label={label} className="rounded-2xl bg-secondary p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`ecoute-${field}`}>{label}</Label>
                    <Button variant="ghost" size="icon" aria-label={`Retirer : ${label}`} onClick={() => remove(field)}><X /></Button>
                  </div>
                  <Textarea
                    id={`ecoute-${field}`} value={text} onChange={(e) => edit(field, e.target.value)}
                    rows={1} className="min-h-0 resize-none bg-card py-2.5 [field-sizing:content]"
                  />
                </section>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button onClick={addAll} disabled={written.length === 0}>Ajouter à la consultation</Button>
                <Button variant="ghost" onClick={() => setSections([])}>Tout effacer</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </AiGate>
  );
}
