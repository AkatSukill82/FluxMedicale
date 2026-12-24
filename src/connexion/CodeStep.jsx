import React, { useState } from 'react';
import { EntryNotice } from '@/components/auth/EntryFrame';
import { CodeField, SubmitButton, TextButton } from './fields';
import { explain, proceed, resendCode, signIn, verifyCode } from './session';

/** Confirme l'adresse e-mail avec le code reçu, puis ouvre FluxMed. */
export default function CodeStep({ email, password, onBack }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [resent, setResent] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (code.length < 6) {
      setError('Entrez les 6 chiffres du code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await verifyCode(email, code);
      proceed(result?.access_token || result?.mfa_required ? result : await signIn(email, password));
    } catch (failure) {
      setError(explain(failure, "Ce code n'est pas valable ou n'est plus actif. Demandez-en un nouveau."));
      setCode('');
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    setResent(false);
    try {
      await resendCode(email);
      setResent(true);
    } catch (failure) {
      setError(explain(failure, "Le code n'a pas pu être renvoyé. Réessayez dans un instant."));
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <EntryNotice tone="error">{error}</EntryNotice>
      {resent && !error && <EntryNotice>Un nouveau code est en route. Le précédent ne fonctionne plus.</EntryNotice>}
      <CodeField value={code} onChange={setCode} autoFocus hint="Rien reçu ? Regardez aussi dans les courriers indésirables." />
      <SubmitButton busy={busy}>Ouvrir FluxMed</SubmitButton>
      <div className="flex flex-wrap justify-between gap-x-6">
        <TextButton onClick={resend}>Renvoyer le code</TextButton>
        <TextButton onClick={onBack}>Changer d&apos;adresse</TextButton>
      </div>
    </form>
  );
}
