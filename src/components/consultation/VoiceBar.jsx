import React from 'react';
import { AlertTriangle, Loader2, Mic, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isListening } from './useVoiceRecorder';

export const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/** Le bouton du micro et, à côté, où on en est. `children` : les gestes possibles à ce moment. */
export function VoiceBar({ recorder, isSending, onStart, startLabel, title, hint, children }) {
  const isOpen = isListening(recorder.status);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {isSending ? (
        <div className="w-14 h-14 shrink-0 rounded-full bg-sidebar flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : (
        <Button
          onClick={isOpen ? recorder.stop : onStart}
          disabled={recorder.status === 'starting'}
          variant={isOpen ? 'destructive' : 'default'}
          className="rounded-full w-14 h-14 shrink-0 p-0 [&_svg]:size-6"
          aria-label={isOpen ? "Arrêter l'enregistrement" : startLabel}
        >
          {isOpen ? <Square /> : <Mic />}
        </Button>
      )}
      {/* Le chrono n'est pas lu à voix haute à chaque seconde. */}
      <div className="min-w-40 flex-1" aria-live={isOpen ? 'off' : 'polite'}>
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

export function VoiceError({ children }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-800">
      <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}
