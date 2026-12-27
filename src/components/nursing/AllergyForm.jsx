import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { plainError } from '@/lib/plainError';

const TYPES = [['MEDICATION', 'Médicament'], ['FOOD', 'Aliment'], ['ENVIRONMENTAL', 'Pollen, animal, latex…'], ['OTHER', 'Autre']];
const SEVERITIES = [['MILD', 'Légère'], ['MODERATE', 'Modérée'], ['SEVERE', 'Sévère'], ['LIFE_THREATENING', 'Vitale']];

function Choice({ id, label, value, options, onChange }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>{options.map(([key, name]) => <SelectItem key={key} value={key}>{name}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

/** Une allergie apprise pendant un soin. Elle compte tout de suite pour celui qui prescrit. */
export default function AllergyForm({ patient, onClose }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState({ allergen: '', allergen_type: 'MEDICATION', severity: 'MODERATE', reaction: '' });
  const set = (field) => (value) => setValues((current) => ({ ...current, [field]: value }));
  const save = useMutation({
    mutationFn: () => base44.entities.Allergy.create({
      ...values, allergen: values.allergen.trim(), reaction: values.reaction.trim(), status: 'ACTIVE', verified: false,
      patient_id: patient.id, dossier_medecin: patient.created_by, cabinet_id: patient.cabinet_id,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient-safety', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['allergy-records'] });
      toast.success('Allergie ajoutée');
      onClose();
    },
    onError: (error) => toast.error("L'ajout n'a pas été enregistré", { description: plainError(error) }),
  });

  return (
    <form aria-label="Nouvelle allergie" className="space-y-4 rounded-3xl bg-red-50 p-4" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <h2 className="text-lg font-semibold">Nouvelle allergie</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="allergie-nom">Allergique à</Label>
          <Input id="allergie-nom" autoFocus required maxLength={120} value={values.allergen} onChange={(e) => set('allergen')(e.target.value)} />
        </div>
        <Choice id="allergie-genre" label="Genre" value={values.allergen_type} options={TYPES} onChange={set('allergen_type')} />
        <Choice id="allergie-gravite" label="Gravité" value={values.severity} options={SEVERITIES} onChange={set('severity')} />
        <div className="space-y-1.5">
          <Label htmlFor="allergie-reaction">Réaction (facultatif)</Label>
          <Input id="allergie-reaction" maxLength={300} value={values.reaction} onChange={(e) => set('reaction')(e.target.value)} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
        <Button type="submit" disabled={!values.allergen.trim() || save.isPending}>Enregistrer</Button>
      </div>
    </form>
  );
}
