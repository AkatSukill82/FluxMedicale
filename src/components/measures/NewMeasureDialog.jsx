import React, { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { differenceInMonths, format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { plainError } from '@/lib/plainError';
import { vitalSignsPayload } from '../consultation/consultationPayload';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import VitalSignsInput from '../consultation/VitalSignsInput';

const today = () => format(new Date(), 'yyyy-MM-dd');

/** Des mesures prises en dehors d'une consultation, ou un autre jour. */
export default function NewMeasureDialog({ patient, onClose }) {
  const queryClient = useQueryClient();
  const [day, setDay] = useState(today);
  const [vitals, setVitals] = useState({});
  const [head, setHead] = useState('');
  const attempt = useRef(newAttempt()).current;
  const needsHead = !!patient.birthDate && differenceInMonths(new Date(), parseISO(patient.birthDate)) < 36;
  const at = new Date(`${day}T12:00:00`);

  const save = useMutation({
    mutationFn: async ({ values, headSize }) => {
      const user = await base44.auth.me();
      const keep = (entity, name, record) => keepRecord(entity, attempt.records, name, record, { ref: `${attempt.ref}/${name}` });
      if (values) await keep(base44.entities.VitalSigns, 'vitals', { ...values, measured_by: user.email });
      if (headSize) {
        await keep(base44.entities.GrowthMeasurement, 'head', { patient_id: patient.id, date_mesure: day, perimetre_cranien_cm: headSize, medecin_email: user.email });
      }
    },
    onSuccess: () => {
      ['vitalSigns', 'measures', 'growthMeasurements'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key, patient.id] }));
      toast.success('Mesures enregistrées');
      onClose();
    },
    onError: (error) => toast.error("Les mesures n'ont pas été enregistrées. Votre saisie est conservée.", { description: plainError(error) }),
  });

  const submit = (event) => {
    event.preventDefault();
    if (!day || day > today() || Number.isNaN(at.getTime())) { toast.error('Indiquez le jour de la mesure.'); return; }
    const headSize = Number.parseFloat(head) || null;
    // Aujourd'hui, l'heure compte : deux tensions prises le même matin restent dans l'ordre.
    const when = day === today() ? (attempt.time ??= new Date()) : at;
    const values = vitalSignsPayload(vitals, { patientId: patient.id, at: when.toISOString() });
    if (!values && !headSize) toast.error('Encodez au moins une mesure.');
    else save.mutate({ values: values && Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)), headSize });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-3xl">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>Nouvelle mesure</DialogTitle>
            <DialogDescription>Remplissez seulement ce que vous avez mesuré.</DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            <div>
              <Label htmlFor="mesure-jour">Mesuré le</Label>
              <Input id="mesure-jour" type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} className="w-48" />
            </div>
            <VitalSignsInput data={vitals} onChange={setVitals} patientBirthDate={patient.birthDate} patientGender={patient.gender} at={Number.isNaN(at.getTime()) ? undefined : at} />
            {needsHead && (
              <div>
                <Label htmlFor="mesure-crane">Périmètre crânien</Label>
                <div className="flex items-center gap-2">
                  <Input id="mesure-crane" type="number" inputMode="decimal" step="0.1" value={head} onChange={(e) => setHead(e.target.value)} className="w-24" />
                  <span className="text-sm text-muted-foreground">cm</span>
                </div>
              </div>
            )}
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
