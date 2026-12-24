import React from 'react';
import EntryFrame from '@/components/auth/EntryFrame';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';

export default function UserNotRegisteredError() {
  const { logout } = useAuth();
  return (
    <EntryFrame
      title="Ce compte n'a pas accès"
      intro="FluxMed ne le connaît pas. Demandez une invitation à l'administrateur du cabinet, ou essayez avec une autre adresse."
    >
      <Button size="lg" className="h-[3.375rem] w-full rounded-2xl text-lg" onClick={() => logout()}>Changer de compte</Button>
    </EntryFrame>
  );
}
