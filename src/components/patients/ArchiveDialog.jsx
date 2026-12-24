import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const REASONS = ['Erreur de saisie', 'Doublon', 'Information démentie par le patient'];

/**
 * Un élément du dossier ne se supprime pas : il quitte les listes et reste
 * enregistré, avec qui l'a archivé, quand et pourquoi.
 *
 * @param {string} title  élément concerné ; la fenêtre est fermée s'il est vide
 * @param {(fields: object) => void} onConfirm  reçoit les champs à enregistrer
 */
export default function ArchiveDialog({ title, userEmail, isPending, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  const close = () => { setReason(''); onClose(); };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!reason.trim() || isPending) return;
    onConfirm({
      deleted_at: new Date().toISOString(),
      deleted_by: userEmail,
      deletion_reason: reason.trim(),
    });
    setReason('');
  };

  return (
    <Dialog open={!!title} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Archiver « {title} »</DialogTitle>
            <DialogDescription>
              L&apos;élément ne sera plus affiché ni pris en compte. Il reste conservé avec le motif.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((value) => (
              <Button key={value} type="button" variant={reason === value ? 'default' : 'outline'} onClick={() => setReason(value)}>
                {value}
              </Button>
            ))}
          </div>
          <div>
            <Label htmlFor="archive-reason">Motif *</Label>
            <Textarea id="archive-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} required />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>Annuler</Button>
            <Button type="submit" disabled={!reason.trim() || isPending}>Archiver</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
