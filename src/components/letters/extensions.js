import { Extension, mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import StarterKit from '@tiptap/starter-kit';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';

const BLOCKS = ['paragraph', 'heading'];
const INDENT_CM = 1.25;
const MAX_INDENT = 8;
export const LINE_HEIGHTS = [1, 1.15, 1.35, 1.5, 2];
export const DEFAULT_LINE_HEIGHT = 1.35;

/** Champ rempli pour chaque destinataire. L'éditeur montre sa valeur dès qu'un patient est choisi. */
const Macro = Node.create({
  name: 'macro',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      key: { default: '', parseHTML: (el) => el.dataset.macro, renderHTML: ({ key }) => ({ 'data-macro': key }) },
      label: { default: '', parseHTML: (el) => el.dataset.nom || el.textContent, renderHTML: ({ label }) => ({ 'data-nom': label }) },
    };
  },
  parseHTML: () => [{ tag: 'span[data-macro]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', HTMLAttributes, node.attrs.label],
  renderText: ({ node }) => node.attrs.label,

  // Ce que chaque champ affiche en ce moment ; la page le change quand on passe d'un patient à l'autre.
  addStorage: () => ({ show: null, views: new Set() }),
  addCommands() {
    return {
      insertMacro: (key, label) => ({ commands }) => commands.insertContent({ type: 'macro', attrs: { key, label } }),
      showMacros: (show) => () => {
        this.storage.show = show;
        this.storage.views.forEach((view) => view.refresh());
        return true;
      },
    };
  },
  addNodeView() {
    const { storage } = this;
    return ({ node }) => {
      const dom = document.createElement('span');
      dom.dataset.macro = node.attrs.key;
      const view = {
        dom,
        refresh: () => {
          const { text, state, image } = storage.show?.(node.attrs.key, node.attrs.label) || { text: node.attrs.label, state: 'nom' };
          dom.replaceChildren(image?.() || text);
          dom.dataset.etat = state;
          dom.title = state === 'valeur' ? node.attrs.label : '';
        },
        destroy: () => storage.views.delete(view),
        ignoreMutation: () => true,
      };
      view.refresh();
      storage.views.add(view);
      return view;
    };
  },
});

const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  parseHTML: () => [
    { tag: 'div.saut-page' },
    // Saut de page collé depuis Word.
    { tag: 'br', priority: 60, getAttrs: (el) => (/always|page/.test(el.style.pageBreakBefore || el.style.breakBefore) ? {} : false) },
  ],
  renderHTML: () => ['div', { class: 'saut-page' }],
  addCommands() {
    return { insertPageBreak: () => ({ chain }) => chain().insertContent([{ type: 'pageBreak' }, { type: 'paragraph' }]).run() };
  },
  addKeyboardShortcuts() {
    return { 'Mod-Enter': () => this.editor.commands.insertPageBreak() };
  },
});

/** Une image gardée dans la lettre. Une image d'Internet est refusée : elle dirait à son site quand la lettre est ouverte. */
const Picture = Node.create({
  name: 'image',
  group: 'block',
  draggable: true,
  addAttributes() {
    const size = (name) => ({ default: null, parseHTML: (el) => Math.round(Number(el.getAttribute(name)) || el[name]) || null });
    return {
      src: { default: null },
      alt: { default: '' },
      width: size('width'),
      height: size('height'),
      place: {
        default: 'left',
        parseHTML: (el) => (el.classList.contains('centre') ? 'center' : el.classList.contains('droite') ? 'right' : 'left'),
        renderHTML: ({ place }) => ({ class: { center: 'centre', right: 'droite' }[place] }),
      },
    };
  },
  parseHTML: () => [{ tag: 'img[src^="data:image/"]' }],
  renderHTML: ({ HTMLAttributes }) => ['img', mergeAttributes(HTMLAttributes)],
  addCommands() {
    return { insertPicture: (attrs) => ({ commands }) => commands.insertContent({ type: 'image', attrs }) };
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node;
      const dom = document.createElement('div');
      const img = dom.appendChild(document.createElement('img'));
      const grip = dom.appendChild(document.createElement('span'));
      dom.className = 'image-lettre';
      grip.className = 'poignee';
      grip.title = 'Tirer pour changer la taille';
      const refresh = () => {
        const { src, alt, width, height, place } = current.attrs;
        img.src = src;
        img.alt = alt || '';
        img.draggable = false;
        if (width) img.width = width;
        if (height) img.height = height;
        // Jamais plus haute que la feuille, comme sur papier (voir fitImages).
        img.style.maxWidth = width && height ? `min(100%, calc(var(--haut-page, 1000px) * ${width / height}))` : '';
        dom.dataset.place = place;
      };
      refresh();
      // Une image collée sans dimensions : les siennes, sinon les pages se calculeraient sans elle.
      img.addEventListener('load', () => {
        const position = getPos();
        if ((current.attrs.width && current.attrs.height) || !editor.isEditable || typeof position !== 'number') return;
        const width = Math.min(img.naturalWidth, dom.parentElement?.clientWidth || img.naturalWidth);
        const height = Math.round((width * img.naturalHeight) / img.naturalWidth);
        editor.view.dispatch(editor.state.tr.setNodeMarkup(position, null, { ...current.attrs, width, height }).setMeta('addToHistory', false));
      });
      grip.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        grip.setPointerCapture(event.pointerId);
        const startX = event.clientX;
        const shown = img.getBoundingClientRect().width;
        const start = img.offsetWidth;
        const ratio = img.offsetHeight / start;
        const max = dom.parentElement.clientWidth;
        // Centrée, l'image grandit des deux côtés.
        const way = { center: 2, right: -1 }[current.attrs.place] || 1;
        const move = (e) => {
          const width = Math.min(max, Math.max(24, start + (way * (e.clientX - startX) * start) / shown));
          img.width = Math.round(width);
          img.height = Math.round(width * ratio);
        };
        const end = () => {
          grip.removeEventListener('pointermove', move);
          const position = getPos();
          if (typeof position === 'number') editor.view.dispatch(editor.state.tr.setNodeMarkup(position, null, { ...current.attrs, width: img.offsetWidth, height: Math.round(img.offsetWidth * ratio) }));
        };
        grip.addEventListener('pointermove', move);
        grip.addEventListener('pointerup', end, { once: true });
        grip.addEventListener('pointercancel', end, { once: true });
      });
      return {
        dom,
        update: (next) => { if (next.type !== current.type) return false; current = next; refresh(); return true; },
        ignoreMutation: () => true,
        stopEvent: (event) => event.target === grip,
      };
    };
  },
});

/** Retrait, interligne et espace sous le paragraphe. */
const ParagraphFormat = Extension.create({
  name: 'paragraphFormat',
  // Après les listes et les tableaux, qui ont leur propre usage de la touche Tab.
  priority: 50,
  addGlobalAttributes() {
    return [{
      types: BLOCKS,
      attributes: {
        indent: {
          default: 0,
          parseHTML: (el) => {
            const [, value, unit] = /^([\d.]+)(cm|px|pt|in)$/.exec(el.style.marginLeft) || [];
            const cm = value * { cm: 1, px: 2.54 / 96, pt: 2.54 / 72, in: 2.54 }[unit];
            return cm ? Math.min(MAX_INDENT, Math.round(cm / INDENT_CM)) : 0;
          },
          renderHTML: ({ indent }) => (indent ? { style: `margin-left: ${indent * INDENT_CM}cm` } : {}),
        },
        lineHeight: {
          default: null,
          parseHTML: (el) => (LINE_HEIGHTS.includes(Number(el.style.lineHeight)) ? Number(el.style.lineHeight) : null),
          renderHTML: ({ lineHeight }) => (lineHeight ? { style: `line-height: ${lineHeight}` } : {}),
        },
        tight: {
          default: false,
          parseHTML: (el) => /^0(px|pt|cm)?$/.test(el.style.marginBottom),
          renderHTML: ({ tight }) => (tight ? { style: 'margin-bottom: 0px' } : {}),
        },
      },
    }];
  },
  addCommands() {
    const each = (change) => ({ tr, state, dispatch }) => {
      const { from, to } = state.selection;
      let isChanged = false;
      state.doc.nodesBetween(from, to, (node, position) => {
        if (!BLOCKS.includes(node.type.name)) return;
        const next = change(node.attrs);
        if (!next) return;
        isChanged = true;
        tr.setNodeMarkup(position, null, { ...node.attrs, ...next });
      });
      if (isChanged && dispatch) dispatch(tr);
      return isChanged;
    };
    return {
      indentBy: (step) => each(({ indent }) => { const next = Math.min(MAX_INDENT, Math.max(0, indent + step)); return next !== indent && { indent: next }; }),
      setLineHeight: (lineHeight) => each(() => ({ lineHeight })),
      setTight: (tight) => each(() => ({ tight })),
    };
  },
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const { selection } = this.editor.state;
        if (!selection.empty || selection.$from.parentOffset === 0) return this.editor.commands.indentBy(1) || true;
        return this.editor.commands.insertContent('\t');
      },
      'Shift-Tab': () => this.editor.commands.indentBy(-1) || true,
      Backspace: () => {
        const { selection } = this.editor.state;
        return selection.empty && selection.$from.parentOffset === 0 && selection.$from.parent.attrs.indent > 0 && this.editor.commands.indentBy(-1);
      },
    };
  },
});

/** Couleur d'une cellule. */
const coloured = (cell) => cell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      background: {
        default: null,
        parseHTML: (el) => el.style.backgroundColor || null,
        renderHTML: ({ background }) => (background ? { style: `background-color: ${background}` } : {}),
      },
    };
  },
});

/** Tableau dont les bordures peuvent être cachées, pour ranger du texte côte à côte. */
const LetterTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borderless: {
        default: false,
        parseHTML: (el) => el.classList.contains('sans-bordure'),
        renderHTML: ({ borderless }) => (borderless ? { class: 'sans-bordure' } : {}),
      },
    };
  },
  addProseMirrorPlugins() {
    return [...(this.parent?.() || []), new Plugin({
      props: {
        // L'éditeur dessine lui-même les tableaux : la classe s'ajoute par-dessus.
        decorations: ({ doc }) => {
          const found = [];
          doc.descendants((node, position) => {
            if (node.type.name === 'table' && node.attrs.borderless) found.push(Decoration.node(position, position + node.nodeSize, { class: 'sans-bordure' }));
          });
          return DecorationSet.create(doc, found);
        },
      },
    })];
  },
});

const gapsKey = new PluginKey('pages');
/** Espace qui pousse la suite du texte sur la feuille suivante. */
function gapElement(tag, height) {
  const element = document.createElement(tag);
  element.className = 'saut-ecran';
  element.contentEditable = 'false';
  element.setAttribute('aria-hidden', 'true');
  if (tag === 'tr') {
    const cell = element.appendChild(document.createElement('td'));
    cell.colSpan = 100;
    cell.style.height = `${height}px`;
  } else element.style.height = `${height}px`;
  return element;
}

/** Feuilles à l'écran. La page calcule les coupures ; ici, elles deviennent des espaces. */
const PageGaps = Extension.create({
  name: 'pageGaps',
  addCommands() {
    return { showGaps: (gaps) => ({ tr, dispatch }) => { if (dispatch) dispatch(tr.setMeta(gapsKey, gaps).setMeta('addToHistory', false)); return true; } };
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key: gapsKey,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, shown) => {
          const gaps = tr.getMeta(gapsKey);
          if (!gaps) return shown.map(tr.mapping, tr.doc);
          return DecorationSet.create(tr.doc, gaps.map(({ position, tag, height }) => Decoration.widget(position, () => gapElement(tag, height), { side: -1, ignoreSelection: true, key: `${tag}${height}` })));
        },
      },
      props: { decorations: (state) => gapsKey.getState(state) },
    })];
  },
});

const searchKey = new PluginKey('recherche');
/** Toutes les places d'un texte dans la lettre. */
export function findText(doc, term, matchCase) {
  const found = [];
  const wanted = matchCase ? term : term.toLowerCase();
  if (!wanted) return found;
  doc.descendants((node, position) => {
    if (!node.isTextblock) return true;
    let text = '';
    node.forEach((child) => { text += child.isText ? child.text : '\ufffc'.repeat(child.nodeSize); });
    if (!matchCase) text = text.toLowerCase();
    for (let i = text.indexOf(wanted); i >= 0; i = text.indexOf(wanted, i + wanted.length)) found.push({ from: position + 1 + i, to: position + 1 + i + wanted.length });
    return false;
  });
  return found;
}
const Search = Extension.create({
  name: 'search',
  addCommands() {
    return { showMatches: (matches, current) => ({ tr, dispatch }) => { if (dispatch) dispatch(tr.setMeta(searchKey, { matches, current }).setMeta('addToHistory', false)); return true; } };
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key: searchKey,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, shown) => {
          const next = tr.getMeta(searchKey);
          if (!next) return shown.map(tr.mapping, tr.doc);
          return DecorationSet.create(tr.doc, next.matches.map(({ from, to }, i) => Decoration.inline(from, to, { class: i === next.current ? 'trouve trouve-ici' : 'trouve' })));
        },
      },
      props: { decorations: (state) => searchKey.getState(state) },
    })];
  },
});

/** Tout ce qu'une lettre peut contenir. */
export const letterExtensions = () => [
  StarterKit.configure({
    code: false,
    codeBlock: false,
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, defaultProtocol: 'https' },
  }),
  TextStyleKit.configure({ lineHeight: false }),
  TextAlign.configure({ types: BLOCKS }),
  Subscript,
  Superscript,
  LetterTable.configure({ resizable: true, cellMinWidth: 30 }),
  TableRow,
  coloured(TableCell),
  coloured(TableHeader),
  Macro,
  PageBreak,
  Picture,
  ParagraphFormat,
  PageGaps,
  Search,
];
