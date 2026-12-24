import React, { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import EntryFrame, { EntryNotice } from '@/components/auth/EntryFrame';
import { Button } from '@/components/ui/button';
import { EmailField, MIN_PASSWORD, PasswordField, SubmitButton, passwordProblem } from './fields';
import { explain, requestPasswordReset, resetPassword } from './session';

const BackToLogin = () => (
  <Link to="/connexion" className="mt-4 inline-flex min-h-10 items-center font-medium text-primary underline decoration-1 underline-offset-4 hover:decoration-2">Retour à la connexion</Link>
);

/** Demande le lien de réinitialisation, sans dire si l'adresse a un compte. */
export function ForgottenPassword() {
  const { state } = useLocation();
  const [email, setEmail] = useState(state?.email || '');
  const [problem, setProblem] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const emailRef = useRef(null);
  const address = email.trim();

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const valid = /^\S+@\S+\.\S+$/.test(address);
    setProblem(valid ? null : 'Entrez votre adresse e-mail.');
    setError(null);
    if (!valid) {
      emailRef.current.focus();
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(address);
      setSent(true);
    } catch (failure) {
      setError(explain(failure, "L'e-mail n'a pas pu être envoyé. Réessayez dans un instant."));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <EntryFrame
        title="Regardez vos e-mails"
        intro={<>Si <strong className="font-semibold text-foreground">{address}</strong> a un compte, un lien vient d&apos;y être envoyé. Il ne fonctionne qu&apos;une fois.</>}
      >
        <p className="text-muted-foreground">Rien reçu après quelques minutes ? Regardez aussi dans les courriers indésirables.</p>
        <BackToLogin />
      </EntryFrame>
    );
  }

  return (
    <EntryFrame title="Mot de passe oublié" intro="Vous recevrez un lien pour en choisir un nouveau.">
      <EntryNotice tone="error">{error}</EntryNotice>
      <form onSubmit={submit} noValidate className="space-y-5">
        <EmailField ref={emailRef} name="email" value={email} onChange={(e) => setEmail(e.target.value)} error={problem} />
        <SubmitButton busy={busy}>Recevoir le lien</SubmitButton>
      </form>
      <BackToLogin />
    </EntryFrame>
  );
}

/** Le jeton du lien quitte l'adresse aussitôt lu : il ne reste ni dans l'historique, ni à l'écran. */
function takeResetToken() {
  const token = new URLSearchParams(window.location.search).get('token');
  if (token) window.history.replaceState(window.history.state, '', window.location.pathname);
  return token;
}

export function ResetPassword() {
  const navigate = useNavigate();
  const [token] = useState(takeResetToken);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState(null);
  const [error, setError] = useState(null);
  const [expired, setExpired] = useState(!token);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef(null);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const found = passwordProblem(password);
    setProblem(found);
    setError(null);
    if (found) {
      passwordRef.current.focus();
      return;
    }
    setBusy(true);
    try {
      await resetPassword(token, password);
      navigate('/connexion', { replace: true, state: { reason: 'mot-de-passe' } });
    } catch (failure) {
      setBusy(false);
      if (failure?.status === 422) setProblem('Ce mot de passe est refusé. Choisissez-en un autre.');
      else if (failure?.status >= 400 && failure.status < 429) setExpired(true);
      else setError(explain(failure));
    }
  };

  if (expired) {
    return (
      <EntryFrame title="Ce lien ne fonctionne plus" intro="Il a déjà servi, ou il est trop ancien.">
        <Button asChild size="lg" className="h-[3.375rem] w-full rounded-2xl text-lg"><Link to="/mot-de-passe-oublie">Demander un nouveau lien</Link></Button>
        <BackToLogin />
      </EntryFrame>
    );
  }

  return (
    <EntryFrame title="Nouveau mot de passe" intro="Vos autres appareils seront déconnectés.">
      <EntryNotice tone="error">{error}</EntryNotice>
      <form onSubmit={submit} noValidate className="space-y-5">
        <PasswordField
          ref={passwordRef} name="new-password" label="Nouveau mot de passe" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)}
          error={problem} hint={`Au moins ${MIN_PASSWORD} caractères. Une courte phrase se retient bien.`}
        />
        <SubmitButton busy={busy}>Enregistrer</SubmitButton>
      </form>
    </EntryFrame>
  );
}
