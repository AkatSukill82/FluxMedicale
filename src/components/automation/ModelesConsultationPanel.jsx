import React, { Suspense } from 'react';
import TemplateLibrary from '@/components/consultation-templates/loadLibrary';

/** Les modèles de consultation du médecin, à lire, à copier et à adapter. */
export default function ModelesConsultationPanel() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Modèles de consultation</h1>
      <Suspense fallback={<p className="py-6 text-muted-foreground">Chargement…</p>}><TemplateLibrary /></Suspense>
    </div>
  );
}
