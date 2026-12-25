import React, { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { deviceId, ensureAccess, OPEN, onAccessClosed, readSeance, saveSeance } from '@/lib/access';
import { appParams } from '@/lib/app-params';
import { isSessionOver } from '@/lib/sessionPurge';
import TOTPVerification from '@/components/auth/TOTPVerification';
import AppLoader from '@/components/AppLoader';
import EntryFrame from '@/components/auth/EntryFrame';
import { Button } from '@/components/ui/button';

/**
 * Ouvre l'accès aux dossiers avant d'afficher l'application, avec le code de vérification s'il en faut un.
 *
 * Le contrôle est fait par le serveur : les règles de chaque entité et les fonctions refusent un compte dont
 * l'accès est fermé (base44/shared/access.ts). Contourner cet écran ne donne donc rien à lire.
 *
 * LIMITE QUI RESTE : Base44 ne lie pas une règle d'accès à une session. Pendant qu'une séance du médecin est
 * ouverte (12 heures au plus, moins s'il se déconnecte), quelqu'un qui a volé son mot de passe et appelle l'API
 * directement passe encore, sans code. Le médecin est prévenu quand une séance s'ouvre sur un nouvel appareil,
 * mais un appel direct, sans ouvrir de séance, ne se voit pas ici.
 *
 * L'accès peut aussi se fermer pendant le travail : séance finie, double authentification activée ailleurs. Une
 * lecture donnerait alors une liste vide au lieu d'un refus. L'état est donc relu chaque minute et au réveil de
 * l'appareil ; le code se demande par-dessus la page, qui garde la saisie en cours.
 */
const CHECK_EVERY = 60_000;

/** L'accès vient de s'ouvrir : une page qui lirait trop tôt verrait des listes vides. */
async function waitUntilOpen() {
  for (let i = 0; i < 4; i += 1) {
    if ((await base44.auth.me()).acces_dossiers === OPEN) return;
    await new Promise((done) => { setTimeout(done, 300); });
  }
}

// Une nouvelle connexion ne reprend pas la séance laissée par la précédente : elle redemande le code.
let isNewLogin = appParams.tokenIsNew;

/** Vrai si le serveur a ouvert l'accès, faux s'il attend le code. */
async function askServer() {
  const ask = () => base44.functions.invoke('mfa', { action: 'open', jeton: readSeance()?.jeton, appareil: deviceId(), fresh: isNewLogin });
  // Une coupure passagère ne doit pas suffire à bloquer le médecin.
  const { data } = await ask().catch(ask);
  isNewLogin = false;
  if (data.open) saveSeance(data.seance, data.enrolled);
  return data.open === true;
}

export default function MFAGate({ children }) {
  const { isAuthenticated, user, logout } = useAuth();
  const queryClient = useQueryClient();
  // 'checking' | 'required' | 'open' | 'unavailable'
  const [state, setState] = useState('checking');
  const [attempt, setAttempt] = useState(0);
  /** Vrai dès que l'application s'est affichée : elle reste montée sous la demande de code. */
  const [isStarted, setIsStarted] = useState(false);
  const reopened = useRef(null);

  const enter = useCallback(() => {
    setIsStarted(true);
    setState('open');
    reopened.current?.();
    reopened.current = null;
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setState('checking');
      setIsStarted(false);
      return undefined;
    }
    let isStopped = false;
    const wasOpen = attempt === 0 && user?.acces_dossiers === OPEN;
    // Page rechargée pendant une séance : rien à attendre, le serveur confirme pendant que la page s'affiche.
    const isResumed = wasOpen && !isNewLogin && !!readSeance();
    if (isResumed) enter();
    (async () => {
      const isOpen = await askServer();
      if (isOpen && !wasOpen) await waitUntilOpen();
      if (isStopped) return;
      if (!isOpen) setState('required');
      else if (!isResumed) enter();
    })().catch(() => {
      // Sans réponse, rien ne s'ouvre : laisser passer suffirait à sauter le code en bloquant cette demande.
      if (!isStopped && !isResumed) setState('unavailable');
    });
    return () => { isStopped = true; };
    // `user` : seul l'état au moment de la connexion compte.
  }, [isAuthenticated, attempt, enter]);

  useEffect(() => {
    if (!isStarted) return undefined;
    /** Vrai si l'accès était fermé et ne l'est plus. */
    const stopListening = onAccessClosed(async () => {
      if (isSessionOver()) return false;
      const me = await base44.auth.me();
      const seance = readSeance();
      const isClosed = me.acces_dossiers !== OPEN;
      if (!isClosed && seance && seance.enrolled === !!me.mfa_enabled) return false;
      const isOpen = await askServer().catch((error) => {
        // Accès encore ouvert : le médecin continue, la question sera reposée dans une minute.
        if (!isClosed) throw error;
        return null;
      });
      if (!isOpen) {
        setState(isOpen === null ? 'unavailable' : 'required');
        await new Promise((done) => { reopened.current = done; });
      }
      if (!isClosed && isOpen) return false;
      await waitUntilOpen();
      // Ce qui a été lu pendant la fermeture est peut-être vide à tort.
      queryClient.invalidateQueries();
      return true;
    });
    const check = () => { if (!document.hidden) ensureAccess().catch(() => {}); };
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener('visibilitychange', check);
    return () => {
      stopListening();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [isStarted, queryClient]);

  // Non authentifié : AuthenticatedApp gère le chargement et la connexion.
  if (!isAuthenticated) return children;

  // Rien n'est affiché avant la réponse : l'application ne lirait que des listes vides.
  if (state === 'checking') return <AppLoader label="Vérification de la session" />;

  const screen = state === 'required' ? (
    <TOTPVerification
      isBack={isStarted}
      onSuccess={({ seance }) => { saveSeance(seance, true); enter(); }}
      onCancel={() => logout()}
    />
  ) : state === 'unavailable' && (
    <EntryFrame
      title="La double authentification ne répond pas"
      intro="FluxMed ne peut pas vérifier si votre compte demande un code. Réessayez dans un instant, ou prévenez l'administrateur du cabinet."
    >
      <div className="grid gap-3">
        <Button size="lg" className="h-[3.375rem] rounded-2xl text-lg" onClick={() => { if (!isStarted) setState('checking'); setAttempt((n) => n + 1); }}>Réessayer</Button>
        <Button size="lg" variant="outline" className="h-[3.375rem] rounded-2xl text-lg" onClick={() => logout()}>Se déconnecter</Button>
      </div>
    </EntryFrame>
  );

  if (!isStarted) return screen;
  return (
    <>
      <Fragment key="app">{children}</Fragment>
      {screen && <Cover>{screen}</Cover>}
    </>
  );
}

/** Couvre la page sans la fermer, même si une fenêtre y est ouverte. */
function Cover({ children }) {
  const stay = (event) => event.preventDefault();
  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onEscapeKeyDown={stay}
          onInteractOutside={stay}
          className="fixed inset-0 z-50 overflow-y-auto bg-background focus:outline-none"
        >
          <DialogPrimitive.Title className="sr-only">Vérification</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
