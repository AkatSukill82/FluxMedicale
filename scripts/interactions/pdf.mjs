/**
 * Lecteur PDF minimal, sans dépendance : rend le texte de chaque page avec sa
 * position, sa police et les aplats de couleur.
 *
 * `pdftotext -layout` ne suffit pas pour le thésaurus : il décale la colonne de
 * droite (niveau, conduite à tenir) par rapport à celle de gauche, et attribue
 * alors un niveau au mauvais couple. Avec les coordonnées, plus d'ambiguïté.
 *
 * Limité à ce qu'emploient les PDF de l'ANSM : FlateDecode, flux d'objets,
 * polices avec table ToUnicode ou WinAnsi.
 */
import { inflateSync } from 'node:zlib';

const isSpace = (c) => c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
const DELIMITERS = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));

export class Name { constructor(value) { this.value = value; } }
class Ref { constructor(num) { this.num = num; } }
class Op { constructor(value) { this.value = value; } }

/** Analyseur commun aux objets et aux flux de contenu. Les chaînes restent des Buffer. */
class Lexer {
  constructor(buffer, pos = 0) { this.b = buffer; this.p = pos; }

  skip() {
    const { b } = this;
    for (;;) {
      while (this.p < b.length && isSpace(b[this.p])) this.p++;
      if (b[this.p] !== 0x25) return;
      while (this.p < b.length && b[this.p] !== 10 && b[this.p] !== 13) this.p++;
    }
  }

  word() {
    const start = this.p;
    while (this.p < this.b.length && !isSpace(this.b[this.p]) && !DELIMITERS.has(this.b[this.p])) this.p++;
    return this.b.toString('latin1', start, this.p);
  }

  /** Renvoie undefined en fin de données. */
  next() {
    this.skip();
    const { b } = this;
    if (this.p >= b.length) return undefined;
    const c = b[this.p];
    if (c === 0x2f) {
      this.p++;
      return new Name(this.word().replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))));
    }
    if (c === 0x28) return this.literal();
    if (c === 0x3c && b[this.p + 1] === 0x3c) { this.p += 2; return this.dict(); }
    if (c === 0x3c) return this.hex();
    if (c === 0x5b) { this.p++; return this.array(); }
    if (c === 0x5d || c === 0x7b || c === 0x7d || c === 0x3e || c === 0x29) {
      this.p += c === 0x3e && b[this.p + 1] === 0x3e ? 2 : 1;
      return new Op(c === 0x5d ? ']' : c === 0x3e ? '>>' : String.fromCharCode(c));
    }
    const word = this.word();
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) return Number(word);
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    return new Op(word);
  }

  /** « 12 0 R » arrive comme trois jetons : on les regroupe. */
  push(list, value) {
    if (value instanceof Op && value.value === 'R' && list.length >= 2) {
      list.pop();
      list.push(new Ref(list.pop()));
    } else list.push(value);
  }

  array() {
    const list = [];
    for (;;) {
      const v = this.next();
      if (v === undefined || (v instanceof Op && v.value === ']')) return list;
      this.push(list, v);
    }
  }

  dict() {
    const list = [];
    for (;;) {
      const v = this.next();
      if (v === undefined || (v instanceof Op && v.value === '>>')) break;
      this.push(list, v);
    }
    const out = {};
    for (let i = 0; i + 1 < list.length; i += 2) out[list[i].value] = list[i + 1];
    return out;
  }

  hex() {
    const end = this.b.indexOf(0x3e, this.p);
    let h = this.b.toString('latin1', this.p + 1, end).replace(/[^0-9a-f]/gi, '');
    if (h.length % 2) h += '0';
    this.p = end + 1;
    return Buffer.from(h, 'hex');
  }

  literal() {
    const out = [];
    let depth = 1;
    this.p++;
    const escapes = { n: 10, r: 13, t: 9, b: 8, f: 12 };
    while (this.p < this.b.length) {
      const c = this.b[this.p++];
      if (c === 0x5c) {
        const ch = String.fromCharCode(this.b[this.p]);
        const octal = /^[0-7]{1,3}/.exec(this.b.toString('latin1', this.p, this.p + 3));
        if (octal) { out.push(parseInt(octal[0], 8) & 255); this.p += octal[0].length; }
        else if (ch === '\r') this.p += this.b[this.p + 1] === 10 ? 2 : 1;
        else if (ch === '\n') this.p++;
        else { out.push(escapes[ch] ?? this.b[this.p]); this.p++; }
      } else if (c === 0x28) { depth++; out.push(c); }
      else if (c === 0x29) { if (--depth === 0) break; out.push(c); }
      else out.push(c);
    }
    return Buffer.from(out);
  }
}

// Windows-1252 : positions 0x80 à 0x9f, le reste est identique à Latin-1.
const WIN = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const winAnsi = (code) => (code >= 0x80 && code <= 0x9f ? WIN[code - 0x80] : String.fromCharCode(code));

const utf16 = (buf) => {
  let s = '';
  for (let i = 0; i + 1 < buf.length; i += 2) s += String.fromCharCode(buf.readUInt16BE(i));
  return s;
};

function parseCMap(buffer) {
  const map = new Map();
  const lexer = new Lexer(buffer);
  let stack = [];
  for (let t = lexer.next(); t !== undefined; t = lexer.next()) {
    if (!(t instanceof Op)) { stack.push(t); continue; }
    if (t.value === 'endbfchar') {
      for (let i = 0; i + 1 < stack.length; i += 2) map.set(stack[i].readUIntBE(0, stack[i].length), utf16(stack[i + 1]));
    } else if (t.value === 'endbfrange') {
      for (let i = 0; i + 2 < stack.length; i += 3) {
        const lo = stack[i].readUIntBE(0, stack[i].length);
        const hi = stack[i + 1].readUIntBE(0, stack[i + 1].length);
        const dst = stack[i + 2];
        for (let c = lo; c <= hi; c++) {
          if (Array.isArray(dst)) { if (dst[c - lo]) map.set(c, utf16(dst[c - lo])); continue; }
          const base = utf16(dst);
          map.set(c, base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + c - lo));
        }
      }
    }
    stack = [];
  }
  return map;
}

const multiply = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

export function readPdf(buffer) {
  const objects = new Map();
  const streamOf = (dict, start) => {
    const length = typeof dict.Length === 'number' ? dict.Length : resolve(dict.Length);
    const raw = buffer.subarray(start, start + length);
    const filter = [dict.Filter].flat().map((f) => f?.value).filter(Boolean);
    if (filter.length === 0) return raw;
    if (filter.length > 1 || filter[0] !== 'FlateDecode') return null;
    return inflateSync(raw);
  };
  const resolve = (value) => {
    let v = value;
    while (v instanceof Ref) v = objects.get(v.num)?.value;
    return v;
  };

  // Dans l'ordre du fichier : la dernière version d'un objet l'emporte.
  const text = buffer.toString('latin1');
  const containers = [];
  for (const m of text.matchAll(/(?:^|[\r\n ])(\d+) (\d+) obj\b/g)) {
    const lexer = new Lexer(buffer, m.index + m[0].length);
    const value = lexer.next();
    const entry = { value, at: m.index };
    lexer.skip();
    if (value && typeof value === 'object' && !Array.isArray(value) && buffer.toString('latin1', lexer.p, lexer.p + 6) === 'stream') {
      entry.start = lexer.p + 6 + (buffer[lexer.p + 6] === 13 ? 2 : 1);
      if (value.Type?.value === 'ObjStm') containers.push(entry);
    }
    objects.set(Number(m[1]), entry);
  }
  for (const c of containers) {
    const data = streamOf(c.value, c.start);
    const head = new Lexer(data);
    const index = Array.from({ length: c.value.N }, () => [head.next(), head.next()]);
    for (const [num, offset] of index) {
      const known = objects.get(num);
      if (known && known.at > c.at) continue;
      objects.set(num, { value: new Lexer(data, c.value.First + offset).next(), at: c.at });
    }
  }
  const stream = (ref) => {
    const entry = objects.get(ref.num);
    return streamOf(entry.value, entry.start);
  };

  const fonts = new Map();
  const font = (ref) => {
    const key = ref instanceof Ref ? ref.num : ref;
    if (fonts.has(key)) return fonts.get(key);
    const dict = resolve(ref);
    const composite = dict.Subtype?.value === 'Type0';
    const unicode = dict.ToUnicode instanceof Ref ? parseCMap(stream(dict.ToUnicode)) : null;
    const widths = new Map();
    let fallback = 0;
    if (composite) {
      const cid = resolve(resolve(dict.DescendantFonts)[0]);
      fallback = cid.DW ?? 1000;
      const w = resolve(cid.W) || [];
      for (let i = 0; i < w.length;) {
        const next = resolve(w[i + 1]);
        if (Array.isArray(next)) { next.forEach((v, k) => widths.set(w[i] + k, resolve(v))); i += 2; }
        else { for (let c = w[i]; c <= next; c++) widths.set(c, w[i + 2]); i += 3; }
      }
    } else {
      (resolve(dict.Widths) || []).forEach((v, k) => widths.set(dict.FirstChar + k, resolve(v)));
    }
    const out = {
      name: dict.BaseFont?.value || '',
      composite,
      width: (c) => (widths.get(c) ?? fallback) / 1000,
      decode: (c) => unicode?.get(c) ?? (composite ? '\ufffd' : winAnsi(c)),
    };
    fonts.set(key, out);
    return out;
  };

  const pages = [];
  const walk = (ref, inherited) => {
    const node = resolve(ref);
    const resources = node.Resources ?? inherited;
    if (node.Type?.value === 'Pages') return resolve(node.Kids).forEach((kid) => walk(kid, resources));
    const contents = [resolve(node.Contents) instanceof Array ? resolve(node.Contents) : node.Contents].flat();
    pages.push(readPage(Buffer.concat(contents.flatMap((c) => [stream(c), Buffer.from('\n')])), resolve(resources)));
  };

  function readPage(content, resources) {
    const items = [];
    const fills = [];
    const state = { ctm: [1, 0, 0, 1, 0, 0], fill: '0', font: null, size: 0, charSpace: 0, wordSpace: 0, scale: 1, leading: 0, rise: 0 };
    let g = { ...state };
    const saved = [];
    let tm; let tlm;
    let rects = [];
    const lexer = new Lexer(content);
    let args = [];

    const show = (buf) => {
      if (!g.font) return;
      const start = multiply(tm, g.ctm);
      let str = '';
      let advance = 0;
      const step = g.font.composite ? 2 : 1;
      for (let i = 0; i + step <= buf.length; i += step) {
        const code = step === 2 ? buf.readUInt16BE(i) : buf[i];
        str += g.font.decode(code);
        const w = (g.font.width(code) * g.size + g.charSpace + (step === 1 && code === 32 ? g.wordSpace : 0)) * g.scale;
        advance += w;
      }
      tm = multiply([1, 0, 0, 1, advance, 0], tm);
      const end = multiply(tm, g.ctm);
      if (str) items.push({ str, x: start[4], y: start[5], x2: end[4], size: g.size * Math.hypot(start[2], start[3]), font: g.font.name, fill: g.fill });
    };
    const move = (x, y) => { tlm = multiply([1, 0, 0, 1, x, y], tlm); tm = tlm; };

    for (let t = lexer.next(); t !== undefined; t = lexer.next()) {
      if (!(t instanceof Op)) { args.push(t); continue; }
      const a = args;
      args = [];
      switch (t.value) {
        case 'q': saved.push({ ...g }); break;
        case 'Q': g = saved.pop() || g; break;
        case 'cm': g.ctm = multiply(a, g.ctm); break;
        case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
        case 'Tf': g.font = font(resolve(resources.Font)[a[0].value]); g.size = a[1]; break;
        case 'Tc': g.charSpace = a[0]; break;
        case 'Tw': g.wordSpace = a[0]; break;
        case 'Tz': g.scale = a[0] / 100; break;
        case 'TL': g.leading = a[0]; break;
        case 'Td': move(a[0], a[1]); break;
        case 'TD': g.leading = -a[1]; move(a[0], a[1]); break;
        case 'Tm': tlm = a; tm = a; break;
        case 'T*': move(0, -g.leading); break;
        case 'Tj': show(a[0]); break;
        case "'": move(0, -g.leading); show(a[0]); break;
        case 'TJ':
          for (const part of a[0]) {
            if (typeof part === 'number') tm = multiply([1, 0, 0, 1, -part / 1000 * g.size * g.scale, 0], tm);
            else show(part);
          }
          break;
        case 'g': case 'rg': case 'k': case 'sc': case 'scn':
          g.fill = a.map((v) => (typeof v === 'number' ? v : v?.value)).join(' '); break;
        case 're': {
          const [p, q] = [[a[0], a[1]], [a[0] + a[2], a[1] + a[3]]].map(([x, y]) => multiply([1, 0, 0, 1, x, y], g.ctm));
          rects.push({ x: Math.min(p[4], q[4]), y: Math.min(p[5], q[5]), x2: Math.max(p[4], q[4]), y2: Math.max(p[5], q[5]) });
          break;
        }
        case 'f': case 'F': case 'f*': case 'B': case 'B*':
          rects.forEach((r) => fills.push({ ...r, fill: g.fill })); rects = []; break;
        case 'n': case 'S': case 's': rects = []; break;
        case 'BI': { // image dans le flux : on saute jusqu'à EI
          const end = content.indexOf('EI', lexer.p);
          lexer.p = end < 0 ? content.length : end + 2;
          break;
        }
        default:
      }
    }
    return { items, fills };
  }

  const root = [...objects.values()].map((o) => o.value).filter((v) => v?.Type?.value === 'Catalog').at(-1);
  walk(root.Pages);
  return pages;
}
