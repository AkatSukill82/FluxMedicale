import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { checkInami, formatInami, inamiDigits } from '@/lib/inami';
import { plainError } from '@/lib/plainError';
import { saveInami } from './identity';

/** L'administrateur encode ou corrige le numéro INAMI d'un médecin du cabinet. */
export default function DoctorNumber({ user }) {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(user.numero_inami || '');
  const [number, setNumber] = useState(saved);
  const { error, warning } = checkInami(number);
  const note = inamiDigits(number).length >= 11 && (error || warning);

  const save = useMutation({
    mutationFn: () => saveInami(saved, number, user.id),
    onSuccess: (kept) => {
      setSaved(kept);
      setNumber(kept);
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['currentUser'] });
      toast.success('Numéro INAMI enregistré');
    },
    onError: (e) => toast.error("Le numéro n'a pas été enregistré", { description: plainError(e) }),
  });

  return (
    <div className="space-y-2">
      <Label htmlFor="medecin-inami">Numéro INAMI</Label>
      <div className="flex gap-2">
        <Input
          id="medecin-inami" inputMode="numeric" autoComplete="off" placeholder="1-23456-78-901" className="tabular"
          value={number} aria-describedby="medecin-inami-note"
          onChange={(e) => setNumber(e.target.value)} onBlur={() => setNumber(formatInami(number))}
        />
        <Button type="button" variant="outline" disabled={!!error || save.isPending || inamiDigits(number) === inamiDigits(saved)} onClick={() => save.mutate()}>
          {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
      </div>
      <p id="medecin-inami-note" className={`text-sm ${note && error ? 'text-destructive' : 'text-muted-foreground'}`}>
        {note || 'Il figure sur ses ordonnances et ses attestations. Le changement est noté dans le journal.'}
      </p>
    </div>
  );
}
