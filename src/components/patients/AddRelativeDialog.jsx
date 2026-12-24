import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, UserPlus, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { recordAudit } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import PatientPicker from '../communication/PatientPicker';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import { useOfflinePatients } from '../offline/useOfflineData';
import { validatePhone } from '../utils/validators';
import { linkProblem, relationChoices } from './family';
import NewPatientDialog from './NewPatientDialog';
import { ChoiceField, TextField } from './PatientField';
import { formFromPatient } from './patientFields';

const keyOf = ({ relation, gender }) => [relation, gender].filter(Boolean).join(':');

/** Lier un patient à une personne : un autre dossier, un dossier à créer, ou quelqu'un qui n'est pas suivi ici. */
export default function AddRelativeDialog({ patient, links, onClose }) {
  const queryClient = useQueryClient();
  const attempt = useRef(newAttempt()).current;
  const { data: patients = [], isLoading } = useOfflinePatients('-created_date', 5000);
  const others = useMemo(() => patients.filter((p) => p.id !== patient.id), [patients, patient.id]);
  const [person, setPerson] = useState(null);
  const [isOutside, setIsOutside] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [choice, setChoice] = useState('');
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const patientName = getPatientDisplayName(patient) || 'ce patient';
  const choices = relationChoices(person?.gender, !isOutside);
  const { relation, gender } = choices.find((c) => keyOf(c) === choice) || {};
  const problem = linkProblem({ patient, person, relation, links });
  // Une référence par personne : après une coupure, un autre choix ne reprend pas le lien précédent.
  const slot = person?.id || 'sans-dossier';
  const ref = `${attempt.ref}/${slot}`;

  const save = useMutation({
    mutationFn: async () => {
      const values = {
        patient_id: patient.id, relation,
        ...(relation === 'AUTRE' && { relation_note: note.trim() }),
        ...(person ? { related_patient_id: person.id } : { related_name: name.trim(), related_phone: phone.trim(), ...(gender && { related_gender: gender }) }),
      };
      if (person) {
        // Un collègue a pu lier ces deux dossiers entre-temps, dans un sens ou dans l'autre.
        const found = await base44.entities.FamilyLink.filter({ $or: [
          { patient_id: patient.id, related_patient_id: person.id }, { patient_id: person.id, related_patient_id: patient.id },
        ] });
        if (found.some((link) => link.creation_ref !== ref)) throw new Error('Ces deux dossiers sont déjà liés.');
      }
      await keepRecord(base44.entities.FamilyLink, attempt.records, slot, values, { ref });
      await recordAudit({ action: 'FAMILY_LINK_ADD', target_entity: 'FamilyLink', target_id: attempt.records[slot].id, patient_ids: [patient.id, person?.id].filter(Boolean), access_action: 'UPDATE', resource_type: 'Famille' });
    },
    onSuccess: () => {
      toast.success('Lien ajouté');
      onClose();
    },
    onError: (error) => toast.error("Le lien n'a pas été ajouté", { description: plainError(error) }),
    // Un lien déjà créé par un collègue doit apparaître aussi.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['family'] }),
  });

  const submit = (event) => {
    event.preventDefault();
    let missing = '';
    if (!person && !isOutside) missing = 'Choisissez une personne.';
    else if (isOutside && !name.trim()) missing = 'Indiquez son nom.';
    else if (isOutside && phone.trim() && !validatePhone(phone)) missing = 'Ce numéro de téléphone est incomplet.';
    else if (!relation) missing = 'Choisissez le lien.';
    else if (relation === 'AUTRE' && !note.trim()) missing = 'Écrivez de quel lien il s\'agit.';
    if (missing || problem) toast.error(missing || problem);
    else save.mutate();
  };

  const { family, street, postalCode, city, country } = formFromPatient(patient);

  return (
    <>
      <Dialog open={!isCreating} onOpenChange={(open) => { if (!open && !isCreating && !save.isPending) onClose(); }}>
        <DialogContent className="max-w-lg" aria-describedby={undefined}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader><DialogTitle>Ajouter un proche de {patientName}</DialogTitle></DialogHeader>
            <div className="space-y-4">
              {isOutside ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField id="proche-nom" label="Nom et prénom" value={name} onChange={setName} autoFocus />
                  <TextField id="proche-tel" label="Téléphone (facultatif)" type="tel" value={phone} onChange={setPhone} />
                </div>
              ) : (
                <div>
                  <Label htmlFor="proche" className="mb-2 block">Qui est cette personne ?</Label>
                  <PatientPicker
                    id="proche" patients={others} isLoading={isLoading} value={person?.id} valueName={getPatientDisplayName(person)}
                    onSelect={(chosen) => { setPerson(chosen); setChoice(''); }}
                  />
                  {!person && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="secondary" onClick={() => setIsCreating(true)}><UserPlus /> Créer son dossier</Button>
                      <Button type="button" size="sm" variant="secondary" onClick={() => { setIsOutside(true); setChoice(''); }}><UserX /> Pas suivie ici</Button>
                    </div>
                  )}
                </div>
              )}
              {(person || isOutside) && (
                <>
                  <ChoiceField
                    id="proche-lien" label={`Pour ${patientName}, c'est`} placeholder="Choisir le lien" value={choice} onChange={setChoice}
                    options={choices.map((c) => [keyOf(c), c.label])}
                  />
                  {relation === 'AUTRE' && <TextField id="proche-autre" label="Quel lien ?" placeholder="Belle-mère, oncle, voisin…" value={note} onChange={setNote} />}
                </>
              )}
              {problem && <p role="alert" className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-900">{problem}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={isOutside ? () => { setIsOutside(false); setChoice(''); } : onClose} disabled={save.isPending}>{isOutside ? 'Retour' : 'Annuler'}</Button>
              <Button type="submit" disabled={save.isPending || !!problem}>{save.isPending && <Loader2 className="animate-spin" />} Ajouter</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <NewPatientDialog
        isOpen={isCreating} onClose={() => setIsCreating(false)} initial={{ family, street, postalCode, city, country }}
        onCreated={(created) => { setPerson(created); setChoice(''); setIsCreating(false); }}
      />
    </>
  );
}
