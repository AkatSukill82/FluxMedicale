import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { videoLink } from '@/lib/videoLink';

/** Le médecin garde souvent la même salle : son dernier lien est proposé. */
export const lastVideoLink = (rendezVous, doctor) => rendezVous
  .filter((rdv) => rdv.lien_video && rdv.medecin_assigne === doctor && videoLink(rdv.lien_video))
  .sort((a, b) => `${b.date}${b.heure_debut}`.localeCompare(`${a.date}${a.heure_debut}`))[0]?.lien_video || '';

export default function VideoLinkField({ id, value, onChange }) {
  const isWrong = !!value.trim() && !videoLink(value);
  return (
    <div>
      <Label htmlFor={id}>Lien de la vidéo (facultatif)</Label>
      <Input id={id} type="url" inputMode="url" placeholder="https://" value={value} aria-invalid={isWrong} aria-describedby={`${id}-aide`} onChange={(event) => onChange(event.target.value)} />
      <p id={`${id}-aide`} className={isWrong ? 'mt-1 text-sm text-red-700' : 'mt-1 text-sm text-muted-foreground'}>
        {isWrong ? 'Ce lien ne va pas. Collez une adresse qui commence par https://' : "Prenez un outil chiffré de bout en bout, sans enregistrement, qui vérifie l'identité (eID ou itsme). Allumez sa salle d'attente : ce lien sert souvent à plusieurs patients."}
      </p>
    </div>
  );
}
