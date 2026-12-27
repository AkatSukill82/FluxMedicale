import React, { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { plainError } from '@/lib/plainError';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import { typeOf } from './schedule';

const today = () => format(new Date(), 'yyyy-MM-dd');

/**
 * Encoder un vaccin du calendrier, fait aujourd'hui ou noté sur la carte du patient.
 * La marque du programme n'est proposée que pour un vaccin à faire : hier, c'était peut-être une autre.
 */
export default function EncodeVaccineDialog({ patient, step, onClose }) {
  const queryClient = useQueryClient();
  const isNow = step.status === 'proposer';
  const [name, setName] = useState((isNow && step.brand) || step.name);
  const [day, setDay] = useState(isNow ? today : '');
  const [lot, setLot] = useState('');
  const attempt = useRef(newAttempt()).current;

  const save = useMutation({
    mutationFn: async (values) => {
      const user = await base44.auth.me();
      await keepRecord(base44.entities.Vaccination, attempt.records, 'vaccination', {
        ...values,
        // Un vaccin plus ancien a peut-être été donné ailleurs : on ne le signe pas.
        ...(values.vaccination_date === today() && { administered_by: user.full_name || user.email }),
      }, { ref: attempt.ref });
    },
    onSuccess: () => {
      ['vaccinations', 'vaccinations_overview', 'recalls'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
      toast.success('Vaccin encodé');
      onClose();
    },
    onError: (error) => toast.error("Le vaccin n'a pas été enregistré. Votre saisie est conservée.", { description: plainError(error) }),
  });

  const submit = (event) => {
    event.preventDefault();
    if (!name.trim()) toast.error('Indiquez le nom du vaccin.');
    else if (!day || day > today() || day < patient.birthDate) toast.error('Indiquez le jour du vaccin.');
    else {
      save.mutate({
        patient_id: patient.id, vaccine_name: name.trim(), vaccine_type: typeOf(name), vaccination_date: day,
        ...(step.dose && { dose_number: step.dose }), ...(lot.trim() && { lot_number: lot.trim() }),
      });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{step.name}</DialogTitle>
            <DialogDescription>{step.age}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="vaccin-nom">Vaccin</Label>
              <Input id="vaccin-nom" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="vaccin-jour">Fait le</Label>
                <Input id="vaccin-jour" type="date" min={patient.birthDate} max={today()} value={day} onChange={(e) => setDay(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="vaccin-numero-lot">Numéro de lot</Label>
                <Input id="vaccin-numero-lot" value={lot} maxLength={60} onChange={(e) => setLot(e.target.value)} />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">Encodé dans FluxMed seulement : à déclarer aussi dans Vaccinnet+ ou e-vax. Sans attestation ni facture.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
