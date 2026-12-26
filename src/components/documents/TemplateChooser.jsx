import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { FilePlus2, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useI18n } from '../i18n/i18nContext';
import { LookIcon } from '../patients/record/look';

const CATEGORIES = {
  DEMANDE_EXAMEN: 'docs.cat.examRequests', LETTRE_LIAISON: 'docs.cat.liaisonLetters', CERTIFICAT_MEDICAL: 'docs.cat.certificates', CERTIFICAT: 'docs.cat.certificates',
  RAPPORT_CONSULTATION: 'docs.cat.reports', ATTESTATION: 'docs.cat.attestations', ORDONNANCE: 'docs.cat.prescriptions', AUTRE: 'docs.cat.other',
};
const PLAIN_CATEGORIES = { CONSULTATION: 'Consultations', COURRIER: 'Courriers', POST_OP: 'Post-opératoire', PATHOLOGIE: 'Pathologies' };
const BLANK = { name: 'Nouveau document', category: 'AUTRE', content_source: '' };

/** Un modèle peut décrire plusieurs documents : chacun est proposé séparément. */
const documentsOf = (template) => {
  const bundle = template.documents_bundle || [];
  if (bundle.length === 0) return [{ ...template, key: template.id, content_source: template.consultation_notes_template || '' }];
  return bundle.map((item, index) => ({ ...template, key: `${template.id}-${index}`, name: item.title || template.name, document_type: item.document_type, content_source: item.content_template || '' }));
};

const CARD = 'flex min-h-14 w-full items-center gap-3 rounded-xl bg-card p-3 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Les modèles de documents, par genre, et la page blanche. `onChoose` reçoit de quoi ouvrir l'éditeur. */
export default function TemplateChooser({ onChoose }) {
  const { t } = useI18n();
  const { data: templates = [], isLoading } = useQuery({
    // Même préfixe que la page Modèles, pour être rafraîchi avec elle
    queryKey: ['templates', 'documents-tab'],
    queryFn: () => base44.entities.DocumentTemplate.list('-usage_count', 50),
  });
  const groups = new Map();
  templates.flatMap(documentsOf).forEach((template) => {
    const key = template.category || 'AUTRE';
    groups.set(key, [...(groups.get(key) || []), template]);
  });

  return (
    <div className="space-y-4">
      <button type="button" className={CARD} onClick={() => onChoose(BLANK)}>
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-secondary"><FilePlus2 className="h-4 w-4" /></span>
        <span className="font-semibold">Document vierge</span>
      </button>
      {isLoading ? <div className="flex justify-center p-4"><Loader2 className="animate-spin" aria-label="Chargement" /></div>
        : groups.size === 0 && <p className="px-1 text-muted-foreground">Aucun modèle de document. Créez-en dans la page Documentation, ou partez d&apos;un document vierge.</p>}
      {[...groups].map(([category, list]) => (
        <section key={category}>
          <h3 className="mb-1.5 px-1 text-sm font-semibold text-muted-foreground">{CATEGORIES[category] ? t(CATEGORIES[category]) : PLAIN_CATEGORIES[category] || category}</h3>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-2">
            {list.map((template) => (
              <li key={template.key}>
                <button type="button" className={`${CARD} h-full`} onClick={() => onChoose(template)}>
                  <LookIcon look="document" />
                  <span className="min-w-0"><span translate="no" className="block break-words font-semibold leading-snug">{template.name}</span>{template.subcategory && <span translate="no" className="block break-words text-sm text-muted-foreground">{template.subcategory}</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
