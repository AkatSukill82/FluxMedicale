import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AiContentNotice, AiGate, aiMention } from '@/components/ai/AiGate';
import { askAiAboutFile, IN_LANGUAGE, isAiRefusal } from '@/lib/ai';
import { formatTime, VoiceBar, VoiceError } from './VoiceBar';
import useVoiceRecorder from './useVoiceRecorder';

/**
 * Dictée transcrite par IA. Le texte reste une proposition : `onTranscript` n'est
 * appelé qu'après relecture, avec le texte corrigé et la mention d'origine.
 * `onBusyChange` dit si une voix ou un texte pas encore ajouté serait perdu.
 */
export default function VoiceDictation({ onTranscript, onBusyChange, targetField = null, patient = null }) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);

  const processAudio = async (file) => {
    setIsProcessing(true);
    try {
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
      setIsProcessing(false);
    }
  };

  const recorder = useVoiceRecorder({ patient, fileName: 'dictee', onRecorded: processAudio });
  const isRecording = recorder.status === 'recording';
  const isBusy = recorder.status !== 'idle' || isProcessing || !!transcript;
  useEffect(() => { onBusyChange?.(isBusy); }, [isBusy, onBusyChange]);

  const startRecording = async () => {
    setError(null);
    setError(await recorder.start());
  };

  const acceptTranscript = () => {
    onTranscript?.(`${transcript.trim()}\n${aiMention()}`);
    setTranscript('');
  };

  return (
    <AiGate feature="ai_media_enabled">
      <Card>
        <CardContent className="space-y-4 p-4">
          <VoiceBar
            recorder={recorder} isSending={isProcessing} onStart={startRecording} startLabel="Commencer la dictée"
            title={isRecording ? `Enregistrement en cours, ${formatTime(recorder.seconds)}` : isProcessing ? 'Transcription en cours...' : 'Dictée vocale'}
            hint={isRecording
              ? 'Touchez le carré pour terminer.'
              : targetField ? `Le texte ira dans « ${targetField} » après votre relecture.` : 'Le texte sera ajouté après votre relecture.'}
          />

          <p className="text-sm text-muted-foreground">
            La voix part telle quelle chez le fournisseur d&apos;IA. Évitez de dicter le nom du patient.
          </p>

          {error && <VoiceError>{error}</VoiceError>}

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
