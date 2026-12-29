import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Stethoscope, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { ROLE_LABELS } from '../auth/RBACGuard';
import { isDoctorAccount, isNurse, postOf } from '@/lib/staff';
import { needsIdentity } from './identity';
import StartDialog from './StartDialog';

/** Gardé sur cet appareil : « ce compte n'en a pas besoin ». */
const DISMISSED_KEY = 'fluxmed_debut_masque';
const readDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
};

/**
 * Sur l'accueil, tant que FluxMed ne sait pas quel médecin utilise ce compte. Un compte ouvert
 * par erreur au secrétariat apprend comment devenir « Médecin ».
 */
export default function StartNotice() {
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const [isOpen, setIsOpen] = useState(false);
  const [dismissed, setDismissed] = useState(readDismissed);
  if (!user?.id) return null;

  const isReader = !isDoctorAccount(user);
  if (isNurse(user) || (!isReader && !needsIdentity(user)) || dismissed === user.id) return null;
  const dismiss = () => {
    setDismissed(user.id);
    try {
      localStorage.setItem(DISMISSED_KEY, user.id);
    } catch {
      // Le message reviendra à la prochaine ouverture.
    }
  };

  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border bg-card py-2 pl-4 pr-2">
      <Stethoscope className="h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-52">
        {isReader
          ? <>Vous êtes médecin ? Ce compte est en « <span>{ROLE_LABELS[postOf(user)]}</span> ». Demandez à l’administrateur le rôle « Médecin ».</>
          : <><span className="font-medium">Pour commencer</span><span className="block text-sm text-muted-foreground">Votre nom, votre numéro INAMI et votre spécialité, une seule fois.</span></>}
      </p>
      {!isReader && <Button type="button" onClick={() => setIsOpen(true)}>Commencer</Button>}
      {/* Un médecin en a besoin pour ses ordonnances ; un administrateur peut ne pas être médecin. */}
      {user.role !== 'editor' && <Button type="button" variant="ghost" size="icon" aria-label="Ne plus afficher" onClick={dismiss}><X /></Button>}
      {isOpen && <StartDialog user={user} onClose={() => setIsOpen(false)} />}
    </div>
  );
}
