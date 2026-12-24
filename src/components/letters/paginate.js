/**
 * Coupe une lettre en pages, comme un traitement de texte : entre deux lignes d'un
 * paragraphe, entre deux lignes d'un tableau, jamais au milieu d'une image.
 *
 * Le même calcul sert à l'écran (des espaces sont ajoutés dans l'éditeur) et au papier
 * (le contenu est réparti dans des pages). `root` est la lettre d'un seul tenant, posée
 * dans la page mais invisible, à sa largeur réelle.
 *
 * Une coupure est décrite par un chemin : [2, 0] est le premier élément du troisième bloc.
 * `inline` compte les caractères du paragraphe déjà placés (une macro ou un retour à la
 * ligne en vaut un), comme le fait l'éditeur.
 */

const TEXT_BLOCK = /^(P|H1|H2|H3)$/;
const isHeading = (el) => /^H[1-3]$/.test(el.tagName);
const childrenOf = (el) => (el.tagName === 'TABLE' ? [...el.rows] : [...el.children]);

/** Éléments qui ne se séparent pas, ou seulement entre deux lignes de texte. */
function unitsOf(root) {
  const units = [];
  const visit = (parent, path) => childrenOf(parent).forEach((el, i) => {
    const here = [...path, i];
    if (/^(UL|OL|LI|BLOCKQUOTE)$/.test(el.tagName)) visit(el, here);
    else if (el.tagName === 'TABLE') {
      // Une cellule sur plusieurs lignes garde ces lignes ensemble.
      let joinedUntil = -1;
      childrenOf(el).forEach((row, r) => {
        units.push({ el: row, path: [...here, r], isJoined: r <= joinedUntil });
        [...row.cells].forEach((cell) => { joinedUntil = Math.max(joinedUntil, r + cell.rowSpan - 1); });
      });
    } else units.push({ el, path: here, isText: TEXT_BLOCK.test(el.tagName), isBreak: el.classList.contains('saut-page') });
  });
  visit(root, []);
  return units;
}

/** Remonte au début de la liste ou du tableau : on ne laisse pas une puce seule sur la page d'avant. */
const lift = (path) => {
  const lifted = [...path];
  while (lifted.length > 1 && lifted[lifted.length - 1] === 0) lifted.pop();
  return lifted;
};

/** Morceaux d'un paragraphe : texte, et éléments qui comptent pour un caractère. */
function piecesOf(block) {
  const pieces = [];
  let count = 0;
  const visit = (node) => node.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      pieces.push({ node: child, start: count, length: child.data.length });
      count += child.data.length;
    } else if (child.nodeType !== 1) return;
    else if (child.tagName === 'BR' || child.dataset.macro) {
      // Un retour ajouté pour la mise en page n'existe pas dans la lettre.
      if (child.dataset.ajout) return;
      pieces.push({ node: child, start: count, length: 1, isWhole: true });
      count += 1;
    } else visit(child);
  });
  visit(block);
  return { pieces, count };
}

/** Endroit du document où commence le caractère `index` d'un paragraphe. */
function pointAt(block, index) {
  const { pieces } = piecesOf(block);
  const piece = pieces.find((p) => index < p.start + p.length) || pieces[pieces.length - 1];
  if (!piece) return { node: block, offset: 0 };
  if (!piece.isWhole) return { node: piece.node, offset: Math.min(index - piece.start, piece.length) };
  return { node: piece.node.parentNode, offset: [...piece.node.parentNode.childNodes].indexOf(piece.node) };
}

function rectOf(block, pieces, index) {
  const piece = pieces.find((p) => index < p.start + p.length);
  const range = block.ownerDocument.createRange();
  if (piece.isWhole) range.selectNode(piece.node);
  else {
    range.setStart(piece.node, index - piece.start);
    range.setEnd(piece.node, index - piece.start + 1);
  }
  const rects = range.getClientRects();
  // Une macro sur plusieurs lignes commence à sa première ligne.
  return rects[0] || range.getBoundingClientRect();
}

/** Haut et bas de chaque ligne de texte. */
function linesOf(block) {
  const range = block.ownerDocument.createRange();
  range.selectNodeContents(block);
  const rects = [...range.getClientRects()].filter((r) => r.height > 0).sort((a, b) => a.top - b.top);
  const lines = [];
  rects.forEach((r) => {
    const line = lines[lines.length - 1];
    // Un indice ou une lettre plus grande reste sur la même ligne.
    if (line && (r.top + r.bottom) / 2 < line.bottom) line.bottom = Math.max(line.bottom, r.bottom);
    else lines.push({ top: r.top, bottom: r.bottom });
  });
  return lines;
}

/** Premier caractère d'une ligne, trouvé par moitiés successives. */
function startOfLine(block, line) {
  const { pieces, count } = piecesOf(block);
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const rect = rectOf(block, pieces, middle);
    if ((rect.top + rect.bottom) / 2 >= line.top) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** Position exacte où la ligne commence : juste sous la précédente, interligne compris. */
function topOfLine(block, inline) {
  const { node, offset } = pointAt(block, inline);
  const range = block.ownerDocument.createRange();
  range.setStart(node, offset);
  const mark = block.ownerDocument.createElement('span');
  mark.style.cssText = 'display:block;height:0';
  range.insertNode(mark);
  const { top } = mark.getBoundingClientRect();
  mark.remove();
  block.normalize();
  return top;
}

/**
 * @param {HTMLElement} root
 * @param {(page: number) => number} heightOf  hauteur utile de chaque page
 * @returns {Array<{ path: number[], inline: number|null, top: number }>}
 *   `top` : distance, dans la lettre d'un seul tenant, entre son début et celui de la page
 */
export function findBreaks(root, heightOf) {
  const units = unitsOf(root);
  const origin = root.getBoundingClientRect().top;
  const breaks = [];
  let pageStart = 0;
  let firstOnPage = 0;
  const open = (path, inline, top) => { breaks.push({ path, inline, top }); pageStart = top; };
  const limit = () => pageStart + heightOf(breaks.length) + 0.5;

  for (let k = 0; k < units.length; k += 1) {
    const unit = units[k];
    const box = unit.el.getBoundingClientRect();
    if (unit.isBreak) {
      if (k + 1 < units.length) {
        open(lift(units[k + 1].path), null, units[k + 1].el.getBoundingClientRect().top - origin);
        firstOnPage = k + 1;
      }
      continue;
    }
    if (box.bottom - origin <= limit()) continue;

    let isPlaced = false;
    if (unit.isText && !isHeading(unit.el)) {
      const lines = linesOf(unit.el);
      let from = 0; // première ligne du paragraphe sur la page en cours
      for (;;) {
        let cut = lines.findIndex((line, i) => i >= from && line.bottom - origin > limit());
        if (cut < 0) break;
        const isFull = from > 0 || k === firstOnPage; // rien d'autre au-dessus : il faut couper ici
        // Ni ligne seule en bas d'une page, ni ligne seule en haut de la suivante.
        if (lines.length - cut === 1 && cut - from > 2) cut -= 1;
        if (cut - from < 2 || lines.length < 4) {
          if (!isFull) break;
          cut = Math.max(cut, from + 1);
        }
        if (cut >= lines.length) { isPlaced = true; break; }
        const inline = startOfLine(unit.el, lines[cut]);
        open(unit.path, inline, topOfLine(unit.el, inline) - origin);
        from = cut;
        isPlaced = true;
        firstOnPage = k;
      }
      if (isPlaced) continue;
    }
    if (k === firstOnPage) continue; // plus haut qu'une page : il déborde, rien ne peut l'éviter

    let start = k;
    // Un titre reste avec le texte qui le suit, une cellule fusionnée avec ses lignes.
    while (start - 1 > firstOnPage && (isHeading(units[start - 1].el) || units[start].isJoined)) start -= 1;
    if (units[start].isJoined) start = k;
    open(lift(units[start].path), null, units[start].el.getBoundingClientRect().top - origin);
    firstOnPage = start;
    k = start - 1;
  }
  return breaks;
}

const elementAt = (root, path) => path.reduce((el, i) => childrenOf(el)[i], root);

/**
 * Répartit la lettre dans des pages. `root` est vidé.
 *
 * @returns {HTMLElement[]} un élément par page
 */
export function splitPages(root, breaks) {
  const { ownerDocument } = root;
  const pages = [];
  [...breaks].reverse().forEach(({ path, inline }) => {
    const el = elementAt(root, path);
    const range = ownerDocument.createRange();
    if (inline === null) range.setStartBefore(el);
    else {
      const { node, offset } = pointAt(el, inline);
      range.setStart(node, offset);
    }
    // Ce qui entoure la coupure existe des deux côtés : la suite garde le numéro et les largeurs.
    const around = path.slice(0, -1).map((_, i) => ({ parent: elementAt(root, path.slice(0, i + 1)), index: path[i + 1] }));
    range.setEndAfter(root.lastChild);
    const page = ownerDocument.createElement('div');
    page.append(range.extractContents());
    let copy = page.firstElementChild;
    around.forEach(({ parent, index }) => {
      if (parent.tagName === 'OL') copy.start = parent.start + index;
      if (parent.tagName === 'LI') copy.style.listStyleType = 'none'; // pas de deuxième puce
      if (parent.tagName === 'TABLE') {
        const columns = parent.querySelector('colgroup');
        if (columns) copy.prepend(columns.cloneNode(true));
      }
      copy = copy.firstElementChild;
    });
    if (inline !== null && page.firstElementChild && el.style.textAlign === 'justify') el.style.textAlignLast = 'justify';
    pages.unshift(page);
  });
  const first = ownerDocument.createElement('div');
  first.append(...root.childNodes);
  return [first, ...pages];
}

/**
 * Position d'une coupure dans le document de l'éditeur.
 *
 * @param {import('@tiptap/pm/model').Node} doc
 */
export function positionOf(doc, { path, inline }) {
  let node = doc;
  let position = 0;
  path.forEach((index, depth) => {
    if (depth > 0) position += 1;
    for (let i = 0; i < index; i += 1) position += node.child(i).nodeSize;
    node = node.child(index);
  });
  return inline === null ? position : position + 1 + inline;
}
