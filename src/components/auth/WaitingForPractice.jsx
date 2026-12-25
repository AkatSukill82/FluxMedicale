import React from 'react';
import EntryFrame from '@/components/auth/EntryFrame';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';

/** Compte de secrétariat qui n'est encore dans aucun cabinet. Les règles du serveur lui ferment tout, elles aussi. */
export default function WaitingForPractice({ onRetry }) {
  const { logout } = useAuth();
  return (
    <EntryFrame
      title="Votre compte attend son cabinet"
      intro="L'administrateur doit encore vous y ajouter : Utilisateurs, onglet « Cabinets », puis « Choisir qui y travaille ». Un médecin du cabinet doit ensuite accepter."
    >
      <Button size="lg" className="h-[3.375rem] w-full rounded-2xl text-lg" onClick={onRetry}>C&apos;est fait, réessayer</Button>
      <Button variant="ghost" className="mt-2 w-full" onClick={() => logout()}>Changer de compte</Button>
    </EntryFrame>
  );
}
