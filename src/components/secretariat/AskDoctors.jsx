import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { plainError } from '@/lib/plainError';
import { callSecretariat, useBillingDoctors } from './secretariat';

/** Le secrétariat demande à un médecin de pouvoir envoyer ses attestations. Lui seul décide, dans son profil. */
export default function AskDoctors({ user }) {
  const { others } = useBillingDoctors(user);
  const [asked, setAsked] = useState([]);
  const request = useMutation({
    mutationFn: (doctor) => callSecretariat('ask_mandate', { doctor_id: doctor.id }),
    onSuccess: ({ already }, doctor) => {
      setAsked((known) => [...known, doctor.id]);
      if (already) toast.info(`Déjà demandé à Dr ${doctor.full_name} cette semaine`);
      else toast.success(`Demande envoyée à Dr ${doctor.full_name}`);
    },
    onError: (error) => toast.error("La demande n'est pas partie", { description: plainError(error) }),
  });
  if (!others.length) return null;
  return (
    <section className="space-y-2.5">
      <h2 className="text-lg font-semibold">Médecins qui ne vous ont pas autorisé</h2>
      <p className="text-sm text-muted-foreground">Leurs attestations ne sont pas dans vos listes. Chaque médecin décide lui-même, dans son profil.</p>
      <ul className="divide-y rounded-2xl border bg-card">
        {others.map((doctor) => (
          <li key={doctor.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
            <span className="min-w-0 break-words font-medium">Dr {doctor.full_name}</span>
            {asked.includes(doctor.id)
              ? <span className="shrink-0 text-sm text-muted-foreground">Demandé</span>
              : <Button variant="outline" size="sm" disabled={request.isPending} onClick={() => request.mutate(doctor)}>Demander l&apos;accord</Button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
