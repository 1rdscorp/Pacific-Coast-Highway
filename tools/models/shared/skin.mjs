// Sheet metal: a skin of triangles on the surface where a formula is zero. The skin is made finer where it bends, cut along
// lines and sorted into zones; each zone then becomes a part of its own material, sunk as deep as it should be.
//
// The normals always come from the formula and never from the triangles, so reflections flow over the cuts undisturbed.
import { THREE } from '../lib.mjs';

const H = 1e-4; // metres, for measuring slopes
/** A cut closer to an existing point than this uses that point, metres. */
const SNAP = 1e-4;

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** The place a share t of the way from a to b. */
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const vec = { minus, dot, cross, length, unit };
/** One number for an edge, whichever way it is named. */
export const edge = (a, b) => (a < b ? a * 1e7 + b : b * 1e7 + a);
const sides = ([a, b, c]) => [[a, b], [b, c], [c, a]];

/** Direction in which a formula grows fastest, not scaled to length 1. */
export function slope(f, [x, y, z]) {
  const rise = [f(x + H, y, z) - f(x - H, y, z), f(x, y + H, z) - f(x, y - H, z), f(x, y, z + H) - f(x, y, z - H)];
  return rise.map((d) => d / (2 * H));
}

/** Where a function of t that is va at 0 and vb at 1 reaches `goal`. It need not be straight in between. */
function crossing(f, va, vb, goal) {
  let [lo, hi, vlo, vhi] = [0, 1, va - goal, vb - goal];
  let t = 0.5;
  for (let k = 0; k < 20 && hi - lo > 1e-5; k++) {
    t = k % 3 === 2 ? (lo + hi) / 2 : lo + ((hi - lo) * vlo) / (vlo - vhi);
    const v = (f(t) ?? goal) - goal;
    if (Math.abs(v) < 1e-6) break;
    if (v * vlo > 0) [lo, vlo] = [t, v]; else [hi, vhi] = [t, v];
  }
  return Math.min(0.999, Math.max(0.001, t));
}

export class Skin {
  /** Points [x, y, z], outward normals and triangles of point numbers. */
  p = [];
  n = [];
  t = [];
  /** By point: a normal of its own, for the edges of panels, and how dark it is (1 = as bright as the rest). */
  bent = new Map();
  shade = new Map();
  /** Points where these two only count on the left side of the car. */
  leftOnly = new Set();

  /** With a larger `snap`, a cut may be off by that much, but it does not leave slivers beside a row of points that it nearly meets, and those cannot be thinned out. */
  constructor(formula, { snap = SNAP } = {}) {
    this.formula = formula;
    this.snap = snap;
  }

  /** Slides a point onto the surface and adds it. */
  add(p) {
    const g = slope(this.formula, p);
    const steep = Math.max(dot(g, g), 0.05);
    let q = p;
    for (let k = 0; k < 12; k++) {
      const f = this.formula(...q) / steep;
      if (Math.abs(f) < 1e-6) break;
      q = [q[0] - g[0] * f, q[1] - g[1] * f, q[2] - g[2] * f];
    }
    if (Math.abs(p[0]) < 1e-9) q[0] = 0;
    this.p.push(q);
    this.n.push(unit(slope(this.formula, q)));
    return this.p.length - 1;
  }

  /** A net of points, rows[i][j], turned so that it faces outwards. Points in the same place become one. */
  net(rows) {
    const seen = new Map();
    const id = rows.map((row) => row.map((p) => {
      const key = p.map((v) => Math.round(v * 1e5)).join();
      if (!seen.has(key)) seen.set(key, this.add(p));
      return seen.get(key);
    }));
    for (let i = 0; i < id.length - 1; i++) {
      for (let j = 0; j < id[i].length - 1; j++) {
        const [a, b, c, d] = [id[i][j], id[i + 1][j], id[i + 1][j + 1], id[i][j + 1]];
        const short = length(minus(this.p[a], this.p[c])) <= length(minus(this.p[b], this.p[d]));
        for (const t of short ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) this.triangle(...t);
      }
    }
    return this;
  }

  /** Adds a triangle so that it faces outwards. */
  triangle(a, b, c) {
    if (a === b || b === c || a === c) return;
    const face = cross(minus(this.p[b], this.p[a]), minus(this.p[c], this.p[a]));
    if (length(face) < 1e-10) return;
    const out = [0, 1, 2].map((k) => this.n[a][k] + this.n[b][k] + this.n[c][k]);
    this.t.push(dot(face, out) < 0 ? [a, c, b] : [a, b, c]);
  }

  /** A second skin that starts out the same. */
  copy() {
    const s = new Skin(this.formula);
    [s.p, s.n, s.t] = [[...this.p], [...this.n], this.t.map((t) => [...t])];
    return s;
  }

  /**
   * Splits edges at new points: `at(a, b)` returns the number of a point between a and b, or null to leave the edge alone.
   * Only triangles for which `touched` is true are looked at.
   */
  split(at, touched) {
    const known = new Map();
    const on = (a, b) => {
      const key = edge(a, b);
      if (!known.has(key)) known.set(key, a < b ? at(a, b) : at(b, a));
      return known.get(key);
    };
    const size = (a, b) => length(minus(this.p[a], this.p[b]));
    const out = [];
    for (const t of this.t) {
      if (!touched(t)) {
        out.push(t);
        continue;
      }
      const [a, b, c] = t;
      const [ab, bc, ca] = [on(a, b), on(b, c), on(c, a)];
      const count = (ab !== null) + (bc !== null) + (ca !== null);
      if (count === 0) out.push(t);
      else if (count === 3) out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
      else {
        // turn the triangle until the first edge is split and, if two are, the third as well
        const [p, q, r, pq, rp] = count === 1
          ? (ab !== null ? [a, b, c, ab, null] : bc !== null ? [b, c, a, bc, null] : [c, a, b, ca, null])
          : (bc === null ? [a, b, c, ab, ca] : ca === null ? [b, c, a, bc, ab] : [c, a, b, ca, bc]);
        if (rp === null) out.push([p, pq, r], [pq, q, r]);
        else out.push([p, pq, rp], ...(size(pq, r) <= size(q, rp) ? [[pq, q, r], [pq, r, rp]] : [[pq, q, rp], [q, r, rp]]));
      }
    }
    this.t = out;
  }

  /**
   * Halves edges along which the surface turns by more than `angle` radians, down to shortest(point) metres, and edges longer than
   * longest(point).
   */
  refine({ angle, shortest, longest }) {
    const least = Math.cos(angle);
    return this.halve((a, b, l) => {
      const [p, q] = [this.p[a], this.p[b]];
      return l > Math.min(longest(p), longest(q)) || (l > 2 * shortest(p) && dot(this.n[a], this.n[b]) < least);
    });
  }

  /**
   * Halves the edges for which wants(a, b, length) is true, until there are none left. The longest side of a triangle goes
   * first, which keeps the triangles from getting thin. `worth` can rule out triangles quickly.
   */
  halve(wants, worth = () => true) {
    const size = (a, b) => length(minus(this.p[a], this.p[b]));
    for (let round = 0; round < 8; round++) {
      const marked = new Set();
      const hot = new Uint8Array(this.p.length); // ends of marked edges
      const mark = (a, b) => { marked.add(edge(a, b)); hot[a] = hot[b] = 1; };
      const touched = ([a, b, c]) => hot[a] + hot[b] + hot[c] > 1;
      for (const t of this.t) if (worth(t)) for (const [q, r] of sides(t)) if (wants(q, r, size(q, r))) mark(q, r);
      if (!marked.size) break;
      for (let more = true; more;) {
        more = false;
        for (const t of this.t) {
          if (!touched(t) || !sides(t).some(([q, r]) => marked.has(edge(q, r)))) continue;
          const [q, r] = sides(t).reduce((s, e) => (size(...e) > size(...s) ? e : s));
          if (!marked.has(edge(q, r))) { mark(q, r); more = true; }
        }
      }
      this.split((a, b) => (marked.has(edge(a, b)) ? this.between(a, b, 0.5) : null), touched);
    }
    return this;
  }

  /** Adds the point of the skin over the edge from a to b, a share t of the way along it. */
  between(a, b, t) {
    return this.add(mix(this.p[a], this.p[b], t));
  }

  /**
   * Cuts the skin where g(point, normal) = 0, in steps of at most `fine` metres. Where g returns null the skin stays whole.
   * Returns the points along the cut.
   */
  cut(g, fine = 0.03) {
    const value = [];
    const at = (k) => (value[k] === undefined ? (value[k] = g(this.p[k], this.n[k])) : value[k]);
    const crossed = (a, b) => at(a) !== null && at(b) !== null && at(a) * at(b) < 0;
    const worth = ([a, b, c]) => crossed(a, b) || crossed(b, c) || crossed(c, a);
    this.halve((a, b, l) => l > fine && crossed(a, b), worth);
    this.p.forEach((_, k) => at(k));
    const line = new Set(value.flatMap((v, k) => (v !== null && Math.abs(v) < this.snap ? [k] : [])));
    this.split((a, b) => {
      const [va, vb] = [value[a], value[b]];
      if (!crossed(a, b) || Math.abs(va) < this.snap || Math.abs(vb) < this.snap) return null;
      const straight = (t) => g(mix(this.p[a], this.p[b], t), mix(this.n[a], this.n[b], t));
      // first find the place along the straight edge, then correct for the bulge of the skin above it
      let k = this.between(a, b, crossing(straight, va, vb, 0));
      const miss = g(this.p[k], this.n[k]);
      if (miss !== null && Math.abs(miss) > 2e-5 && (va + miss) * (vb + miss) < 0) {
        this.p.pop();
        this.n.pop();
        k = this.between(a, b, crossing(straight, va, vb, -miss));
      }
      value[k] = 0;
      line.add(k);
      return k;
    }, worth);
    return line;
  }

  /** Middle and average normal of a triangle. */
  middle([a, b, c]) {
    const sum = (list) => [0, 1, 2].map((k) => list[a][k] + list[b][k] + list[c][k]);
    return [sum(this.p).map((v) => v / 3), unit(sum(this.n))];
  }

  /** Keeps only the triangles for which test(middle, normal) is true. */
  keep(test) {
    this.t = this.t.filter((t) => test(...this.middle(t)));
    return this;
  }

  /**
   * Makes the parts of one side; `named` holds the zone of every triangle. `styles[zone]` is
   *   { material, depth = 0, wall, wallTint, normals, tint, inward }
   * depth sinks the zone below the skin; where it meets a zone that lies higher, a wall of the material `wall` closes the step,
   * in the colour `wallTint` if that is not the colour of the zone.
   * No material: a hole. `normals` is the formula to take the normals from instead of the skin's own, `tint` a colour [r, g, b]
   * or [r, g, b, opacity] for the points, and an `inward` zone is seen from inside the car.
   * `right` leaves out what only the left side has. Returns [[geometry, material name], ...].
   */
  parts(named, styles, right = false) {
    const bins = new Map();
    const bin = (material) => {
      if (!bins.has(material)) bins.set(material, { position: [], normal: [], color: [], index: [], seen: new Map() });
      return bins.get(material);
    };
    const deep = (name) => styles[name].depth ?? 0;
    const put = (material, name, k, depth, face = null) => {
      const b = bin(material);
      const { normals, inward, wallTint } = styles[name];
      const tint = (face && wallTint) || styles[name].tint;
      const id = `${name},${k},${depth},${face ? face.map((v) => v.toFixed(2)).join() : ''}`;
      if (b.seen.has(id)) return b.seen.get(id);
      const index = b.position.length / 3;
      b.seen.set(id, index);
      const n = this.n[k];
      const plain = right && this.leftOnly.has(k);
      const own = face ?? (plain ? null : this.bent.get(k)) ?? (normals ? unit(slope(normals, this.p[k])) : n);
      const shade = (plain ? null : this.shade.get(k)) ?? 1;
      b.position.push(...this.p[k].map((v, q) => v - n[q] * depth));
      b.normal.push(...(inward && !face ? own.map((v) => -v) : own));
      if (tint) b.color.push(...tint.map((v, i) => (i < 3 ? v * shade : v)));
      return index;
    };
    const edges = new Map();
    this.t.forEach((t, i) => {
      const name = named[i];
      const style = styles[name];
      if (!style) throw new Error(`The skin has a zone "${name}" without a style`);
      const { material, inward } = style;
      const turned = inward ? [t[0], t[2], t[1]] : t;
      if (material) bin(material).index.push(...turned.map((k) => put(material, name, k, deep(name))));
      for (const [a, b] of sides(t)) {
        const key = edge(a, b);
        if (!edges.has(key)) edges.set(key, []);
        edges.get(key).push([a, b, name]);
      }
    });
    for (const [one, two] of edges.values()) {
      if (!two || one[2] === two[2]) continue;
      const [high, low] = deep(one[2]) <= deep(two[2]) ? [one, two] : [two, one];
      const [from, to, { wall, inward }] = [deep(high[2]), deep(low[2]), styles[low[2]]];
      if (to - from < 1e-4 || !wall) continue;
      const [a, b] = inward ? [high[1], high[0]] : high; // seen from the sunken side, or through the hole beside an inner sheet
      const face = unit(cross(minus(this.p[b], this.p[a]), this.n[a]));
      const [a0, b0, a1, b1] = [[a, from], [b, from], [a, to], [b, to]].map(([k, depth]) => put(wall, low[2], k, depth, face));
      bin(wall).index.push(a0, a1, b0, b0, a1, b1);
    }
    return [...bins].map(([material, { position, normal, color, index }]) => {
      const g = new THREE.BufferGeometry();
      const store = (name, list, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
      store('position', position, 3);
      store('normal', normal, 3);
      if (color.length) store('color', color, (color.length * 3) / position.length);
      g.setIndex(index);
      return [g, material];
    });
  }
}

/** The same part on the other side of the vehicle. */
export function mirrored(g) {
  const m = g.clone();
  if (!m.index) m.setIndex([...Array(m.attributes.position.count).keys()]);
  for (const name of ['position', 'normal']) {
    const a = m.attributes[name].array;
    for (let k = 0; k < a.length; k += 3) a[k] = -a[k];
  }
  const i = m.index.array;
  for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]];
  return m;
}
