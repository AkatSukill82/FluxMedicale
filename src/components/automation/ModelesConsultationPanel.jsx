import React from 'react';
import TemplateLibrary from '@/components/consultation-templates/TemplateLibrary';

/** Les modèles de consultation du médecin, à lire, à copier et à adapter. */
export default function ModelesConsultationPanel() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Modèles de consultation</h1>
      <TemplateLibrary />
    </div>
  );
}
