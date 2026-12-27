import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { plainError } from '@/lib/plainError';
import { isDoctorAccount } from '@/lib/staff';
import { usePractice } from '../cabinet/usePractice';
import { getPatientName } from '../facturation/invoiceRules';
import { callSecretariat, lastDoctorId, rememberDoctor } from './secretariat';

/** Le patient demande une ordonnance au téléphone : le secrétariat note, le médecin décide. */
export default function AskPrescription({ patient, onClose }) {
  const { members } = usePractice();
  const doctors = members.filter(isDoctorAccount);
  const [chosenId, setChosenId] = useState(null);
  const doctorId = chosenId || (doctors.length === 1 ? doctors[0].id : doctors.find(({ id }) => id === lastDoctorId())?.id) || '';
  const [text, setText] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  // Un nouvel essai après une coupure ne crée pas une seconde demande.
  const [ref] = useState(() => crypto.randomUUID());

  const send = useMutation({
    mutationFn: () => callSecretariat('ask_renewal', { patient_id: patient.id, doctor_id: doctorId, text, urgent: isUrgent, ref }),
    onSuccess: () => {
      toast.success('Demande transmise au médecin', { description: 'Vous serez prévenu de sa réponse.' });
      onClose();
    },
    onError: (error) => toast.error("La demande n'est pas partie", { description: plainError(error) }),
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !send.isPending) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Demande d&apos;ordonnance</DialogTitle>
          <DialogDescription>{getPatientName(patient, 'Patient')}. Le médecin décide et prescrit lui-même.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); send.mutate(); }}>
          <div className="space-y-2">
            <Label htmlFor="demande-texte">Ce que le patient demande</Label>
            <Textarea id="demande-texte" autoFocus rows={3} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} placeholder="Son médicament pour la tension, il en reste pour 3 jours" />
          </div>
          {doctors.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor="demande-medecin">Pour</Label>
              <Select value={doctorId} onValueChange={(id) => { setChosenId(id); rememberDoctor(id); }}>
                <SelectTrigger id="demande-medecin"><SelectValue placeholder="Choisissez le médecin" /></SelectTrigger>
                <SelectContent>{doctors.map(({ id, full_name: name, email }) => <SelectItem key={id} value={id}>Dr {name || email}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <Checkbox checked={isUrgent} onCheckedChange={(on) => setIsUrgent(on === true)} /> Urgent
            </label>
            <Button type="submit" disabled={!text.trim() || !doctorId || send.isPending}>
              {send.isPending ? <Loader2 className="animate-spin" /> : <Send />} Transmettre
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
