import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import EntryFrame, { EntryNotice } from '@/components/auth/EntryFrame';
import { deviceId } from '@/lib/access';
import { CodeField, SubmitButton, TextButton, TextField } from '@/connexion/fields';

const MODES = {
  totp: {
    action: 'verify',
    title: 'Code de vérification',
    intro: "Ouvrez l'application d'authentification de votre téléphone.",
    other: "Je n'ai pas mon téléphone",
    empty: 'Entrez les 6 chiffres du code.',
    isComplete: (code) => code.length === 6,
  },
  backup: {
    action: 'verify_backup_code',
    title: 'Code de secours',
    intro: "Utilisez l'un des codes reçus en activant la double authentification. Chacun ne sert qu'une fois.",
    other: 'Utiliser mon téléphone',
    empty: 'Entrez un code de secours.',
    isComplete: (code) => code.trim().length > 0,
  },
};

const refusal = ({ remaining_attempts: left, error }) => {
  if (Number.isFinite(left)) {
    if (left === 0) return 'Trop de codes faux. Le compte est bloqué 15 minutes.';
    return `Ce code n'est pas le bon. Encore ${left} essai${left > 1 ? 's' : ''}.`;
  }
  return error ? `${error}.`.replace(/\.\.$/, '.') : "Ce code n'est pas le bon.";
};

/**
 * Second facteur. Le serveur seul vérifie le code, compte les essais et bloque le
 * compte : rien ici ne pourrait l'accepter à sa place.
 *
 * @param {boolean} [isBack]  l'accès s'est fermé pendant le travail : la page attend dessous
 */
export default function TOTPVerification({ onSuccess, onCancel, isBack = false }) {
  const [mode, setMode] = useState('totp');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const fieldRef = useRef(null);
  const { action, title, intro, other, empty, isComplete } = MODES[mode];

  const switchMode = () => {
    setMode(mode === 'totp' ? 'backup' : 'totp');
    setCode('');
    setError(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!isComplete(code)) {
      setError(empty);
      fieldRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    let answer;
    try {
      const response = await base44.functions.invoke('mfa', { action, code: code.trim().toUpperCase(), appareil: deviceId() });
      answer = response?.data ?? response;
    } catch (failure) {
      answer = failure?.response?.data ?? failure?.data;
      if (!answer?.error) answer = { error: 'La vérification ne répond pas. Réessayez dans un instant' };
    }
    setBusy(false);
    if (answer?.valid === true) {
      onSuccess(answer);
      return;
    }
    setError(refusal(answer || {}));
    setCode('');
    fieldRef.current?.focus();
  };

  return (
    <EntryFrame title={title} intro={intro}>
      <EntryNotice>{isBack && !error && "Votre accès s'est fermé. Votre saisie vous attend."}</EntryNotice>
      <EntryNotice tone="error">{error}</EntryNotice>
      <form key={mode} onSubmit={submit} noValidate className="space-y-5">
        {mode === 'totp'
          ? <CodeField ref={fieldRef} value={code} onChange={setCode} autoFocus hint="Le code change toutes les 30 secondes." />
          : <TextField ref={fieldRef} label="Code de secours" value={code} onChange={setCode} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} />}
        <SubmitButton busy={busy}>Ouvrir FluxMed</SubmitButton>
      </form>
      <div className="mt-4 flex flex-wrap justify-between gap-x-6">
        <TextButton onClick={switchMode}>{other}</TextButton>
        <TextButton onClick={onCancel}>Se déconnecter</TextButton>
      </div>
    </EntryFrame>
  );
}
