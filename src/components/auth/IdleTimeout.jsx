import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Lock, Clock } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import {
  IDLE_MINUTES,
  lastActivity,
  markActivity,
  onSessionEndedElsewhere,
  sessionEndedElsewhere,
  sessionLeftIdle,
} from '@/lib/inactivity';

/**
 * Déconnexion automatique après inactivité.
 *
 * Un poste de secrétariat ou de salle de consultation laissé ouvert donne accès
 * à l'ensemble des dossiers. La déconnexion passe par AuthContext.logout(), qui
 * efface aussi les données de santé mises en cache localement.
 *
 * L'horodatage de dernière activité est partagé entre onglets via localStorage :
 * travailler dans un onglet n'expire pas les autres, et un onglet oublié ne
 * déconnecte pas une session réellement active. Quand un onglet se déconnecte,
 * tous les autres le suivent.
 */
const WARNING_SECONDS = 60;
const CHECK_INTERVAL_MS = 5000;

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll', 'focus'];

export default function IdleTimeout() {
  const { isAuthenticated, logout } = useAuth();
  const [secondsLeft, setSecondsLeft] = useState(null);
  const loggingOutRef = useRef(false);
  const warning = secondsLeft !== null;

  const stayConnected = useCallback(() => {
    markActivity();
    setSecondsLeft(null);
  }, []);

  useEffect(() => {
    if (isAuthenticated) markActivity();
  }, [isAuthenticated]);

  // Effet distinct du précédent : il se relance quand l'avertissement apparaît, et
  // marquer une activité à ce moment-là annulait la déconnexion à chaque fois.
  useEffect(() => {
    if (!isAuthenticated) return undefined;

    const end = () => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      logout(sessionEndedElsewhere() ? 'deconnexion' : 'inactivite');
    };

    // Pendant l'avertissement, l'activité ordinaire ne doit pas prolonger la
    // session en silence : c'est un clic explicite qui la prolonge.
    const onActivity = () => {
      // Un geste ne doit pas rouvrir une session fermée dans un autre onglet, ni celle
      // d'une tablette restée en veille au-delà du délai : le minuteur y était arrêté.
      if (sessionEndedElsewhere() || sessionLeftIdle()) end();
      else if (!warning) markActivity();
    };
    ACTIVITY_EVENTS.forEach((evt) =>
      window.addEventListener(evt, onActivity, { passive: true }));

    const timer = setInterval(() => {
      const idleMs = Date.now() - (lastActivity() ?? Date.now());
      const remainingMs = IDLE_MINUTES * 60_000 - idleMs;

      if (sessionEndedElsewhere() || remainingMs <= 0) {
        clearInterval(timer);
        end();
      } else if (remainingMs <= WARNING_SECONDS * 1000) {
        setSecondsLeft(Math.ceil(remainingMs / 1000));
      } else {
        setSecondsLeft(null);
      }
    }, warning ? 1000 : CHECK_INTERVAL_MS);
    const stopListening = onSessionEndedElsewhere(end);

    return () => {
      clearInterval(timer);
      stopListening();
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, onActivity));
    };
  }, [isAuthenticated, warning, logout]);

  if (!isAuthenticated || secondsLeft === null) return null;

  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent className="max-w-sm" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-12 h-12 shrink-0 bg-orange-100 rounded-full flex items-center justify-center">
              <Lock className="w-6 h-6 text-orange-600" />
            </div>
            <div>
              <DialogTitle>Session sur le point d&apos;expirer</DialogTitle>
              <DialogDescription>
                Vous allez être déconnecté pour inactivité.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex items-center justify-center gap-2 py-4 text-3xl font-mono text-orange-700">
          <Clock className="w-6 h-6" />
          {secondsLeft}s
        </div>

        <p className="text-sm text-slate-600">
          La saisie en cours s'efface de ce poste. Une consultation commencée reste en brouillon dans le dossier.
          Les consultations faites hors ligne restent en attente d&apos;envoi.
        </p>

        <div className="flex gap-3 pt-2">
          <Button variant="outline" className="flex-1" onClick={() => logout()}>
            Se déconnecter
          </Button>
          <Button className="flex-1" onClick={stayConnected}>
            Rester connecté
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
