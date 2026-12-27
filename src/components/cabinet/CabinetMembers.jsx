import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { postOf } from '@/lib/staff';
import { ROLE_LABELS } from '../auth/RBACGuard';
import { useCabinetEntries } from './CabinetEntries';

const call = async (payload) => (await base44.functions.invoke('cabinet', payload)).data;

/**
 * Les personnes du cabinet. Les médecins y partagent leurs dossiers, le secrétariat y
 * trouve l'identité des patients et l'agenda. Les patients doivent en être informés avant, et un
 * médecin du cabinet accepte chaque arrivée : le serveur l'exige.
 */
export default function CabinetMembers({ cabinet }) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [chosen, setChosen] = useState(new Set());
  const [areInformed, setAreInformed] = useState(false);
  const [progress, setProgress] = useState(null); // part des dossiers déjà partagée, de 0 à 1

  const { data: users = [], isError } = useQuery({ queryKey: ['users'], queryFn: () => base44.entities.User.list() });
  const here = users.filter((u) => u.cabinet_id === cabinet.id && u.cabinet_membre === 'oui');
  const { data: entries } = useCabinetEntries();
  const waiting = (entries?.waiting || []).filter((e) => e.cabinet_id === cabinet.id && e.sorte === 'entree').map((e) => e.user_id);
  const isBusy = progress !== null;

  const open = () => {
    setChosen(new Set([...here.map((u) => u.id), ...waiting]));
    setAreInformed(false);
    setIsOpen(true);
  };
  const toggle = (id) => setChosen((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const leaving = here.filter((u) => !chosen.has(u.id));
  const opensRecords = chosen.size > 1 && [...chosen].some((id) => !waiting.includes(id) && !here.some((u) => u.id === id));

  const save = async () => {
    setProgress(0);
    try {
      const { members, waiting: count } = await call({ action: 'set_members', cabinet_id: cabinet.id, user_ids: [...chosen], patients_informed: opensRecords && areInformed });
      // Les dossiers déjà encodés sont rattachés par étapes, pour ne pas dépasser la durée d'un appel.
      for (let next = 0; next !== null && members > 0;) {
        const step = await call({ action: 'attach', cabinet_id: cabinet.id });
        next = step.next;
        setProgress(next === null ? 1 : next / step.total);
      }
      toast.success('Cabinet enregistré', {
        description: count ? "Une arrivée attend l'accord d'un médecin, prévenu par une notification. Rien n'est ouvert avant." : 'Chacun doit recharger la page pour voir le changement.',
      });
      setIsOpen(false);
    } catch (error) {
      toast.error("L'enregistrement n'est pas terminé", {
        description: `${plainError(error).replace(/\.?$/, '.')} Enregistrez à nouveau : le partage reprend où il en était.`,
      });
    } finally {
      setProgress(null);
      for (const key of ['users', 'cabinets', 'currentUser', 'practiceMembers', 'cabinetEntries']) queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  return (
    <>
      <Button variant="outline" className="w-full justify-start" onClick={open}>
        <Users /> {here.length === 0 ? 'Choisir qui y travaille' : `${here.length} personne${here.length > 1 ? 's' : ''} y travaille${here.length > 1 ? 'nt' : ''}`}
      </Button>

      <Dialog open={isOpen} onOpenChange={(next) => !isBusy && setIsOpen(next)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Qui travaille à {cabinet.nom} ?</DialogTitle>
            <DialogDescription>
              Les médecins cochés voient les dossiers de tous les patients du cabinet. Le secrétariat voit et corrige
              l&apos;identité, les coordonnées et la mutuelle. Il voit les rendez-vous avec leur motif, pas le dossier médical. Il ne facture que pour un médecin qui l&apos;autorise.
            </DialogDescription>
          </DialogHeader>

          {isError ? <p role="alert" className="text-red-700">La liste des personnes n&apos;a pas pu être chargée.</p> : (
            <ul className="space-y-2">
              {users.map((u) => {
                const elsewhere = u.cabinet_membre === 'oui' && u.cabinet_id !== cabinet.id;
                return (
                  <li key={u.id}>
                    <label className={cn(
                      'flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2',
                      chosen.has(u.id) ? 'border-blush bg-blush' : 'bg-secondary',
                      elsewhere && 'cursor-not-allowed opacity-60'
                    )}>
                      <Checkbox checked={chosen.has(u.id)} disabled={elsewhere || isBusy} onCheckedChange={() => toggle(u.id)} />
                      <span className="min-w-0 flex-1 truncate font-medium">{u.full_name || u.email}</span>
                      <span className="shrink-0 text-sm text-muted-foreground">{elsewhere ? 'Autre cabinet' : waiting.includes(u.id) ? 'En attente' : ROLE_LABELS[postOf(u)]}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          {leaving.length > 0 && (
            <p className="rounded-2xl bg-orange-100 px-4 py-2.5 text-orange-900">
              {leaving.map((u) => u.full_name || u.email).join(', ')} {leaving.length > 1 ? "n'auront" : "n'aura"} plus accès au cabinet. Un médecin
              qui part peut encore relire ce qu&apos;il a écrit, sans le modifier.
            </p>
          )}
          {opensRecords && (
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl bg-secondary px-4 py-3">
              <Checkbox checked={areInformed} disabled={isBusy} onCheckedChange={(next) => setAreInformed(next === true)} />
              <span>
                Les patients savent que leur dossier est partagé dans le cabinet et qu&apos;ils peuvent refuser.
                <span className="block text-sm text-muted-foreground">Un refus se note dans la fiche du patient, avant d&apos;enregistrer ici.</span>
              </span>
            </label>
          )}
          {isBusy && (
            <div role="status" className="space-y-1.5">
              <p className="text-sm">Partage des dossiers existants… {Math.round(progress * 100)} %. Laissez cette fenêtre ouverte.</p>
              <div className="h-2 overflow-hidden rounded-full bg-secondary">
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(4, progress * 100)}%` }} />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsOpen(false)} disabled={isBusy}>Annuler</Button>
            <Button onClick={save} disabled={isBusy || isError || (opensRecords && !areInformed)}>{isBusy ? 'Partage en cours…' : 'Enregistrer'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
