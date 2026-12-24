import React, { Suspense } from 'react';
import TemplateLibrary from '@/components/consultation-templates/loadLibrary';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Choix d'un modèle pendant la consultation. */
export default function ConsultationTemplates({ isOpen, onClose, onSelectTemplate }) {
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="flex max-h-[85dvh] max-w-3xl flex-col overflow-hidden"
        // Sur tablette et téléphone, le clavier cacherait la liste.
        onOpenAutoFocus={(event) => {
          if (!window.matchMedia('(pointer: coarse)').matches) return;
          event.preventDefault();
          event.currentTarget.focus();
        }}
      >
        <DialogHeader><DialogTitle>Utiliser un modèle</DialogTitle></DialogHeader>
        <Suspense fallback={<p className="py-6 text-muted-foreground">Chargement…</p>}>
          <TemplateLibrary
            listClassName="-mx-1 min-h-0 flex-1 overflow-y-auto px-1"
            onChoose={(template) => { onSelectTemplate(template); onClose(); }}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
