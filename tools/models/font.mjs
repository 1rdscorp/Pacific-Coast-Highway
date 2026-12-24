// Letter shapes from the Overpass typeface (SIL Open Font License 1.1), which the game already uses for its display. With them any
// word can be put on a model, as a shape or as part of a picture.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';

const require = createRequire(import.meta.url);

/** Unpacks the tables of a .woff file with TrueType outlines. */
function tables(path) {
  const file = readFileSync(path);
  if (file.toString('latin1', 0, 4) !== 'wOFF') throw new Error(`${path} is not a WOFF file`);
  const out = {};
  for (let k = 0; k < file.readUInt16BE(12); k++) {
    const at = 44 + k * 20;
    const [from, packed, size] = [4, 8, 12].map((d) => file.readUInt32BE(at + d));
    const data = file.subarray(from, from + packed);
    out[file.toString('latin1', at, at + 4)] = packed < size ? inflateSync(data) : data;
  }
  return out;
}

export class Font {
  /** `weight` is 400 for plain, 700 for bold. */
  constructor(weight = 700) {
    this.t = tables(require.resolve(`@fontsource/overpass/files/overpass-latin-${weight}-normal.woff`));
    this.longLoca = this.t.head.readInt16BE(50) === 1;
    this.metrics = this.t.hhea.readUInt16BE(34);
    /** Height of a capital letter in the font's own units. */
    this.capital = Math.max(...this.glyph('H').loops.flat().map((p) => p[1]));
  }

  /** Number of the glyph for a character, from the format 4 table that every such font has. */
  number(char) {
    const { cmap } = this.t;
    const code = char.codePointAt(0);
    for (let k = 0; k < cmap.readUInt16BE(2); k++) {
      const s = cmap.readUInt32BE(8 + k * 8);
      if (cmap.readUInt16BE(s) !== 4) continue;
      const count = cmap.readUInt16BE(s + 6) / 2;
      for (let i = 0; i < count; i++) {
        if (code > cmap.readUInt16BE(s + 14 + i * 2)) continue;
        const start = cmap.readUInt16BE(s + 16 + (count + i) * 2);
        if (code < start) break;
        const delta = cmap.readInt16BE(s + 16 + (2 * count + i) * 2);
        const place = s + 16 + (3 * count + i) * 2;
        const offset = cmap.readUInt16BE(place);
        const n = offset ? cmap.readUInt16BE(place + offset + (code - start) * 2) : code;
        return n && (n + delta) & 0xffff;
      }
    }
    throw new Error(`The font has no "${char}"`);
  }

  /** { width, loops }: how far the next letter stands off, and closed outlines of [x, y] points with y upwards. */
  glyph(char, smooth = 4) {
    const { glyf, loca, hmtx } = this.t;
    const n = this.number(char);
    const width = hmtx.readUInt16BE(Math.min(n, this.metrics - 1) * 4);
    const [from, to] = [n, n + 1].map((k) => (this.longLoca ? loca.readUInt32BE(k * 4) : loca.readUInt16BE(k * 2) * 2));
    if (from === to) return { width, loops: [] };
    const contours = glyf.readInt16BE(from);
    if (contours < 0) throw new Error(`"${char}" is put together from other letters, which this script cannot read`);
    const ends = Array.from({ length: contours }, (_, k) => glyf.readUInt16BE(from + 10 + k * 2));
    let at = from + 10 + contours * 2;
    at += 2 + glyf.readUInt16BE(at); // skip the hinting program
    const flags = [];
    while (flags.length <= ends.at(-1)) {
      const f = glyf[at++];
      const times = f & 8 ? glyf[at++] : 0;
      for (let k = 0; k <= times; k++) flags.push(f);
    }
    const read = (short, same) => {
      let v = 0;
      return flags.map((f) => {
        if (f & short) v += f & same ? glyf[at++] : -glyf[at++];
        else if (!(f & same)) { v += glyf.readInt16BE(at); at += 2; }
        return v;
      });
    };
    const [xs, ys] = [read(2, 16), read(4, 32)];
    return { width, loops: ends.map((end, k) => trace(flags, xs, ys, k ? ends[k - 1] + 1 : 0, end, smooth)) };
  }

  /**
   * A line of text in capitals `height` high: closed outlines around x = 0, standing on y = 0. `gap` is extra space between
   * letters as a share of the height.
   */
  outlines(text, height, { gap = 0, smooth = 4 } = {}) {
    const s = height / this.capital;
    const glyphs = [...text].map((c) => this.glyph(c, smooth));
    const total = glyphs.reduce((w, g) => w + g.width * s, 0) + gap * height * (glyphs.length - 1);
    let x = -total / 2;
    return glyphs.flatMap((g) => {
      const loops = g.loops.map((loop) => loop.map(([u, v]) => [x + u * s, v * s]));
      x += g.width * s + gap * height;
      return loops;
    });
  }
}

/** One closed outline: straight pieces, and curves whose control points may follow one another with the corner left out. */
function trace(flags, xs, ys, first, last, smooth) {
  const n = last - first + 1;
  const point = (k) => { const i = first + (((k % n) + n) % n); return { p: [xs[i], ys[i]], on: !!(flags[i] & 1) }; };
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const out = [];
  for (let k = 0; k < n; k++) {
    const [before, here, after] = [point(k - 1), point(k), point(k + 1)];
    if (here.on) { out.push(here.p); continue; }
    const a = before.on ? before.p : middle(before.p, here.p);
    const b = after.on ? after.p : middle(here.p, after.p);
    for (let i = before.on ? 1 : 0; i < (after.on ? smooth : smooth + 1); i++) {
      const t = i / smooth;
      if (!before.on && i === 0) { out.push(a); continue; }
      if (!after.on && i === smooth) continue; // the next curve starts with this point
      out.push([0, 1].map((q) => (1 - t) ** 2 * a[q] + 2 * t * (1 - t) * here.p[q] + t * t * b[q]));
    }
  }
  return out;
}
