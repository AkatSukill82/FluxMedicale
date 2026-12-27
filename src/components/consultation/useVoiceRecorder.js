import { useEffect, useRef, useState } from 'react';
import { isAiRefusal, requireFileConsent } from '@/lib/ai';

/** Micro ouvert, même en pause. */
export const isListening = (status) => status === 'recording' || status === 'paused';

/**
 * Le micro de la dictée et de l'écoute. La voix reste en mémoire, jamais écrite sur l'appareil,
 * et elle est jetée si l'écran se ferme avant la fin.
 *
 * @param {object} options
 * @param {object} options.patient      son accord est vérifié avant d'ouvrir le micro
 * @param {(patient: object) => string | null} [options.refusalOf] accord nécessaire, celui des dictées par défaut
 * @param {string} options.fileName     sans terminaison
 * @param {number} [options.maxSeconds] arrêt automatique, pauses non comptées
 * @param {(voice: File) => void} options.onRecorded  à l'arrêt, sauf si la voix est jetée
 */
export default function useVoiceRecorder({ patient, fileName, maxSeconds = Infinity, audioBitsPerSecond, refusalOf, onRecorded }) {
  const [status, setStatus] = useState('idle'); // idle, starting, recording ou paused
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef(null);
  const isDroppedRef = useRef(false);
  const onRecordedRef = useRef(onRecorded);
  onRecordedRef.current = onRecorded;

  const stop = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  };
  const drop = () => {
    isDroppedRef.current = true;
    stop();
  };

  useEffect(() => {
    isDroppedRef.current = false;
    return drop;
  }, []);

  useEffect(() => {
    if (status !== 'recording') return undefined;
    // Compté à l'horloge : un onglet caché ralentit les minuteries.
    const since = Date.now() - seconds * 1000;
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - since) / 1000);
      setSeconds(elapsed);
      if (elapsed >= maxSeconds) stop();
    }, 500);
    return () => clearInterval(timer);
  }, [status]);

  /** Ouvre le micro. Renvoie ce qui l'empêche, en une phrase, ou null. */
  const start = async () => {
    let stream;
    const closeMicrophone = () => stream?.getTracks().forEach((track) => track.stop());
    isDroppedRef.current = false;
    setStatus('starting');
    try {
      // Un refus du patient se dit avant d'enregistrer sa voix, pas après.
      await requireFileConsent(patient, refusalOf);
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (isDroppedRef.current) {
        closeMicrophone();
        return null;
      }
      const recorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4',
        audioBitsPerSecond,
      });
      const chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        closeMicrophone();
        setStatus('idle');
        if (isDroppedRef.current || chunks.length === 0) return;
        const type = recorder.mimeType || 'audio/webm';
        onRecordedRef.current(new File(chunks, [fileName, type.includes('mp4') ? 'mp4' : 'webm'].join('.'), { type }));
      };
      recorder.start(1000); // Collecter des chunks toutes les secondes
      recorderRef.current = recorder;
      setSeconds(0);
      setStatus('recording');
      return null;
    } catch (err) {
      closeMicrophone();
      setStatus('idle');
      if (isAiRefusal(err)) return err.message;
      console.error('Micro :', err?.name);
      return "Le micro n'est pas accessible. Vérifiez l'autorisation du navigateur.";
    }
  };

  const pause = () => {
    recorderRef.current.pause();
    setStatus('paused');
  };
  const resume = () => {
    recorderRef.current.resume();
    setStatus('recording');
  };

  return { status, seconds, start, pause, resume, stop, drop };
}
