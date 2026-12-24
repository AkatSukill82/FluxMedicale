import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Ellipsis, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { tr } from '@/i18n/translate';
import { plainError } from '@/lib/plainError';
import { categoryOf, myGroups, otherGroups, searchTemplates } from './order';
import TemplateFormDialog from './TemplateFormDialog';
import TemplatePreview from './TemplatePreview';

const EMPTY = [];
/** D'anciens modèles n'ont pas d'identifiant : ils se reconnaissent à leur contenu. */
const isSame = (a, b) => (a.id || b.id ? a.id === b.id : JSON.stringify(a) === JSON.stringify(b));

/** Modèles du médecin, gardés dans son compte. */
function useOwnTemplates() {
  const queryClient = useQueryClient();
  const { data: user, isLoading, isError, refetch } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const save = useMutation({
    // Relus juste avant d'écrire : un modèle ajouté sur un autre appareil n'est pas effacé.
    mutationFn: async (change) => {
      const templates = change((await base44.auth.me()).consultation_templates || EMPTY);
      await base44.auth.updateMe({ consultation_templates: templates });
      return templates;
    },
    onSuccess: (templates) => {
      queryClient.setQueryData(['currentUser'], (known) => known && { ...known, consultation_templates: templates });
      queryClient.invalidateQueries({ queryKey: ['currentUser'] });
    },
    onError: (error) => toast.error("Vos modèles n'ont pas été enregistrés", { description: plainError(error) }),
  });
  return { own: user?.consultation_templates || EMPTY, specialty: user?.specialite, isLoading, isError, refetch, save };
}

/**
 * Les modèles de consultation : ceux du médecin d'abord, la recherche dans tous, et les autres
 * spécialités repliées en bas.
 *
 * @param {object} props
 * @param {(template: object) => void} [props.onChoose]  pendant une consultation ; sinon un modèle s'ouvre pour être lu
 * @param {string} [props.listClassName]
 */
export default function TemplateLibrary({ onChoose, listClassName }) {
  const { own, specialty, isLoading, isError, refetch, save } = useOwnTemplates();
  const [term, setTerm] = useState('');
  const [showsOthers, setShowsOthers] = useState(false);
  const [preview, setPreview] = useState(null);
  const [editor, setEditor] = useState(null); // { template } à modifier, { copy } à adapter, {} pour un nouveau
  const found = searchTemplates(own, specialty, term);

  const store = (content) => {
    const { template } = editor;
    save.mutate(
      (all) => (template
        ? all.map((t) => (isSame(t, template) ? { ...t, ...content, id: t.id || crypto.randomUUID() } : t))
        : [...all, { ...content, id: crypto.randomUUID() }]),
      { onSuccess: () => { toast.success('Modèle enregistré'); setEditor(null); } },
    );
  };
  const remove = async (template) => {
    if (!(await ask({ title: `Supprimer le modèle « ${template.name} » ?`, confirm: 'Supprimer', danger: true }))) return;
    save.mutate((all) => all.filter((t) => !isSame(t, template)), { onSuccess: () => toast.success('Modèle supprimé') });
  };

  const list = (templates, showsCategory) => (
    <ul className="grid gap-x-8 sm:grid-cols-2">
      {templates.map((template, index) => (
        <li key={template.id || `${template.name}-${index}`} className="flex items-center border-b">
          <button
            type="button"
            className="min-h-11 min-w-0 flex-1 rounded-lg py-2 text-left [overflow-wrap:anywhere] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => (onChoose ? onChoose(template) : setPreview(template))}
          >
            {template.name}
            {showsCategory && template.category && <span className="block text-sm text-muted-foreground">{template.category}</span>}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Autres choix : ${template.name}`}><Ellipsis /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onChoose && <DropdownMenuItem onSelect={() => setPreview(template)}>Lire</DropdownMenuItem>}
              {!template.is_default && <DropdownMenuItem onSelect={() => setEditor({ template })}>Modifier</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => setEditor({ copy: { ...template, name: tr(`${template.name} (copie)`) } })}>Copier et adapter</DropdownMenuItem>
              {!template.is_default && <DropdownMenuItem onSelect={() => remove(template)}>Supprimer</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="flex gap-2">
        <Input type="search" aria-label="Chercher un modèle, toutes spécialités" placeholder="Chercher dans tous les modèles" value={term} onChange={(e) => setTerm(e.target.value)} />
        <Button variant="outline" className="max-sm:w-11 max-sm:shrink-0 max-sm:px-0" onClick={() => setEditor({})}><Plus /> <span className="max-sm:sr-only">Nouveau modèle</span></Button>
      </div>
      {/* La recherche ouvre une liste neuve, en haut : sinon elle garde le défilement de l'autre. */}
      <div key={found ? 'recherche' : 'liste'} className={cn('space-y-5', listClassName)}>
        <p className="text-sm text-muted-foreground">Ce sont des trames : adaptez-les à chaque patient et complétez ce qui est entre crochets.</p>
        {isError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-2">
            <p>Vos propres modèles n&apos;ont pas pu être chargés.</p>
            <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        )}
        {isLoading ? <p className="py-6 text-muted-foreground">Chargement…</p>
          : found ? (
            found.length ? <section aria-label="Modèles trouvés">{list(found, true)}</section>
              : <p role="status" className="rounded-3xl bg-secondary px-5 py-6 text-center text-muted-foreground">Aucun modèle trouvé. Essayez un autre mot.</p>
          ) : (
            <>
              {myGroups(own, specialty).map(({ title, templates }) => (
                <section key={title} aria-label={title}>
                  <h3 className="font-semibold">{title}</h3>
                  {list(templates)}
                </section>
              ))}
              <div>
                <Button variant="ghost" className="-ml-5 text-muted-foreground" aria-expanded={showsOthers} onClick={() => setShowsOthers(!showsOthers)}>
                  Autres spécialités <ChevronDown className={cn('transition-transform', showsOthers && 'rotate-180')} />
                </Button>
                {showsOthers && (
                  <Accordion type="single" collapsible className="border-t">
                    {otherGroups(specialty).map(({ title, templates }) => (
                      <AccordionItem key={title} value={title}>
                        <AccordionTrigger className="min-h-11 py-2 text-base font-normal">{title}</AccordionTrigger>
                        <AccordionContent className="pl-4 text-base">{list(templates)}</AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                )}
              </div>
            </>
          )}
      </div>

      {preview && <TemplatePreview template={preview} onChoose={onChoose} onClose={() => setPreview(null)} />}
      {editor && (
        <TemplateFormDialog
          template={editor.template || editor.copy}
          category={categoryOf(specialty)}
          isEditing={!!editor.template}
          isSaving={save.isPending}
          onSave={store}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}
