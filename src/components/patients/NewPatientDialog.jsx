import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { findPatientsByNiss } from '@/lib/patientLookup';
import { plainError } from '@/lib/plainError';
import { createPageUrl } from '@/utils';
import { nissValidator } from '../eid/nissValidator';
import { createPatient } from '../secretariat/secretariat';
import { ChoiceField, TextField } from './PatientField';
import { checkPatientForm, EMPTY_FORM, patientChanges } from './patientFields';

const GENDERS = [['female', 'Femme'], ['male', 'Homme'], ['other', 'Autre']];

function NewPatientForm({ initial, onCreated, onClose }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState({ ...EMPTY_FORM, gender: '', ...initial });
  const [errors, setErrors] = useState({});
  // Un nouvel essai après une coupure ne crée pas un second dossier.
  const [ref] = useState(() => crypto.randomUUID());

  const open = (patient) => {
    if (onCreated) onCreated(patient);
    else {
      onClose();
      navigate(createPageUrl(`Patients?patient=${patient.id}`));
    }
  };

  const create = useMutation({
    mutationFn: async () => {
      if (form.niss.trim()) {
        // Un dossier existe peut-être déjà, même s'il n'apparaît pas dans la liste.
        const { matches: [existing], truncated } = await findPatientsByNiss(nissValidator.normalize(form.niss));
        if (existing) return { existing };
        if (truncated) throw new Error('La recherche d\'un dossier existant n\'est pas complète. Cherchez par le nom, ou créez le dossier sans numéro national.');
      }
      const { patient, existing } = await createPatient({ ...patientChanges({}, form), statut: 'Actif' }, ref);
      return existing ? { existing: patient } : { patient };
    },
    onSuccess: ({ patient, existing }) => {
      if (existing) {
        toast.error('Un dossier existe déjà avec ce numéro national', { action: { label: onCreated ? 'Le choisir' : 'L\'ouvrir', onClick: () => open(existing) } });
        return;
      }
      ['patients', 'allPatients'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
      toast.success('Dossier créé');
      open(patient);
    },
    onError: (error) => toast.error("Le dossier n'a pas été créé. Votre saisie est conservée.", { description: plainError(error) }),
  });

  const submit = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (create.isPending) return;
    const found = checkPatientForm(form);
    if (!form.given.trim()) found.given = 'Indiquez le prénom.';
    if (!form.gender) found.gender = 'Indiquez le sexe.';
    setErrors(found);
    const [first] = Object.keys(EMPTY_FORM).filter((field) => found[field]);
    if (first) document.getElementById(`nouveau-${first}`)?.focus();
    else create.mutate();
  };

  const field = (name) => ({
    id: `nouveau-${name}`, value: form[name], error: errors[name],
    onChange: (value) => { setForm((f) => ({ ...f, [name]: value })); setErrors((e) => ({ ...e, [name]: undefined })); },
  });

  return (
    <form onSubmit={submit} noValidate className="contents">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Nom" {...field('family')} />
        <TextField label="Prénom" {...field('given')} />
        <TextField label="Date de naissance" type="date" max={format(new Date(), 'yyyy-MM-dd')} {...field('birthDate')} />
        <ChoiceField label="Sexe" options={GENDERS} placeholder="Choisir" {...field('gender')} />
        <TextField label="GSM (facultatif)" type="tel" inputMode="tel" {...field('mobile')} />
        <TextField label="E-mail (facultatif)" type="email" {...field('email')} />
        <TextField label="Rue et numéro (facultatif)" className="sm:col-span-2" {...field('street')} />
        <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4">
          <TextField label="Code postal" inputMode="numeric" {...field('postalCode')} />
          <TextField label="Commune" {...field('city')} />
        </div>
        <TextField label="Numéro national (facultatif)" inputMode="numeric" maxLength={15} {...field('niss')} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>Annuler</Button>
        <Button type="submit" disabled={create.isPending}>{create.isPending && <Loader2 className="animate-spin" />} Créer le dossier</Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Créer un dossier à la main.
 *
 * @param {object} [initial]     cases déjà remplies, par exemple l'adresse d'un parent
 * @param {(patient: object) => void} [onCreated]  à la place d'ouvrir le nouveau dossier
 */
export default function NewPatientDialog({ isOpen, onClose, initial, onCreated }) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Nouveau patient</DialogTitle>
          <DialogDescription>Le reste de la fiche se complète plus tard.</DialogDescription>
        </DialogHeader>
        <NewPatientForm initial={initial} onCreated={onCreated} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}
