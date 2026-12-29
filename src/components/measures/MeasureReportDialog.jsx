import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { recordPatientAccess } from '@/lib/auditLog';
import { withPictures } from '@/lib/paperPictures';
import { plainError } from '@/lib/plainError';
import { getPatientFullName } from '../prescriptions/prescriptionService';
import { measureReport } from './measurePdf';

/** Choisir les mesures du bilan et écrire sa conclusion, puis télécharger le PDF. */
export default function MeasureReportDialog({ patient, rows, mark, doctor, onClose }) {
  const [chosen, setChosen] = useState(() => rows.map((row) => row.key));
  const [conclusion, setConclusion] = useState('');
  const [isWorking, setIsWorking] = useState(false);

  const download = async () => {
    setIsWorking(true);
    try {
      const doc = await measureReport({
        rows: rows.filter((row) => chosen.includes(row.key)), mark, conclusion, doctor: await withPictures(doctor),
        patientName: getPatientFullName(patient), birthDate: patient.birthDate,
      });
      doc.save('bilan-mesures.pdf');
      recordPatientAccess({ patientId: patient.id, action: 'EXPORT', resourceType: 'VitalSigns' });
      onClose();
    } catch (error) {
      toast.error("Le bilan n'a pas pu être créé", { description: plainError(error) });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isWorking) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Bilan en PDF</DialogTitle>
          <DialogDescription>Les valeurs et les courbes, à remettre au patient.</DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-1">
          <legend className="mb-1 font-medium">Mesures à mettre dans le bilan</legend>
          <div className="grid max-h-64 grid-cols-1 gap-x-4 overflow-y-auto sm:grid-cols-2">
            {rows.map((row) => (
              <label key={row.key} className="flex min-h-10 cursor-pointer items-center gap-3">
                <Checkbox checked={chosen.includes(row.key)} onCheckedChange={(checked) => setChosen((keys) => (checked ? [...keys, row.key] : keys.filter((key) => key !== row.key)))} />
                <span className="min-w-0 break-words">{row.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="bilan-conclusion">Votre conclusion (facultatif)</Label>
          <Textarea id="bilan-conclusion" rows={3} value={conclusion} onChange={(e) => setConclusion(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isWorking}>Annuler</Button>
          <Button onClick={download} disabled={!chosen.length || isWorking}>{isWorking && <Loader2 className="animate-spin" />} Télécharger</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
