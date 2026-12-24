import React, { useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { tr } from '@/i18n/translate';
import { COLON } from '@/i18n/language';

function LineForm({ label, initial = '', submitLabel, isSaving, onSave, onCancel }) {
  const [text, setText] = useState(initial);
  const submit = async (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    // En cas d'échec, le texte reste dans le champ.
    await onSave(text.trim()).then(onCancel, () => {});
  };
  return (
    <form onSubmit={submit} className="flex w-full flex-wrap items-center gap-2">
      <Input autoFocus aria-label={label} value={text} maxLength={500} onChange={(event) => setText(event.target.value)} className="min-w-0 flex-1 basis-60" />
      <Button type="submit" size="sm" disabled={isSaving || !text.trim()}>{submitLabel}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Annuler</Button>
    </form>
  );
}

const Tool = ({ label, onClick, disabled, icon: Icon }) => (
  <Button type="button" size="icon" variant="ghost" className="h-10 w-10 [&_svg]:size-4" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
    <Icon />
  </Button>
);

/** Une ligne de texte. En mode modification, l'administrateur peut la corriger, la cacher ou la remettre. */
export default function EditableLine({ line, place, suffix = '', isEditing, isSaving, edit, className }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isEditing) return <span className={className}>{line.text}{suffix}</span>;
  if (isOpen) {
    return (
      <LineForm
        label="Texte" initial={line.text} submitLabel="Enregistrer" isSaving={isSaving} onCancel={() => setIsOpen(false)}
        onSave={(text) => edit({ action: 'change', place, line, values: { text } })}
      />
    );
  }
  const short = line.text.length > 40 ? `${line.text.slice(0, 40)}…` : line.text;
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      <span className={cn('min-w-0 flex-1', className, line.isHidden && 'text-muted-foreground line-through')}>{line.text}{suffix}</span>
      <Tool label={`Modifier : ${short}`} icon={Pencil} onClick={() => setIsOpen(true)} />
      {line.isAdded
        ? <Tool label={`Supprimer : ${short}`} icon={Trash2} disabled={isSaving} onClick={() => edit({ action: 'remove', line }).catch(() => {})} />
        : (
          <>
            <Tool
              label={`${tr(line.isHidden ? 'Afficher' : 'Cacher')}${COLON}${short}`} icon={line.isHidden ? Eye : EyeOff} disabled={isSaving}
              onClick={() => edit({ action: 'change', place, line, values: { hidden: !line.isHidden } }).catch(() => {})}
            />
            {line.editId && <Tool label={`Texte d'origine : ${short}`} icon={Undo2} disabled={isSaving} onClick={() => edit({ action: 'remove', line }).catch(() => {})} />}
          </>
        )}
    </span>
  );
}

/** Ajout d'une ligne à la fin d'une liste. */
export function AddLine({ place, kinds, isSaving, edit }) {
  const [kind, setKind] = useState(null);
  if (kind === null) {
    return (
      <div className="flex flex-wrap gap-2">
        {(kinds || [['', 'Ajouter une ligne']]).map(([value, label]) => (
          <Button key={label} type="button" size="sm" variant="secondary" onClick={() => setKind(value)}><Plus /> {label}</Button>
        ))}
      </div>
    );
  }
  return (
    <LineForm
      label="Nouvelle ligne" submitLabel="Ajouter" isSaving={isSaving} onCancel={() => setKind(null)}
      onSave={(text) => edit({ action: 'add', place, kind: kind || undefined, text })}
    />
  );
}
