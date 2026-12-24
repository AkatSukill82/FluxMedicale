import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import EntryFrame, { EntryNotice } from '@/components/auth/EntryFrame';
import CodeStep from './CodeStep';
import { EmailField, MIN_PASSWORD, PasswordField, SubmitButton, passwordProblem } from './fields';
import { explain, register } from './session';

/** Une invitation ne crée pas de mot de passe : la personne le choisit ici, puis confirme son adresse. */
export default function FirstLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problems, setProblems] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const address = email.trim();

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const found = {
      email: /^\S+@\S+\.\S+$/.test(address) ? null : "Entrez l'adresse e-mail qui a reçu l'invitation.",
      password: passwordProblem(password),
    };
    setProblems(found);
    setError(null);
    if (found.email || found.password) {
      (found.email ? emailRef : passwordRef).current.focus();
      return;
    }
    setBusy(true);
    try {
      await register(address, password);
      setCodeSent(true);
    } catch (failure) {
      setError(explain(failure, "Le compte n'a pas pu être créé. Vérifiez l'adresse, ou demandez une nouvelle invitation."));
    } finally {
      setBusy(false);
    }
  };

  if (codeSent) {
    return (
      <EntryFrame
        title="Entrez le code reçu"
        intro={<>Envoyé à <strong className="font-semibold text-foreground">{address}</strong>. Si cette adresse a déjà un compte, aucun code n&apos;arrive : <Link to="/connexion" className="font-medium text-primary underline underline-offset-4">connectez-vous</Link>.</>}
      >
        <CodeStep email={address} password={password} onBack={() => setCodeSent(false)} />
      </EntryFrame>
    );
  }

  return (
    <EntryFrame title="Première connexion" intro="Votre cabinet vous a invité par e-mail. Choisissez votre mot de passe.">
      <EntryNotice tone="error">{error}</EntryNotice>
      <form onSubmit={submit} noValidate className="space-y-5">
        <EmailField ref={emailRef} name="email" value={email} onChange={(e) => setEmail(e.target.value)} error={problems.email} hint="Celle qui a reçu l'invitation." />
        <PasswordField
          ref={passwordRef} name="new-password" label="Nouveau mot de passe" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)}
          error={problems.password} hint={`Au moins ${MIN_PASSWORD} caractères. Une courte phrase se retient bien.`}
        />
        <SubmitButton busy={busy}>Recevoir mon code</SubmitButton>
      </form>
      <Link to="/connexion" className="mt-4 inline-flex min-h-10 items-center font-medium text-primary underline decoration-1 underline-offset-4 hover:decoration-2">J&apos;ai déjà un compte</Link>
    </EntryFrame>
  );
}
