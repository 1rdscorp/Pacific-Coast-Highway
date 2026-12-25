// Pictures drawn from filled shapes with smooth edges: the faces of gauges, symbols on switches, small labels.
//
// Many small drawings share one picture, and so one material and one draw call: room() finds a free place for each of them.
import { Font } from '../font.mjs';
import { THREE } from '../lib.mjs';
import { png } from './pictures.mjs';

/** Pixels between two drawings. Without them they would run into each other when the computer uses a smaller copy of the picture far away. */
const APART = 4;
const fonts = new Map();
/** `weight` is 400 for plain, 700 for bold. */
const font = (weight) => fonts.get(weight) ?? fonts.set(weight, new Font(weight)).get(weight);

/** The average of max(0, t - x) for all x between a and b. */
const beyond = (a, b, t) => (t <= a ? 0 : t >= b ? t - (a + b) / 2 : (t - a) ** 2 / (2 * (b - a)));

/**
 * Share of every pixel in a box [left, top, width, height] that lies inside closed outlines [[x, y], ...]: exact, not sampled. Every
 * edge adds what lies to the right of it, and outlines that run the other way round take away again, as in the letters of a font.
 */
function coverage(loops, [left, top, width, height]) {
  const row = width + 2;
  const sum = new Float32Array(row * height);
  for (const loop of loops) {
    for (let k = 0; k < loop.length; k++) {
      let [[ax, ay], [bx, by]] = [loop[k], loop[(k + 1) % loop.length]];
      if (ay === by) continue;
      const sign = ay < by ? 1 : -1;
      if (sign < 0) [ax, ay, bx, by] = [bx, by, ax, ay];
      const slant = (bx - ax) / (by - ay);
      const at = (y) => Math.min(width, Math.max(0, ax + (y - ay) * slant - left));
      for (let y = Math.max(0, Math.floor(ay - top)); y < Math.min(height, by - top); y++) {
        const [from, to] = [Math.max(ay, y + top), Math.min(by, y + 1 + top)];
        const [p, q] = [at(from), at(to)];
        const [a, b] = p < q ? [p, q] : [q, p];
        for (let c = Math.floor(a); c <= Math.ceil(b); c++) {
          sum[y * row + c] += sign * (to - from) * (beyond(a, b, c + 1) - 2 * beyond(a, b, c) + beyond(a, b, c - 1));
        }
      }
    }
  }
  for (let y = 0; y < height; y++) for (let c = 1; c < row; c++) sum[y * row + c] += sum[y * row + c - 1];
  return (x, y) => Math.min(1, Math.abs(sum[y * row + x]));
}

export class Drawing {
  /** Size in pixels, how many of them make a metre on the model, and the colour of the ground, [r, g, b] from 0 to 255. */
  constructor(width, height, { density, ground = [9, 10, 11] }) {
    Object.assign(this, { width, height, density });
    this.values = new Float32Array(width * height * 3).map((_, k) => ground[k % 3]);
    this.shelves = [];
  }

  /**
   * A free place for a drawing `wide` by `high` metres: { fill, text, face }, in metres from its middle, x to the right and y up. Ask for
   * the high ones first, they stand next to each other as on shelves.
   */
  room(wide, high) {
    const [w, h] = [wide, high].map((v) => Math.ceil(v * this.density));
    let shelf = this.shelves.find((s) => s.high >= h && s.used + w <= this.width);
    if (!shelf) {
      shelf = { top: this.shelves.reduce((sum, s) => sum + s.high + APART, 0), high: h, used: 0 };
      this.shelves.push(shelf);
      if (shelf.top + h > this.height) throw new Error(`The picture of ${this.width} x ${this.height} pixels is full`);
    }
    const [x, y] = [shelf.used + w / 2, shelf.top + h / 2];
    shelf.used += w + APART;
    return new Room(this, x, y, wide, high);
  }

  /** For parts of one plain colour that share the picture: a function that gives all points of a geometry the place of a small patch of it. */
  colour(rgb) {
    const name = rgb.join();
    this.patches ??= new Map();
    if (!this.patches.has(name)) {
      const patch = this.room(8 / this.density, 8 / this.density);
      patch.fill([[[-1, -1], [-1, 1], [1, 1], [1, -1]].map((p) => p.map((v) => (v * 4) / this.density))], rgb);
      this.patches.set(name, patch.uv(0, 0));
    }
    const at = this.patches.get(name);
    return (g) => {
      g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.position.count * 2 }, (_, k) => at[k % 2]), 2));
      return g;
    };
  }

  /** Fills outlines [[x, y], ...] given in pixels, y downwards. `share` below 1 lets the ground show through. */
  fill(loops, colour, share = 1) {
    const all = loops.flat();
    const [xs, ys] = [0, 1].map((k) => all.map((p) => p[k]));
    const [left, top] = [xs, ys].map((v) => Math.max(0, Math.floor(Math.min(...v))));
    const [right, bottom] = [[xs, this.width], [ys, this.height]].map(([v, size]) => Math.min(size, Math.ceil(Math.max(...v))));
    if (right <= left || bottom <= top) return;
    const inside = coverage(loops, [left, top, right - left, bottom - top]);
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const s = inside(x - left, y - top) * share;
        if (s > 0) for (let k = 0; k < 3; k++) this.values[(y * this.width + x) * 3 + k] += (colour[k] - this.values[(y * this.width + x) * 3 + k]) * s;
      }
    }
  }

  /** The average colour of the part of the picture that a shape shows, as a THREE.Color. */
  average({ attributes: { uv } }) {
    const [across, down] = [0, 1].map((i) => Array.from({ length: uv.count }, (_, k) => uv.getComponent(k, i) * (i ? this.height : this.width)));
    const [left, right, top, bottom] = [Math.min(...across), Math.max(...across), Math.min(...down), Math.max(...down)].map(Math.round);
    const sum = [0, 0, 0];
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) for (let k = 0; k < 3; k++) sum[k] += this.values[(y * this.width + x) * 3 + k];
    return new THREE.Color().setRGB(...sum.map((v) => v / (right - left) / (bottom - top) / 255), THREE.SRGBColorSpace);
  }

  /** The finished picture, for texture(). */
  png() {
    return png(this.width, this.height, 3, Uint8Array.from(this.values, (v) => Math.round(Math.min(255, Math.max(0, v)))));
  }
}

class Room {
  constructor(drawing, x, y, wide, high) {
    Object.assign(this, { drawing, x, y, wide, high });
  }

  /** Fills outlines in metres. */
  fill(loops, colour, share = 1) {
    const { drawing, x, y } = this;
    drawing.fill(loops.map((loop) => loop.map(([u, v]) => [x + u * drawing.density, y - v * drawing.density])), colour, share);
  }

  /** A line of text round the middle (x, y), `size` metres high. `narrow` below 1 squeezes the letters, `gap` pulls them apart. */
  text(words, x, y, size, colour, { weight = 700, narrow = 1, gap = 0, turn = 0 } = {}) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    this.fill(lines(words, size, weight, gap).map((loop) => loop.map(([u, v]) => {
      const [a, b] = [u * narrow, v - size / 2];
      return [x + a * c + b * s, y - a * s + b * c];
    })), colour);
  }

  /** Where a place in the drawing is in the picture: texture coordinates, which run downwards in GLB files. */
  uv(u, v) {
    const { drawing } = this;
    return [(this.x + u * drawing.density) / drawing.width, (this.y - v * drawing.density) / drawing.height];
  }

  /** Puts the drawing on a flat shape that faces +z, whose own x and y are those of the drawing. */
  onto(g) {
    const { position } = g.attributes;
    const uv = Array.from({ length: position.count }, (_, k) => this.uv(position.getX(k), position.getY(k)));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv.flat()), 2));
    return g;
  }

  /** The whole drawing as a rectangle that faces +z. */
  face() {
    return this.onto(new THREE.PlaneGeometry(this.wide, this.high));
  }
}

const lines = (words, size, weight, gap) => font(weight).outlines(words, size, { gap });

/** How wide a line of text is, metres. */
export function width(words, size, { weight = 700, narrow = 1, gap = 0 } = {}) {
  const xs = lines(words, size, weight, gap).flat().map(([x]) => x);
  return (Math.max(...xs) - Math.min(...xs)) * narrow;
}

// ---------------------------------------------------------------- shapes to fill, in metres
/** A piece of a ring round (0, 0) between two radii. Angles in radians, clockwise from straight up. */
export function arc(inner, outer, from, to) {
  const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 0.06));
  const along = (r, a, b) => Array.from({ length: steps + 1 }, (_, k) => {
    const t = a + ((b - a) * k) / steps;
    return [r * Math.sin(t), r * Math.cos(t)];
  });
  return [...along(outer, from, to), ...along(inner, to, from)];
}

export const disc = (radius, x = 0, y = 0) => arc(0, radius, 0, 2 * Math.PI).slice(0, -2).map(([u, v]) => [u + x, v + y]);

/** A stroke of a pen `wide` metres wide along points [x, y], with round ends. */
export function stroke(points, wide) {
  const r = wide / 2;
  return points.slice(1).flatMap(([bx, by], k) => {
    const [ax, ay] = points[k];
    const [dx, dy] = [bx - ax, by - ay];
    const l = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [(-dy / l) * r, (dx / l) * r];
    // both ends round, all of it clockwise, so that pieces that overlap do not cancel out
    const cap = (x, y, s) => Array.from({ length: 7 }, (_, i) => {
      const t = (i / 6) * Math.PI;
      return [x + s * (nx * Math.cos(t) + (dx / l) * r * Math.sin(t)), y + s * (ny * Math.cos(t) + (dy / l) * r * Math.sin(t))];
    });
    return [[...cap(bx, by, 1), ...cap(ax, ay, -1)]];
  });
}
