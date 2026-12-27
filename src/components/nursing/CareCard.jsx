import React, { useState } from 'react';
import { Check, Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { atTime } from '@/i18n/dateLocale';
import { isDoctorAccount } from '@/lib/staff';
import { formatDate } from '../prescriptions/drugSafety';
import { awaitsReading } from './acts';
import { Acts, CareBody } from './CareText';
import { useNursingAction } from './useNursing';

const dayOf = (value) => formatDate(value, 'yyyy-MM-dd');

/** Les gestes possibles sur un soin : l'infirmière corrige le sien le jour même, elle ou un médecin le retire, avec la raison. */
function CareActions({ care, user, onEdit, onRemove }) {
  const isMine = care.infirmier_id === user?.id;
  if (care.retire_le || !(isMine || isDoctorAccount(user))) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="-my-1 shrink-0" aria-label="Autres actions pour ce soin"><Ellipsis /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {isMine && onEdit && dayOf(care.created_date) === dayOf(new Date()) && <DropdownMenuItem onSelect={() => onEdit(care)}><Pencil /> Corriger</DropdownMenuItem>}
        <DropdownMenuItem className="text-red-700" onSelect={onRemove}><Trash2 /> Retirer</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RemoveForm({ care, onClose }) {
  const [reason, setReason] = useState('');
  const remove = useNursingAction('Soin retiré du dossier', "Le soin n'a pas été retiré");
  return (
    <form className="space-y-2 rounded-lg bg-red-50 p-3" onSubmit={(event) => { event.preventDefault(); remove.mutate({ action: 'remove_care', care_id: care.id, reason }, { onSuccess: onClose }); }}>
      <Label htmlFor={`retrait-${care.id}`}>Pourquoi retirer ce soin ?</Label>
      <Input id={`retrait-${care.id}`} autoFocus required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      <p className="text-sm text-muted-foreground">Il reste conservé, avec votre nom et la raison.</p>
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onClose}>Annuler</Button>
        <Button type="submit" size="sm" variant="destructive" disabled={!reason.trim() || remove.isPending}>Retirer</Button>
      </div>
    </form>
  );
}

/** Un soin fait, en entier. */
export default function CareCard({ care, user, onEdit }) {
  const [isRemoving, setIsRemoving] = useState(false);
  const seen = useNursingAction('Noté : vous avez lu ce soin', "Ce n'est pas enregistré");
  return (
    <li className="space-y-2 rounded-xl bg-card p-3.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className={care.retire_le ? 'font-semibold text-muted-foreground line-through' : 'font-semibold'}><Acts keys={care.actes || []} /></p>
          <p className="tabular flex flex-wrap gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
            <span>{formatDate(care.fait_le, atTime('d MMMM yyyy'))}</span><span translate="no">{care.infirmier_nom}</span>
            {care.a_voir && !care.vu_le && !care.retire_le && <Badge className="bg-orange-100 text-orange-900">À lire par le médecin</Badge>}
          </p>
        </div>
        <CareActions care={care} user={user} onEdit={onEdit} onRemove={() => setIsRemoving(true)} />
      </div>
      {care.retire_le ? <p className="text-sm">Retiré : <span translate="no">{care.retire_motif}</span></p> : <CareBody care={care} />}
      {isRemoving && !care.retire_le && <RemoveForm care={care} onClose={() => setIsRemoving(false)} />}
      {awaitsReading(care, user?.id) && (
        <Button size="sm" disabled={seen.isPending} onClick={() => seen.mutate({ action: 'seen', care_id: care.id })}><Check /> {"J'ai lu"}</Button>
      )}
    </li>
  );
}
