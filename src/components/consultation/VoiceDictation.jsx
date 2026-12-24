import React, { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Mic, Square, Loader2, AlertTriangle } from 'lucide-react';
import { AiContentNotice, AiGate, aiMention } from '@/components/ai/AiGate';
import { askAiAboutFile, IN_LANGUAGE, isAiRefusal, requireFileConsent } from '@/lib/ai';

const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * Dictée transcrite par IA. Le texte reste une proposition : `onTranscript` n'est
 * appelé qu'après relecture, avec le texte corrigé et la mention d'origine.
 */
export default function VoiceDictation({ onTranscript, targetField = null, patient = null }) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);
  const [recordingTime, setRecordingTime] = useState(0);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const timerRef = useRef(null);
  const closedRef = useRef(false);

  useEffect(() => {
    closedRef.current = false;
    return () => {
      // Panneau fermé pendant l'enregistrement : la voix est jetée, pas envoyée
      closedRef.current = true;
      clearInterval(timerRef.current);
      if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    };
  }, []);

  const startRecording = async () => {
    setError(null);
    try {
      // Un refus du patient se dit avant d'enregistrer sa voix, pas après.
      await requireFileConsent(patient);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const stopMicrophone = () => stream.getTracks().forEach(track => track.stop());
      if (closedRef.current) return stopMicrophone();

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4'
      });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      mediaRecorder.onstop = () => {
        stopMicrophone();
        clearInterval(timerRef.current);
        if (!closedRef.current && audioChunksRef.current.length > 0) processAudio();
      };

      mediaRecorder.start(1000); // Collecter des chunks toutes les secondes
      setIsRecording(true);
      setRecordingTime(0);
      timerRef.current = setInterval(() => setRecordingTime(prev => prev + 1), 1000);
    } catch (err) {
      console.error('Micro :', err);
      setError(isAiRefusal(err) ? err.message : "Le micro n'est pas accessible. Vérifiez l'autorisation du navigateur.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const processAudio = async () => {
    setIsProcessing(true);
    try {
      const type = mediaRecorderRef.current?.mimeType || 'audio/webm';
      const file = new File(audioChunksRef.current, `dictee.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type });
      const answer = await askAiAboutFile({
        purpose: 'transcription de dictée',
        patient,
        files: [file],
        prompt: `Transcris cette dictée médicale ${IN_LANGUAGE}, mot pour mot, en paragraphes clairs.
Corrige seulement l'orthographe. N'ajoute, ne résume et n'interprète rien.
Si un passage est inaudible, écris [inaudible].${targetField ? `\nRubrique dictée : ${targetField}.` : ''}`,
        schema: {
          type: 'object',
          properties: { transcription: { type: 'string' } },
          required: ['transcription']
        }
      });
      const text = answer?.transcription?.trim();
      if (!text) throw new Error('réponse vide');
      setTranscript(prev => [prev, text].filter(Boolean).join('\n'));
    } catch (err) {
      console.error('Transcription :', err?.message);
      setError(isAiRefusal(err)
        ? err.message
        : "La transcription n'a pas abouti. Rien n'a été ajouté à la consultation.");
    } finally {
      audioChunksRef.current = [];
      setIsProcessing(false);
    }
  };

  const acceptTranscript = () => {
    onTranscript?.(`${transcript.trim()}\n${aiMention()}`);
    setTranscript('');
  };

  return (
    <AiGate feature="ai_media_enabled">
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex items-center gap-4">
            {isProcessing ? (
              <div className="w-14 h-14 shrink-0 rounded-full bg-sidebar flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : (
              <Button
                onClick={isRecording ? stopRecording : startRecording}
                variant={isRecording ? 'destructive' : 'default'}
                className="rounded-full w-14 h-14 shrink-0 p-0 [&_svg]:size-6"
                aria-label={isRecording ? "Arrêter l'enregistrement" : 'Commencer la dictée'}
              >
                {isRecording ? <Square /> : <Mic />}
              </Button>
            )}

            <div className="min-w-0 flex-1" aria-live="polite">
              <p className="font-semibold">
                {isRecording ? `Enregistrement en cours, ${formatTime(recordingTime)}` : isProcessing ? 'Transcription en cours...' : 'Dictée vocale'}
              </p>
              <p className="text-sm text-muted-foreground">
                {isRecording
                  ? 'Touchez le carré pour terminer.'
                  : targetField ? `Le texte ira dans « ${targetField} » après votre relecture.` : 'Le texte sera ajouté après votre relecture.'}
              </p>
            </div>
          </div>

          <p className="text-sm text-muted-foreground">
            La voix part telle quelle chez le fournisseur d&apos;IA. Évitez de dicter le nom du patient.
          </p>

          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-800">
              <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          {transcript && (
            <div className="space-y-3">
              <AiContentNotice>Texte transcrit par une IA. Relisez surtout les noms de médicaments, les doses et les négations.</AiContentNotice>
              <div className="space-y-1">
                <Label htmlFor="dictee-texte">Transcription à relire</Label>
                <Textarea
                  id="dictee-texte"
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  rows={5}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={acceptTranscript} disabled={!transcript.trim() || isRecording || isProcessing}>
                  Ajouter à la consultation
                </Button>
                <Button variant="ghost" onClick={() => setTranscript('')}>Effacer</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </AiGate>
  );
}
