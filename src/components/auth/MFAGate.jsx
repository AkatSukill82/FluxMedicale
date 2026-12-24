import React, { useEffect, useState, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import TOTPVerification from '@/components/auth/TOTPVerification';
import AppLoader from '@/components/AppLoader';
import EntryFrame from '@/components/auth/EntryFrame';
import { Button } from '@/components/ui/button';

/**
 * Exige le second facteur avant de laisser accéder à l'application.
 *
 * Sans cette porte, l'enrôlement TOTP existait mais n'était jamais demandé :
 * un facteur qu'on ne présente pas ne protège rien.
 *
 * LIMITE ASSUMÉE : la session est émise par Base44, qui ne connaît pas ce
 * second facteur. Ce garde est donc côté client, et quelqu'un qui contrôle le
 * navigateur peut le contourner en appelant l'API directement. Il protège
 * l'accès opportuniste — poste laissé ouvert, jeton récupéré — et non un
 * attaquant déterminé. L'application d'un MFA non contournable relève du
 * fournisseur d'identité.
 *
 * Le marqueur de vérification vit en sessionStorage : il disparaît à la
 * fermeture de l'onglet, et n'est pas partagé entre onglets.
 */
const VERIFIED_KEY = 'fluxmed_mfa_verified_at';
const MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 h

function hasFreshVerification() {
  try {
    const ts = Number(sessionStorage.getItem(VERIFIED_KEY));
    return Number.isFinite(ts) && ts > 0 && Date.now() - ts < MAX_AGE_MS;
  } catch {
    return false;
  }
}

export default function MFAGate({ children }) {
  const { isAuthenticated, logout } = useAuth();
  // 'checking' | 'not_enrolled' | 'required' | 'verified' | 'unavailable'
  const [state, setState] = useState('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) {
      setState('checking');
      return undefined;
    }

    let cancelled = false;

    const check = async () => {
      if (hasFreshVerification()) {
        if (!cancelled) setState('verified');
        return;
      }
      try {
        // Une coupure passagère ne doit pas suffire à sauter le second facteur.
        const askStatus = () => base44.functions.invoke('mfa', { action: 'status' });
        const res = await askStatus().catch(askStatus);
        const data = res?.data ?? res;
        if (cancelled) return;
        setState(data?.enrolled ? 'required' : 'not_enrolled');
      } catch {
        // Statut indéterminable : on demande un nouvel essai. Laisser passer ici
        // suffirait à sauter le second facteur en bloquant cette requête.
        if (!cancelled) setState('unavailable');
      }
    };

    check();
    return () => { cancelled = true; };
  }, [isAuthenticated, attempt]);

  const handleSuccess = useCallback(() => {
    try {
      sessionStorage.setItem(VERIFIED_KEY, String(Date.now()));
    } catch {
      // Stockage indisponible : la vérification vaudra pour ce rendu seulement.
    }
    setState('verified');
  }, []);

  // Non authentifié : AuthenticatedApp gère le chargement et la connexion.
  if (!isAuthenticated) return children;

  // Rien n'est affiché avant la réponse : monter l'application ici laisserait
  // voir des données patient avant le second facteur.
  if (state === 'checking') {
    return <AppLoader label="Vérification de la session" />;
  }
  if (state === 'unavailable') {
    return (
      <EntryFrame
        title="La double authentification ne répond pas"
        intro="FluxMed ne peut pas vérifier si votre compte demande un code. Réessayez dans un instant, ou prévenez l'administrateur du cabinet."
      >
        <div className="grid gap-3">
          <Button size="lg" className="h-[3.375rem] rounded-2xl text-lg" onClick={() => { setState('checking'); setAttempt((n) => n + 1); }}>Réessayer</Button>
          <Button size="lg" variant="outline" className="h-[3.375rem] rounded-2xl text-lg" onClick={() => logout()}>Se déconnecter</Button>
        </div>
      </EntryFrame>
    );
  }
  if (state === 'required') {
    return <TOTPVerification onSuccess={handleSuccess} onCancel={() => logout()} />;
  }

  return children;
}