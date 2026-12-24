import React from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const FIELDS = [
  ['motif', 'Motif'],
  ['anamnese', 'Anamnèse'],
  ['examen_clinique', 'Examen clinique'],
  ['diagnostic', 'Diagnostic'],
  ['prescriptions', 'Traitement et conseils'],
];

/** Le texte, avec ce qui reste à remplir mis en évidence. */
const withFields = (text) => text.split(/(\[[^\]]+\])/g).map((part, i) => (
  part.startsWith('[') ? <span key={i} className="rounded bg-blush-soft px-1">{part}</span> : part
));

export default function TemplatePreview({ template, onChoose, onClose }) {
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{template.name}</DialogTitle>
          {template.category && <DialogDescription>{template.category}</DialogDescription>}
        </DialogHeader>
        <dl className="space-y-3">
          {FIELDS.filter(([key]) => template.content?.[key]).map(([key, label]) => (
            <div key={key}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{withFields(template.content[key])}</dd>
            </div>
          ))}
        </dl>
        {onChoose && <DialogFooter><Button onClick={() => onChoose(template)}>Utiliser ce modèle</Button></DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}
