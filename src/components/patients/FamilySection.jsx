import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ellipsis, Phone, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { recordAudit } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { createPageUrl } from '@/utils';
import AddRelativeDialog from './AddRelativeDialog';
import { ageText } from './family';

export const telHref = (number) => `tel:${number.replace(/[^\d+]/g, '')}`;

function Relative({ member, canEdit, onRemove }) {
  const { patient, name, label, phone } = member;
  const details = [label, ageText(patient?.birthDate)].filter(Boolean).join(', ');
  const text = <><span className="block font-semibold [overflow-wrap:anywhere]">{name}</span><span className="block text-sm text-muted-foreground">{details}</span></>;
  return (
    <li className="flex min-h-14 items-center gap-2 py-1.5 pl-5 pr-2">
      {patient ? (
        <Link to={createPageUrl(`Patients?patient=${patient.id}`)} className="min-w-0 flex-1 rounded-lg py-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{text}</Link>
      ) : <div className="min-w-0 flex-1 py-1">{text}</div>}
      {phone && (
        <Button asChild variant="ghost" className="tabular px-3 font-normal text-muted-foreground max-sm:w-11 max-sm:px-0">
          <a href={telHref(phone)} aria-label={`Téléphoner à ${name}, ${phone}`}><Phone /> <span className="max-sm:hidden">{phone}</span></a>
        </Button>
      )}
      {canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Autres choix : ${name}`}><Ellipsis /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onRemove(member)}>Retirer le lien</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

/** Les proches d'un patient. Un dossier que la personne connectée ne peut pas ouvrir n'est pas mentionné. */
export default function FamilySection({ patient, family, canEdit }) {
  const queryClient = useQueryClient();
  const [isAdding, setIsAdding] = useState(false);
  const { family: members, links, isLoading, isError, refetch } = family;

  const remove = useMutation({
    mutationFn: async (member) => {
      await base44.entities.FamilyLink.delete(member.id);
      await recordAudit({ action: 'FAMILY_LINK_REMOVE', target_entity: 'FamilyLink', target_id: member.id, patient_ids: [patient.id, member.patient?.id].filter(Boolean), access_action: 'UPDATE', resource_type: 'Famille' });
    },
    onSuccess: () => toast.success('Lien retiré'),
    onError: (error) => toast.error("Le lien n'a pas été retiré", { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['family'] }),
  });
  const confirmRemoval = async (member) => {
    const isSure = await ask({
      title: `Retirer le lien avec ${member.name} ?`,
      text: member.patient ? 'Le lien disparaît des deux dossiers. Les dossiers eux-mêmes ne changent pas.' : 'Son nom et son téléphone disparaissent de cette fiche.',
      confirm: 'Retirer', danger: true,
    });
    if (isSure) remove.mutate(member);
  };

  return (
    <section aria-labelledby="famille">
      <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
        <h3 id="famille" className="text-lg font-semibold">Famille</h3>
        {canEdit && !isLoading && !isError && <Button variant="outline" onClick={() => setIsAdding(true)}><Plus /> Ajouter</Button>}
      </div>
      {isLoading ? <p className="py-4 text-muted-foreground">Chargement…</p>
        : isError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border bg-card px-5 py-3">
            <p>La famille n&apos;a pas pu être chargée.</p>
            <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : members.length === 0 ? <p className="rounded-3xl bg-secondary px-5 py-4 text-muted-foreground">Aucun proche noté.</p>
          : (
            <ul className="divide-y overflow-hidden rounded-3xl border bg-card">
              {members.map((member) => <Relative key={member.id} member={member} canEdit={canEdit} onRemove={confirmRemoval} />)}
            </ul>
          )}
      {isAdding && <AddRelativeDialog patient={patient} links={links} onClose={() => setIsAdding(false)} />}
    </section>
  );
}
