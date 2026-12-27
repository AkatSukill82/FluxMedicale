import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import VisitListening from './VisitListening';
import VoiceDictation from './VoiceDictation';

/** Un choix parmi deux, sur une ligne. */
function Choices({ options, value, onChange, disabled }) {
  return options.map(([key, label]) => (
    <Button key={key} size="sm" variant={value === key ? 'default' : 'outline'} aria-pressed={value === key} disabled={disabled} onClick={() => onChange(key)}>
      {label}
    </Button>
  ));
}

const MODES = [['dictate', 'Dicter une rubrique'], ['listen', 'Écouter la consultation']];
const DICTATED = [['anamnese', 'Anamnèse'], ['examen_clinique', 'Examen clinique']];

/**
 * La voix dans la consultation : dicter une rubrique, ou écouter toute la visite.
 *
 * @param {(field: string, text: string) => void} onAdd  ajoute à la suite de la saisie
 * @param {(isBusy: boolean) => void} onBusyChange  une voix, ou un texte pas encore ajouté, serait perdu
 */
export default function VoicePanel({ patient, onAdd, onBusyChange }) {
  const [mode, setMode] = useState('dictate');
  const [voiceField, setVoiceField] = useState('anamnese');
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => {
    onBusyChange(isBusy);
    return () => onBusyChange(false);
  }, [isBusy, onBusyChange]);

  // Sans cadre commun : la carte de l'écoute reste en vue tant que la note est à l'écran.
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {/* Changer pendant l'enregistrement jetterait la voix. */}
        <Choices options={MODES} value={mode} onChange={setMode} disabled={isBusy} />
      </div>
      {mode === 'listen' ? (
        <VisitListening patient={patient} onAdd={onAdd} onBusyChange={setIsBusy} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Dicter dans :</span>
            <Choices options={DICTATED} value={voiceField} onChange={setVoiceField} />
          </div>
          <VoiceDictation
            patient={patient}
            targetField={voiceField === 'anamnese' ? 'Anamnèse' : 'Examen clinique'}
            onBusyChange={setIsBusy}
            // La transcription arrive après coup : on complète le texte actuel,
            // pas celui du début de l'enregistrement.
            onTranscript={(text) => onAdd(voiceField, text)}
          />
        </>
      )}
    </>
  );
}
