import React, { useState } from 'react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALL_SPECIALTIES } from '@/data/specialites';

const FIELDS = [
  { key: 'motif', label: 'Motif', example: 'Suivi hypertension artérielle' },
  { key: 'anamnese', label: 'Anamnèse', example: 'Patient suivi pour [pathologie]. Traitement actuel: [traitement].', rows: 4 },
  { key: 'examen_clinique', label: 'Examen clinique', example: 'PA: [pa] mmHg, FC: [fc]/min', rows: 4 },
  { key: 'diagnostic', label: 'Diagnostic', example: 'HTA [équilibrée/non équilibrée]' },
  { key: 'prescriptions', label: 'Traitement et conseils', example: 'Prochain contrôle: [délai]', rows: 3 },
];

export default function TemplateFormDialog({ template, category = 'Médecine générale', onSave, onClose, isEditing, isSaving }) {
  const [name, setName] = useState(template?.name || '');
  const [chosen, setChosen] = useState(template?.category || category);
  const [content, setContent] = useState(template?.content || {});
  // Une ancienne catégorie écrite à la main reste proposée.
  const categories = [...new Set([...ALL_SPECIALTIES.map((s) => s.label), chosen])];

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Modifier le modèle' : 'Nouveau modèle de consultation'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="modele-nom">Nom du modèle</Label>
              <Input id="modele-nom" value={name} onChange={(e) => setName(e.target.value)} placeholder="Suivi diabète type 2" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="modele-categorie">Spécialité</Label>
              <Select value={chosen} onValueChange={setChosen}>
                <SelectTrigger id="modele-categorie"><SelectValue /></SelectTrigger>
                <SelectContent>{categories.map((each) => <SelectItem key={each} value={each}>{each}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Écrivez entre crochets ce qui reste à remplir, par exemple [température]. Le logiciel le rappelle avant d&apos;enregistrer la consultation.
          </p>
          {FIELDS.map(({ key, label, example, rows }) => {
            const Field = rows ? Textarea : Input;
            return (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={`modele-${key}`}>{label}</Label>
                <Field
                  id={`modele-${key}`} rows={rows} placeholder={example}
                  value={content[key] || ''} onChange={(e) => setContent((known) => ({ ...known, [key]: e.target.value }))}
                />
              </div>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSaving}>Annuler</Button>
          <Button onClick={() => onSave({ name: name.trim(), category: chosen, content })} disabled={!name.trim() || isSaving}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
