import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { plainError } from '@/lib/plainError';
import { normalizeText } from '../prescriptions/drugSafety';
import { macroGroups, OWN, valueOf } from './macros';
import { tr } from '@/i18n/translate';

const ITEM = 'flex min-h-10 w-full flex-col justify-center rounded-xl px-3 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11';

/** Nouvelle macro, ou correction d'une macro de la personne. */
function MyMacroDialog({ macro, onSave, onClose }) {
  const [name, setName] = useState(macro?.name || '');
  const [text, setText] = useState(macro?.text || '');
  const [isSaving, setIsSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!name.trim()) return;
    setIsSaving(true);
    const saved = { id: macro?.id || crypto.randomUUID(), name: name.trim(), text: text.trim() };
    try {
      await onSave((all) => (all.some((m) => m.id === saved.id) ? all.map((m) => (m.id === saved.id ? saved : m)) : [...all, saved]));
      onClose(saved);
    } catch (error) {
      toast.error("La macro n'a pas été enregistrée", { description: plainError(error) });
      setIsSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isSaving) onClose(null); }}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{macro ? 'Modifier la macro' : 'Nouvelle macro'}</DialogTitle>
            <DialogDescription>Un texte que vous placez d&apos;un geste dans vos lettres. N&apos;y mettez pas de données de patient.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="macro-nom">Nom</Label>
              <Input id="macro-nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" placeholder="Horaires du cabinet" />
            </div>
            <div>
              <Label htmlFor="macro-texte">Texte</Label>
              <Textarea id="macro-texte" value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Du lundi au vendredi, de 8 h à 18 h" />
              <p className="mt-1.5 text-sm text-muted-foreground">Laissé vide, le texte vous sera demandé à chaque impression.</p>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose(null)} disabled={isSaving}>Annuler</Button>
            <Button type="submit" disabled={!name.trim() || isSaving}>Enregistrer</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Tout ce qui se remplit seul dans une lettre. Chaque ligne montre la valeur du patient affiché. */
export default function MacroMenu({ editor, rights, own, onSaveOwn, context, onUsed }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [edited, setEdited] = useState(null); // une macro, ou 'new'
  const list = useRef(null);
  const groups = useMemo(() => macroGroups(rights), [rights]);
  const wanted = normalizeText(filter);
  const shown = groups.map(({ group, macros }) => ({ group, macros: macros.filter((m) => !wanted || normalizeText([m.label, group, m.hint || ''].map(tr).join(' ')).includes(wanted)) })).filter(({ macros }) => macros.length);
  const mine = own.filter((m) => !wanted || normalizeText(m.name).includes(wanted));

  const insert = (key, label) => {
    // Tout de suite : `focus()` attend l'image suivante, et ce qu'on tape entre-temps irait encore au menu.
    if (open) editor.view.focus();
    editor.chain().focus().insertMacro(key, label).run();
    onUsed?.();
    setOpen(false);
    setFilter('');
  };
  const remove = async (macro) => {
    setOpen(false);
    if (!(await ask({ title: `Supprimer « ${macro.name} » ?`, text: 'Les lettres qui l’utilisent garderont un champ vide, signalé avant l’impression.', confirm: 'Supprimer', danger: true }))) return;
    onSaveOwn((all) => all.filter((m) => m.id !== macro.id)).catch((error) => toast.error("La macro n'a pas été supprimée", { description: plainError(error) }));
  };
  const example = (macro) => (context.patient && valueOf(macro.key, context).split('\n')[0]) || macro.hint;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="shrink-0 bg-blush hover:bg-blush-deep/30">Macros <ChevronDown /></Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="flex max-h-[min(32rem,70dvh)] w-[min(22rem,calc(100vw-1.5rem))] flex-col rounded-2xl p-0" onCloseAutoFocus={(event) => event.preventDefault()}>
          <div className="border-b p-3">
            <Input
              aria-label="Chercher une macro" placeholder="Nom, adresse, compte…" value={filter} onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); list.current.querySelector('button')?.click(); } }}
            />
          </div>
          <div ref={list} className="min-h-0 flex-1 overflow-y-auto p-2">
            {shown.map(({ group, macros }) => (
              <section key={group} aria-label={group}>
                <h3 className="px-3 pb-0.5 pt-2 text-sm text-muted-foreground">{group}</h3>
                {macros.map((macro) => (
                  <button key={macro.key} type="button" className={ITEM} onClick={() => insert(macro.key, tr(macro.label))}>
                    <span>{macro.label}</span>
                    {example(macro) && <span className="w-full truncate text-sm text-muted-foreground">{example(macro)}</span>}
                  </button>
                ))}
              </section>
            ))}
            {(mine.length > 0 || !wanted) && (
              <section aria-label="Mes macros">
                <h3 className="px-3 pb-0.5 pt-2 text-sm text-muted-foreground">Mes macros</h3>
                {mine.map((macro) => (
                  <div key={macro.id} className="flex items-center gap-1">
                    <button type="button" className={ITEM} onClick={() => insert(OWN + macro.id, macro.name)}>
                      <span className="[overflow-wrap:anywhere]">{macro.name}</span>
                      <span className="line-clamp-1 text-sm text-muted-foreground">{macro.text || "Demandé à l'impression"}</span>
                    </button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Modifier ${macro.name}`} onClick={() => { setOpen(false); setEdited(macro); }}><Pencil /></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Supprimer ${macro.name}`} onClick={() => remove(macro)}><Trash2 /></Button>
                  </div>
                ))}
                <button type="button" className={ITEM} onClick={() => { setOpen(false); setEdited('new'); }}><span className="flex items-center gap-2"><Plus className="h-4 w-4" /> Créer une macro</span></button>
              </section>
            )}
            {!shown.length && !mine.length && <p className="px-3 py-2 text-sm text-muted-foreground">Aucune macro de ce nom.</p>}
          </div>
        </PopoverContent>
      </Popover>
      {edited && (
        <MyMacroDialog
          macro={edited === 'new' ? null : edited} onSave={onSaveOwn}
          onClose={(saved) => { if (saved && edited === 'new') insert(OWN + saved.id, saved.name); setEdited(null); }}
        />
      )}
    </>
  );
}
