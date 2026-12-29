import React, { Suspense } from 'react';
import { ChevronLeft } from 'lucide-react';
import TemplateLibrary from '@/components/consultation-templates/loadLibrary';
import { Button } from '@/components/ui/button';

/** Choix d'un modèle, à la place de la note : la saisie en cours attend dessous. */
export default function ConsultationTemplates({ onClose, onSelectTemplate }) {
  return (
    <section aria-label="Utiliser un modèle" className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-4 xl:px-5">
      <Button variant="ghost" size="sm" className="-ml-3 shrink-0 self-start text-muted-foreground" onClick={onClose}><ChevronLeft /> Retour à la consultation</Button>
      <Suspense fallback={<p className="py-6 text-muted-foreground">Chargement…</p>}>
        <TemplateLibrary
          listClassName="-mx-1 min-h-0 flex-1 px-1 pane:overflow-y-auto"
          onChoose={(template) => { onSelectTemplate(template); onClose(); }}
        />
      </Suspense>
    </section>
  );
}
