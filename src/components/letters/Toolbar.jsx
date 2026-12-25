import React, { useRef, useState } from 'react';
import { useEditorState } from '@tiptap/react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, ChevronDown, Columns3, Eraser, Highlighter, ImagePlus, Indent, Italic, Link2,
  List, ListOrdered, Minus, Outdent, PaintBucket, Plus, Redo2, Rows3, Search, SeparatorHorizontal, Strikethrough, Subscript, Superscript,
  Table2, Trash2, Underline, Undo2, UnfoldVertical,
} from 'lucide-react';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { DEFAULT_LINE_HEIGHT, LINE_HEIGHTS } from './extensions';
import { DEFAULT_FONT, DEFAULT_SIZE, FONTS, SIZES, widestImage } from './letterStyle';
import { LOCALE, COLON } from '@/i18n/language';
import { tr } from '@/i18n/translate';

const STYLES = [['p', 'Normal'], ['1', 'Titre'], ['2', 'Sous-titre'], ['3', 'Intertitre'], ['quote', 'Citation']];
const HEADING_SIZES = { 1: 18, 2: 14, 3: 12 };
const INKS = [['Noir', null], ['Gris', '#5f5b66'], ['Rouge', '#b3202c'], ['Orange', '#b45309'], ['Vert', '#1f7a3d'], ['Bleu', '#1a4d99'], ['Violet', '#6b3fa0'], ['Bleu nuit', '#25203a']];
const TINTS = [['Aucune', null], ['Jaune', '#fff2a8'], ['Vert', '#d3f2d3'], ['Bleu', '#d5e8fb'], ['Rose pâle', '#ffdce1'], ['Lilas', '#e8def8'], ['Gris clair', '#efedf4'], ['Gris', '#d9d6e0']];
const TOOL = 'relative inline-flex h-9 min-w-8 shrink-0 items-center justify-center gap-0.5 rounded-lg px-1.5 text-sm [&_svg]:h-[1.125rem] [&_svg]:w-[1.125rem] [@media(pointer:coarse)]:[&_svg]:h-5 [@media(pointer:coarse)]:[&_svg]:w-5 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-11';

/** Un bouton de la barre. La sélection reste dans la lettre. */
export const Tool = React.forwardRef(function Tool({ label, active, className, children, ...props }, ref) {
  return (
    <button
      ref={ref} type="button" aria-label={label} title={label} aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      className={cn(TOOL, active && 'bg-blush hover:bg-blush', className)} {...props}
    >
      {children}
    </button>
  );
});

const Bar = () => <span aria-hidden="true" className="mx-0.5 h-6 w-px shrink-0 bg-border" />;
/** Le menu se ferme sans reprendre la main à l'éditeur. */
const stay = (event) => event.preventDefault();

function Choice({ label, value, options, onChoose, className }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`${tr(label)}${COLON}${tr(value)}`} title={label} className={cn(TOOL, 'justify-between border border-input px-2.5', className)}>
          <span className="truncate">{value}</span><ChevronDown className="!h-4 !w-4 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onCloseAutoFocus={stay} className="max-h-80 overflow-y-auto">
        {options.map(([key, name, style]) => (
          <DropdownMenuCheckboxItem key={key} checked={name === value} onSelect={() => onChoose(key)}><span style={style}>{name}</span></DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Swatches({ label, icon, colours, current, onChoose }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Tool label={label}>
          {icon}
          <span aria-hidden="true" className="absolute inset-x-2 bottom-1 h-[3px] rounded-full" style={{ background: current || '#1d1a26' }} />
        </Tool>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto rounded-2xl p-3" onCloseAutoFocus={stay}>
        <p className="mb-2 text-sm text-muted-foreground">{label}</p>
        <div className="grid grid-cols-4 gap-1.5">
          {colours.map(([name, colour]) => (
            <button
              key={name} type="button" aria-label={name} title={name} onClick={() => { onChoose(colour); setOpen(false); }}
              className={cn('grid h-10 w-10 place-items-center rounded-xl border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', (current || null) === colour && 'ring-2 ring-primary ring-offset-1')}
              style={{ background: colour || (name === 'Noir' ? '#000' : '#fff') }}
            >
              {name === 'Aucune' && <span aria-hidden="true" className="h-px w-7 -rotate-45 bg-destructive" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Grille : on touche la dernière case du tableau voulu. */
function TablePicker({ editor }) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState([3, 3]);
  const insert = (rows, cols) => {
    // Tout de suite, sinon les premières lettres tapées iraient encore au menu.
    editor.view.focus();
    editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Tool label="Tableau"><Table2 /></Tool></PopoverTrigger>
      <PopoverContent align="start" className="w-auto rounded-2xl p-3" onCloseAutoFocus={stay}>
        <p className="tabular mb-2 text-sm" aria-live="polite">Tableau de {size[1]} colonnes et {size[0]} lignes</p>
        <div className="grid grid-cols-8 gap-1">
          {Array.from({ length: 48 }, (_, i) => [Math.floor(i / 8) + 1, (i % 8) + 1]).map(([row, col]) => (
            <button
              key={`${row}-${col}`} type="button" aria-label={`${col} colonnes, ${row} lignes`}
              onMouseEnter={() => setSize([row, col])} onFocus={() => setSize([row, col])} onClick={() => insert(row, col)}
              className={cn('h-6 w-6 rounded border [@media(pointer:coarse)]:h-8 [@media(pointer:coarse)]:w-8 focus-visible:outline-none', row <= size[0] && col <= size[1] ? 'border-blush-deep bg-blush' : 'bg-card')}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function LinkTool({ editor, href }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const save = (event) => {
    event.preventDefault();
    const address = text.trim();
    const chain = editor.chain().focus().extendMarkRange('link');
    if (!address) chain.unsetLink().run();
    else {
      const link = { href: /^[\w.+-]+@[\w.-]+$/.test(address) ? `mailto:${address}` : /^(https?|mailto|tel):/i.test(address) ? address : `https://${address}` };
      if (editor.state.selection.empty && !href) chain.insertContent({ type: 'text', text: address, marks: [{ type: 'link', attrs: link }] }).run();
      else chain.setLink(link).run();
    }
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={(next) => { if (next) setText(href || ''); setOpen(next); }}>
      <PopoverTrigger asChild><Tool label="Lien" active={!!href}><Link2 /></Tool></PopoverTrigger>
      <PopoverContent align="start" className="w-80 rounded-2xl p-3" onCloseAutoFocus={stay}>
        <form onSubmit={save} className="flex gap-2">
          <input aria-label="Adresse du lien" value={text} onChange={(e) => setText(e.target.value)} placeholder="www.exemple.be" className="h-11 min-w-0 flex-1 rounded-xl border border-input px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground">OK</button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

const read = ({ editor }) => {
  if (!editor) return null;
  const text = editor.getAttributes('textStyle');
  const block = editor.isActive('heading') ? editor.getAttributes('heading') : editor.getAttributes('paragraph');
  const level = editor.isActive('heading') ? block.level : null;
  const picture = editor.isActive('image') ? editor.getAttributes('image') : null;
  const cell = editor.isActive('tableHeader') ? editor.getAttributes('tableHeader') : editor.getAttributes('tableCell');
  return {
    style: level ? String(level) : editor.isActive('blockquote') ? 'quote' : 'p',
    font: FONTS.find(([, family]) => family === text.fontFamily)?.[0] || (text.fontFamily ? text.fontFamily.split(',')[0].replace(/["']/g, '') : DEFAULT_FONT),
    size: parseFloat(text.fontSize) || HEADING_SIZES[level] || DEFAULT_SIZE,
    ink: text.color, tint: text.backgroundColor,
    bold: editor.isActive('bold'), italic: editor.isActive('italic'), underline: editor.isActive('underline'), strike: editor.isActive('strike'),
    sub: editor.isActive('subscript'), sup: editor.isActive('superscript'),
    align: block.textAlign || 'left', lineHeight: block.lineHeight || DEFAULT_LINE_HEIGHT, tight: !!block.tight,
    bullets: editor.isActive('bulletList'), numbers: editor.isActive('orderedList'),
    href: editor.getAttributes('link').href || '',
    canUndo: editor.can().undo(), canRedo: editor.can().redo(),
    inTable: editor.isActive('table'), borderless: !!editor.getAttributes('table').borderless, cellTint: cell.background,
    canMerge: editor.can().mergeCells(), canSplit: editor.can().splitCell(),
    picture: picture && { place: picture.place, width: picture.width, height: picture.height },
  };
};

/** Même ordre et mêmes gestes que dans un traitement de texte. Les outils de tableau et d'image n'apparaissent qu'au besoin. */
export default function Toolbar({ editor, box, onPicture, onSearch, children }) {
  const s = useEditorState({ editor, selector: read });
  const file = useRef(null);
  if (!editor || !s) return null;
  const run = (change) => () => change(editor.chain().focus()).run();
  const setStyle = (key) => {
    const chain = editor.chain().focus();
    if (key === 'quote') chain.setParagraph().toggleBlockquote().run();
    else if (key === 'p') (s.style === 'quote' ? chain.lift('blockquote') : chain.setParagraph()).run();
    else chain.setHeading({ level: Number(key) }).unsetFontSize().run();
  };
  const setSize = (size) => editor.chain().focus().setFontSize(`${Math.min(96, Math.max(6, size))}pt`).run();
  const inList = s.bullets || s.numbers;
  const step = (way) => () => {
    const chain = editor.chain().focus();
    if (inList) (way > 0 ? chain.sinkListItem('listItem') : chain.liftListItem('listItem')).run();
    else chain.indentBy(way).run();
  };
  const resize = (share) => {
    const { width: known, height } = s.picture;
    const width = Math.min(Math.round(box.innerWidth * share), widestImage(known, height, box));
    editor.chain().focus().updateAttributes('image', { width, height: Math.round((width * height) / known) }).run();
  };

  return (
    <div className="border-b bg-card">
      <div role="toolbar" aria-label="Mise en forme" className="no-scrollbar flex items-center gap-0.5 overflow-x-auto px-3 py-1.5 md:flex-wrap md:overflow-visible lg:px-5">
        <Tool label="Annuler (Ctrl+Z)" disabled={!s.canUndo} onClick={run((c) => c.undo())}><Undo2 /></Tool>
        <Tool label="Rétablir (Ctrl+Y)" disabled={!s.canRedo} onClick={run((c) => c.redo())}><Redo2 /></Tool>
        <Bar />
        <Choice label="Style" value={STYLES.find(([key]) => key === s.style)[1]} options={STYLES} onChoose={setStyle} className="w-28" />
        <Choice label="Police" value={s.font} options={FONTS.map(([name, family]) => [family, name, { fontFamily: family }])} onChoose={(family) => editor.chain().focus().setFontFamily(family).run()} className="w-36" />
        <Choice label="Taille" value={String(s.size)} options={SIZES.map((size) => [size, String(size)])} onChoose={setSize} className="w-16" />
        <Bar />
        <Tool label="Gras (Ctrl+B)" active={s.bold} onClick={run((c) => c.toggleBold())}><Bold /></Tool>
        <Tool label="Italique (Ctrl+I)" active={s.italic} onClick={run((c) => c.toggleItalic())}><Italic /></Tool>
        <Tool label="Souligné (Ctrl+U)" active={s.underline} onClick={run((c) => c.toggleUnderline())}><Underline /></Tool>
        <Swatches label="Couleur du texte" icon={<Baseline />} colours={INKS} current={s.ink} onChoose={(colour) => (colour ? editor.chain().focus().setColor(colour) : editor.chain().focus().unsetColor()).run()} />
        <Swatches label="Surlignage" icon={<Highlighter />} colours={TINTS} current={s.tint || '#fff'} onChoose={(colour) => (colour ? editor.chain().focus().setBackgroundColor(colour) : editor.chain().focus().unsetBackgroundColor()).run()} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" aria-label="Autres mises en forme" title="Autres mises en forme" className={TOOL}><Strikethrough /><ChevronDown className="!h-4 !w-4 text-muted-foreground" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" onCloseAutoFocus={stay}>
            <DropdownMenuCheckboxItem checked={s.strike} onSelect={run((c) => c.toggleStrike())}><Strikethrough /> Barré</DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={s.sup} onSelect={run((c) => c.unsetSubscript().toggleSuperscript())}><Superscript /> Exposant</DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={s.sub} onSelect={run((c) => c.unsetSuperscript().toggleSubscript())}><Subscript /> Indice</DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="pl-8" onSelect={run((c) => c.unsetAllMarks().resetAttributes('paragraph', ['textAlign', 'indent', 'lineHeight', 'tight']))}><Eraser /> Effacer la mise en forme</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Bar />
        {[['left', 'À gauche', AlignLeft], ['center', 'Centrer', AlignCenter], ['right', 'À droite', AlignRight], ['justify', 'Justifier', AlignJustify]].map(([key, label, Icon]) => (
          <Tool key={key} label={label} active={s.align === key} onClick={run((c) => c.setTextAlign(key))}><Icon /></Tool>
        ))}
        <Bar />
        <Tool label="Liste à puces" active={s.bullets} onClick={run((c) => c.toggleBulletList())}><List /></Tool>
        <Tool label="Liste numérotée" active={s.numbers} onClick={run((c) => c.toggleOrderedList())}><ListOrdered /></Tool>
        <Tool label="Diminuer le retrait" onClick={step(-1)}><Outdent /></Tool>
        <Tool label="Augmenter le retrait" onClick={step(1)}><Indent /></Tool>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" aria-label="Interligne" title="Interligne" className={TOOL}><UnfoldVertical /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" onCloseAutoFocus={stay}>
            {LINE_HEIGHTS.map((height) => <DropdownMenuCheckboxItem key={height} checked={s.lineHeight === height} onSelect={run((c) => c.setLineHeight(height === DEFAULT_LINE_HEIGHT ? null : height))}>{height === DEFAULT_LINE_HEIGHT ? 'Normal' : height.toLocaleString(LOCALE)}</DropdownMenuCheckboxItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={!s.tight} onSelect={run((c) => c.setTight(!s.tight))}>Espace sous le paragraphe</DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Bar />
        <TablePicker editor={editor} />
        <Tool label="Image" onClick={() => file.current.click()}><ImagePlus /></Tool>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { const [chosen] = event.target.files; event.target.value = ''; if (chosen) onPicture(chosen); }} />
        <LinkTool editor={editor} href={s.href} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" aria-label="Insérer une ligne ou un saut de page" title="Insérer une ligne ou un saut de page" className={TOOL}><SeparatorHorizontal /><ChevronDown className="!h-4 !w-4 text-muted-foreground" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" onCloseAutoFocus={stay}>
            <DropdownMenuItem onSelect={run((c) => c.insertPageBreak())}><SeparatorHorizontal /> Saut de page</DropdownMenuItem>
            <DropdownMenuItem onSelect={run((c) => c.setHorizontalRule())}><Minus /> Ligne horizontale</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Tool label="Rechercher et remplacer (Ctrl+F)" onClick={onSearch}><Search /></Tool>
        <Bar />
        {children}
      </div>

      {s.inTable && (
        <div role="toolbar" aria-label="Tableau" className="no-scrollbar flex items-center gap-0.5 overflow-x-auto border-t bg-sidebar px-3 py-1 lg:px-5">
          <span className="shrink-0 pr-2 text-sm font-medium">Tableau</span>
          <Tool label="Ajouter une ligne dessous" onClick={run((c) => c.addRowAfter())}><Rows3 /><Plus className="!h-4 !w-4" /></Tool>
          <Tool label="Supprimer la ligne" onClick={run((c) => c.deleteRow())}><Rows3 /><Minus className="!h-4 !w-4" /></Tool>
          <Tool label="Ajouter une colonne à droite" onClick={run((c) => c.addColumnAfter())}><Columns3 /><Plus className="!h-4 !w-4" /></Tool>
          <Tool label="Supprimer la colonne" onClick={run((c) => c.deleteColumn())}><Columns3 /><Minus className="!h-4 !w-4" /></Tool>
          <Bar />
          {(s.canMerge || !s.canSplit) && <Tool label="Fusionner les cellules choisies" disabled={!s.canMerge} onClick={run((c) => c.mergeCells())}>Fusionner</Tool>}
          {s.canSplit && <Tool label="Séparer la cellule" onClick={run((c) => c.splitCell())}>Séparer</Tool>}
          <Swatches label="Couleur des cellules" icon={<PaintBucket />} colours={TINTS} current={s.cellTint || '#fff'} onChoose={(colour) => editor.chain().focus().setCellAttribute('background', colour).run()} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild><button type="button" className={cn(TOOL, 'px-2.5')}>Plus <ChevronDown className="!h-4 !w-4 text-muted-foreground" /></button></DropdownMenuTrigger>
            <DropdownMenuContent align="start" onCloseAutoFocus={stay}>
              <DropdownMenuItem onSelect={run((c) => c.addRowBefore())}>Ajouter une ligne dessus</DropdownMenuItem>
              <DropdownMenuItem onSelect={run((c) => c.addColumnBefore())}>Ajouter une colonne à gauche</DropdownMenuItem>
              <DropdownMenuItem onSelect={run((c) => c.toggleHeaderRow())}>Ligne d&apos;en-tête, oui ou non</DropdownMenuItem>
              <DropdownMenuItem onSelect={run((c) => c.toggleHeaderColumn())}>Colonne d&apos;en-tête, oui ou non</DropdownMenuItem>
              <DropdownMenuCheckboxItem checked={!s.borderless} onSelect={run((c) => c.updateAttributes('table', { borderless: !s.borderless }))}>Bordures</DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Tool label="Supprimer le tableau" onClick={run((c) => c.deleteTable())}><Trash2 /></Tool>
        </div>
      )}
      {s.picture && (
        <div role="toolbar" aria-label="Image" className="no-scrollbar flex items-center gap-0.5 overflow-x-auto border-t bg-sidebar px-3 py-1 lg:px-5">
          <span className="shrink-0 pr-2 text-sm font-medium">Image</span>
          {[['left', 'À gauche', AlignLeft], ['center', 'Centrer', AlignCenter], ['right', 'À droite', AlignRight]].map(([place, label, Icon]) => (
            <Tool key={place} label={`Image : ${label.toLowerCase()}`} active={s.picture.place === place} onClick={run((c) => c.updateAttributes('image', { place }))}><Icon /></Tool>
          ))}
          <Bar />
          {[0.25, 0.5, 1].map((share) => <Tool key={share} label={`Largeur ${share * 100} %`} className="px-2.5" onClick={() => resize(share)}>{share * 100} %</Tool>)}
          <Tool label="Supprimer l'image" onClick={run((c) => c.deleteSelection())}><Trash2 /></Tool>
        </div>
      )}
    </div>
  );
}
