import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DoorOpen, MonitorCog, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { GENRES, usePracticeRooms } from './usePracticeRooms';

const ICONES = { salle: DoorOpen, appareil: MonitorCog };
const propre = (nom) => nom.replace(/\s+/g, ' ').trim();

/** Le nom se corrige dans la liste elle-même : il est gardé en quittant la case. */
function Ligne({ room, estPris, onRename, onRemove }) {
  const [nom, setNom] = useState(room.nom);
  const Icone = ICONES[room.genre];
  const garder = () => {
    const nouveau = propre(nom);
    if (nouveau === room.nom) return;
    if (!nouveau || estPris(nouveau, room.id)) {
      setNom(room.nom);
      if (nouveau) toast.error(`« ${nouveau} » existe déjà.`);
      return;
    }
    onRename({ id: room.id, nom: nouveau });
  };
  return (
    <li className="flex items-center gap-2.5">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-sky-100 text-sky-700"><Icone className="h-4 w-4" /></span>
      <Input
        value={nom} maxLength={40} translate="no" aria-label={`${GENRES[room.genre]} : ${room.nom}`} onChange={(event) => setNom(event.target.value)} onBlur={garder}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
      />
      <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={`Supprimer ${room.nom}`} onClick={() => onRemove(room)}><Trash2 /></Button>
    </li>
  );
}

/** Salles et appareils que plusieurs personnes se partagent. L'agenda prévient quand l'un d'eux est déjà pris. */
export default function RoomsPanel() {
  const queryClient = useQueryClient();
  const { rooms, isLoading, isError } = usePracticeRooms();
  const [nom, setNom] = useState('');
  const [genre, setGenre] = useState('salle');
  const [probleme, setProbleme] = useState('');
  const change = useMutation({
    mutationFn: (action) => action(base44.entities.PracticeRoom),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['practiceRooms'] }),
    onError: (error) => toast.error("Le changement n'a pas été enregistré", { description: plainError(error) }),
  });
  const estPris = (nouveau, sauf) => rooms.some((room) => room.id !== sauf && room.nom.toLowerCase() === nouveau.toLowerCase());

  const ajouter = (event) => {
    event.preventDefault();
    const nouveau = propre(nom);
    if (!nouveau) setProbleme('Donnez un nom.');
    else if (estPris(nouveau)) setProbleme(`« ${nouveau} » existe déjà.`);
    else if (!change.isPending) change.mutate((table) => table.create({ nom: nouveau, genre }), { onSuccess: () => setNom('') });
  };
  const retirer = async (room) => {
    if (await ask({ title: `Supprimer « ${room.nom} » ?`, text: 'Les rendez-vous restent, sans cette salle ou cet appareil.', confirm: 'Supprimer', danger: true })) {
      change.mutate((table) => table.delete(room.id));
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-muted-foreground">Vous les choisissez ensuite dans chaque rendez-vous. L&apos;agenda vous prévient si l&apos;un d&apos;eux est déjà pris, même par un collègue.</p>
      {isError && <p role="alert" className="font-medium text-red-700">La liste n&apos;a pas pu être chargée.</p>}
      {isLoading && <p className="text-muted-foreground">Chargement…</p>}
      {rooms.length > 0 && (
        <ul className="space-y-2">
          {rooms.map((room) => <Ligne key={`${room.id}-${room.nom}`} room={room} estPris={estPris} onRename={({ id, nom: nouveau }) => change.mutate((table) => table.update(id, { nom: nouveau }))} onRemove={retirer} />)}
        </ul>
      )}
      <form onSubmit={ajouter} noValidate className="space-y-3 rounded-2xl bg-secondary p-3">
        <div role="group" aria-label="Que voulez-vous ajouter ?" className="flex w-fit rounded-full bg-card p-1">
          {Object.entries(GENRES).map(([cle, label]) => (
            <button
              key={cle} type="button" aria-pressed={genre === cle} onClick={() => setGenre(cle)}
              className={cn('min-h-8 rounded-full px-4 text-sm font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-10', genre === cle && 'bg-blush text-foreground')}
            >{label}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input
            value={nom} maxLength={40} aria-label="Nom" placeholder={genre === 'salle' ? 'Exemple : Salle 2' : 'Exemple : Échographe'} className="bg-card"
            onChange={(event) => { setNom(event.target.value); setProbleme(''); }}
          />
          <Button type="submit" disabled={change.isPending}><Plus /> Ajouter</Button>
        </div>
        {probleme && <p role="alert" className="text-sm font-medium text-red-700">{probleme}</p>}
      </form>
    </div>
  );
}
