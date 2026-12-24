import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { findText } from './extensions';

const FIELD = 'h-10 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-48 sm:flex-none';

/** Rechercher et remplacer dans la lettre. */
export default function SearchBar({ editor, isLocked, onClose }) {
  const [term, setTerm] = useState(() => {
    const { from, to } = editor.state.selection;
    return editor.state.doc.textBetween(from, to, ' ').slice(0, 80);
  });
  const [other, setOther] = useState('');
  const [current, setCurrent] = useState(0);
  const [version, setVersion] = useState(0);
  const field = useRef(null);
  const matches = findText(editor.state.doc, term);
  const index = matches.length ? Math.min(current, matches.length - 1) : 0;

  useEffect(() => { field.current.focus(); field.current.select(); }, []);
  useEffect(() => {
    const changed = () => setVersion((n) => n + 1);
    editor.on('update', changed);
    return () => { editor.off('update', changed); if (!editor.isDestroyed) editor.commands.showMatches([], 0); };
  }, [editor]);
  useEffect(() => {
    editor.commands.showMatches(matches, index);
    if (matches.length) editor.view.dom.querySelector('.trouve-ici')?.scrollIntoView({ block: 'center' });
  }, [editor, term, index, version]);

  const go = (step) => setCurrent(matches.length ? (index + step + matches.length) % matches.length : 0);
  const replace = (list) => {
    // De la fin vers le début : les places suivantes ne bougent pas.
    editor.chain().command(({ tr }) => {
      [...list].reverse().forEach(({ from, to }) => tr.insertText(other, from, to));
      return true;
    }).run();
  };
  const onKeyDown = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); editor.commands.focus(); }
    if (event.key === 'Enter') { event.preventDefault(); go(event.shiftKey ? -1 : 1); }
  };

  return (
    <div role="search" aria-label="Dans la lettre" onKeyDown={onKeyDown} className="flex flex-wrap items-center gap-2 border-b bg-sidebar px-3 py-2 lg:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
        <input ref={field} aria-label="Rechercher" placeholder="Rechercher" value={term} onChange={(e) => { setTerm(e.target.value); setCurrent(0); }} className={FIELD} />
        <span role="status" className="tabular w-16 shrink-0 text-center text-sm text-muted-foreground">{term ? `${matches.length ? index + 1 : 0} sur ${matches.length}` : ''}</span>
        <Button type="button" variant="ghost" size="icon" aria-label="Précédent" disabled={!matches.length} onClick={() => go(-1)}><ChevronUp /></Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Suivant" disabled={!matches.length} onClick={() => go(1)}><ChevronDown /></Button>
      </div>
      {!isLocked && (
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <input aria-label="Remplacer par" placeholder="Remplacer par" value={other} onChange={(e) => setOther(e.target.value)} className={FIELD} />
          <Button type="button" variant="outline" size="sm" disabled={!matches.length} onClick={() => replace([matches[index]])}>Remplacer</Button>
          <Button type="button" variant="outline" size="sm" disabled={!matches.length} onClick={() => replace(matches)}>Tout</Button>
        </div>
      )}
      <Button type="button" variant="ghost" size="icon" aria-label="Fermer la recherche" className="ml-auto" onClick={onClose}><X /></Button>
    </div>
  );
}
