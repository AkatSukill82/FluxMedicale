import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import EntryFrame, { EntryNotice } from '@/components/auth/EntryFrame';
import { Button } from '@/components/ui/button';
import { IDLE_MINUTES } from '@/lib/inactivity';
import CodeStep from './CodeStep';
import { EmailField, PasswordField, SubmitButton, TextButton } from './fields';
import { hasHostedLogin } from './paths';
import { explain, hasOpenSession, needsCode, openGoogleLogin, openHostedLogin, proceed, resendCode, signIn } from './session';

const LINK = 'inline-flex min-h-10 items-center font-medium text-primary underline decoration-1 underline-offset-4 hover:decoration-2';

/** Pourquoi la personne arrive ici, quand elle ne l'a pas demandé. */
const REASONS = {
  inactivite: `Session fermée après ${IDLE_MINUTES} minutes sans activité, pour protéger les dossiers.`,
  deconnexion: 'La session est fermée.',
  fin: 'Votre session a pris fin. Connectez-vous pour continuer.',
  'mot-de-passe': 'Votre mot de passe est changé. Connectez-vous avec le nouveau.',
};

/** Le motif quitte l'adresse aussitôt lu : recharger la page ne le répète pas. */
function takeReason(location) {
  const reason = location.state?.reason || new URLSearchParams(location.search).get('motif');
  if (location.search) window.history.replaceState(window.history.state, '', location.pathname);
  return REASONS[reason] || null;
}

const GoogleMark = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.500c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z" />
    <path fill="#4285F4" d="M46.980 24.550c0-1.570-.150-3.090-.380-4.550H24v9.020h12.940c-.580 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z" />
    <path fill="#FBBC05" d="M10.530 28.590c-.480-1.450-.760-2.990-.760-4.590s.270-3.140.760-4.590l-7.980-6.190C.920 16.460 0 20.120 0 24c0 3.880.920 7.540 2.560 10.780l7.970-6.190z" />
    <path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z" />
  </svg>
);

/** Au doigt, le clavier de la tablette cacherait la moitié de la page dès l'arrivée. */
const hasKeyboard = () => window.matchMedia('(pointer: fine)').matches;

export default function Login() {
  const location = useLocation();
  const [reason, setReason] = useState(() => takeReason(location));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState({});
  const [error, setError] = useState(null);
  const [refusals, setRefusals] = useState(0);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('password'); // ou 'code'
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  // Session encore ouverte (retour en arrière, favori) : rien à redemander. Avec un
  // motif, FluxMed vient de la refuser : y retourner tournerait en rond.
  useEffect(() => {
    if (!reason) hasOpenSession().then((open) => open && window.location.replace('/Dashboard'));
    // Une seule fois, à l'arrivée sur la page.
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const address = email.trim();
    const gaps = {
      email: address ? null : 'Entrez votre adresse e-mail.',
      password: password ? null : 'Entrez votre mot de passe.',
    };
    setMissing(gaps);
    setError(null);
    setReason(null);
    if (gaps.email || gaps.password) {
      (gaps.email ? emailRef : passwordRef).current.focus();
      return;
    }
    setBusy(true);
    try {
      proceed(await signIn(address, password));
    } catch (failure) {
      setBusy(false);
      if (needsCode(failure)) {
        resendCode(address).catch(() => {});
        setStep('code');
        return;
      }
      setError(explain(failure, 'Adresse e-mail ou mot de passe incorrect.'));
      if (failure?.status && failure.status < 429) {
        setRefusals((count) => count + 1);
        setPassword('');
        passwordRef.current?.focus();
      }
    }
  };

  if (step === 'code') {
    return (
      <EntryFrame title="Confirmez votre adresse" intro={<>Un code vient d&apos;être envoyé à <strong className="font-semibold text-foreground">{email.trim()}</strong>.</>}>
        <CodeStep email={email.trim()} password={password} onBack={() => setStep('password')} />
      </EntryFrame>
    );
  }

  return (
    <EntryFrame title="Se connecter">
      <EntryNotice>{reason}</EntryNotice>
      <EntryNotice tone="error">
        {error && <>{error}{refusals > 1 && " Si vous utilisez d'habitude Google, choisissez le bouton plus bas."}</>}
      </EntryNotice>

      <form onSubmit={submit} noValidate className="space-y-5">
        <EmailField ref={emailRef} name="email" value={email} onChange={(e) => setEmail(e.target.value)} error={missing.email} autoFocus={hasKeyboard()} />
        <div>
          <PasswordField ref={passwordRef} name="password" value={password} onChange={(e) => setPassword(e.target.value)} error={missing.password} />
          <Link to="/mot-de-passe-oublie" state={{ email: email.trim() }} className={`${LINK} mt-1`}>Mot de passe oublié ?</Link>
        </div>
        <SubmitButton busy={busy}>Se connecter</SubmitButton>
      </form>

      <Button variant="outline" size="lg" className="mt-3 h-[3.375rem] w-full rounded-2xl text-lg" onClick={openGoogleLogin}>
        <GoogleMark /> Continuer avec Google
      </Button>

      <div className="mt-6 border-t pt-4">
        <p>Invité par votre cabinet ? <Link to="/premiere-connexion" className={LINK}>Première connexion</Link></p>
        {hasHostedLogin() && <TextButton className="font-normal text-muted-foreground" onClick={openHostedLogin}>Se connecter autrement</TextButton>}
      </div>
    </EntryFrame>
  );
}
