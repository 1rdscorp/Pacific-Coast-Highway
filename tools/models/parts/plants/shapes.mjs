// Builds plants from a few triangles: flat "cards" with leaves painted on them round a dark solid core.
// Card normals point away from the middle of the plant instead of straight out of the card, so a bush
// is lit like one soft rounded mass and never shows a black or glowing side.
import { THREE } from '../../lib.mjs';
import { mix } from './picture.mjs';

const { PI, sin, cos, hypot } = Math;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => add(a, b, -1);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => {
  const l = hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Collects triangles. `picture` size turns pixel boxes into texture coordinates (v runs down, as in glTF). */
export class Shape {
  constructor(picture) {
    this.picture = picture;
    this.position = [];
    this.normal = [];
    this.uv = [];
    this.color = [];
    /** 1 for the corners of petals, which keep their colour in the game. */
    this.petal = [];
    this.index = [];
    /** What is added while this is 1 is petals. */
    this.petals = 0;
  }

  /** `shade` darkens a vertex, 0 to 1: the inside and foot of a plant see less sky. */
  vertex(p, n, [px, py], shade = 1) {
    this.position.push(...p);
    this.normal.push(...unit(n));
    this.uv.push(px / this.picture.width, py / this.picture.height);
    this.color.push(shade, shade, shade);
    this.petal.push(this.petals);
    return this.position.length / 3 - 1;
  }

  /**
   * A leafy rectangle. `right` and `up` run from its middle to its edges. `normalAt(p)` and `shadeAt(p)`
   * give the lighting at each corner. The painted box is turned with `up`.
   */
  card(centre, right, up, box, normalAt, shadeAt = () => 1) {
    const inset = 0.75; // pixels, so neighbouring pictures do not bleed in
    const corner = (a, b) => {
      const p = add(add(centre, right, a), up, b);
      return this.vertex(p, normalAt(p), [box.x + mix(inset, box.w - inset, (a + 1) / 2), box.y + mix(inset, box.h - inset, (1 - b) / 2)], shadeAt(p));
    };
    const [a, b, c, d] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    this.index.push(a, b, c, a, c, d);
  }

  /**
   * A twig: a picture that stands on `foot` and points along `axis`, folded along its middle like a half-open book, so that it never vanishes when it is seen from its edge.
   * `side` is square to the axis; `fold` is how far the middle stands out from the edges, as a share of the width.
   */
  twig(foot, axis, side, length, width, box, normalAt, shadeAt = () => 1, fold = 0.22) {
    const inset = 0.75;
    const out = unit(cross(axis, side));
    const [left, right, bottom, top] = [box.x + inset, box.x + box.w - inset, box.y + box.h - inset, box.y + inset];
    const corner = (a, up) => {
      const p = add(add(add(foot, axis, up ? length : 0), side, (a * width) / 2), out, (Math.abs(a) - 0.5) * -fold * width);
      return this.vertex(p, normalAt(p), [mix(left, right, (a + 1) / 2), up ? top : bottom], shadeAt(p));
    };
    const [a, b, c, d, e, f] = [corner(-1, 0), corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1), corner(-1, 1)];
    this.index.push(a, b, e, a, e, f, b, c, d, b, d, e);
  }

  /** A tapering, bending limb through `points` [[x, y, z, radius], ...]. */
  limb(points, sides, box, shade = 1) {
    let previous = null;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      const axis = unit(sub(b.slice(0, 3), a.slice(0, 3)));
      const u = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const v = cross(axis, u);
      const ring = [];
      for (let k = 0; k <= sides; k++) {
        const t = (k / sides) * 2 * PI;
        const n = add(u.map((q) => q * cos(t)), v, sin(t));
        const up = i / (points.length - 1);
        ring.push(this.vertex(add(p.slice(0, 3), n, p[3]), n, [box.x + 1 + (box.w - 2) * (k / sides), box.y + (box.h - 2) * (1 - up) + 1], shade));
      }
      if (previous) for (let k = 0; k < sides; k++) this.index.push(previous[k], previous[k + 1], ring[k + 1], previous[k], ring[k + 1], ring[k]);
      previous = ring;
    });
  }

  /** Petals only, or everything but petals. */
  geometry(petals = 0) {
    const g = new THREE.BufferGeometry();
    const index = this.index.filter((v) => this.petal[v] === petals);
    const number = new Map();
    for (const v of index) if (!number.has(v)) number.set(v, number.size);
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
      g.setAttribute(name, new THREE.BufferAttribute(Float32Array.from([...number.keys()].flatMap((v) => this[name].slice(v * size, v * size + size))), size));
    }
    g.setIndex(index.map((v) => number.get(v)));
    return g;
  }
}

/**
 * Leaf cards spread evenly over a rounded lump.
 * `plant` holds normalAt and shadeAt for the whole plant; `own` mixes in the roundness of this lump, so
 * a tree shows light tops and dark undersides all over its crown.
 */
export function lump(shape, rnd, { centre, radius, cards, size, floor = -0.25, tilt = 0.7, droop = 0, own = 0.25 }, boxes, plant) {
  const light = {
    normalAt: (p) => add(plant.normalAt(p).map((v) => v * (1 - own)), unit(sub(p, centre).map((v, k) => v / radius[k])), own),
    shadeAt: (p) => plant.shadeAt(p) * mix(1, mix(0.5, 1.08, Math.min(1, Math.max(0, (p[1] - centre[1]) / radius[1] * 0.5 + 0.55))), own),
  };
  const spin = rnd() * 2 * PI;
  for (let k = 0; k < cards; k++) {
    // a spiral from the crown down spreads points evenly over a ball
    const y = 1 - ((k + 0.5) / cards) * (1 - floor);
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = spin + k * 2.39996;
    const out = [cos(a) * ring, y, sin(a) * ring];
    const at = [0, 1, 2].map((q) => centre[q] + out[q] * radius[q] * mix(0.62, 0.84, rnd()));
    // lean each card a random way so no two line up
    const face = unit(add(out, [rnd() - 0.5, (rnd() - 0.5) * 0.6, rnd() - 0.5], tilt));
    let up = Math.abs(face[1]) > 0.75 ? unit([out[0] + 0.01, 0, out[2]]) : [0, 1, 0];
    const right = unit(cross(up, face));
    up = unit(add(cross(face, right), [0, -droop, 0]));
    const s = (size * mix(0.82, 1.18, rnd())) / 2;
    shape.card(at, right.map((v) => v * s * (rnd() < 0.5 ? -1 : 1)), up.map((v) => v * s), pick(boxes.leaves, rnd), light.normalAt, light.shadeAt);
  }
}

export const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

/**
 * Lumps [x, y, z, radius x, y, z, cards] spread unevenly over an egg-shaped crown. `from` and `to` cut off
 * the bottom and top of the egg (-1 to 1); `lumpSize` is [across, up].
 */
export function crown(rnd, count, { centre, radius, lumpSize, cards, from = -1, to = 1 }) {
  const turn = rnd() * 2 * PI;
  return Array.from({ length: count }, (_, k) => {
    const y = mix(to, from, (k + 0.5) / count) + (rnd() - 0.5) * 0.25;
    const ring = Math.sqrt(Math.max(0.04, 1 - y * y));
    const a = turn + k * 2.39996 + (rnd() - 0.5) * 0.7;
    const reach = mix(0.72, 1.08, rnd());
    const s = mix(0.8, 1.2, rnd());
    return [
      centre[0] + cos(a) * ring * radius[0] * reach, centre[1] + y * radius[1], centre[2] + sin(a) * ring * radius[2] * reach,
      lumpSize[0] * s, lumpSize[1] * mix(0.85, 1.15, rnd()), lumpSize[0] * s, cards,
    ];
  });
}

/** Light for a plant whose middle is at `middle`: normals point outwards and a little up. */
export function softLight(middle, { up = 0.45, foot = 0.55, height, reach }) {
  return {
    normalAt: (p) => add(unit(sub(p, middle)), [0, 1, 0], up),
    shadeAt: (p) => {
      const h = Math.min(1, Math.max(0, p[1] / height));
      const out = Math.min(1, hypot(p[0] - middle[0], p[2] - middle[2]) / reach);
      return mix(foot, 1, Math.min(1, h * 0.8 + out * 0.35));
    },
  };
}

/**
 * Twigs all over a rounded lump. They stand in it with their feet and grow up along its surface, leaning outwards, so that whoever looks at the bush sees their flat side.
 * `pick` gives the picture of one: { box, long, wide }, metres. `up` is how much twigs grow upwards rather than outwards, `wild` how far each goes its own way.
 */
export function twigs(shape, rnd, { centre, radius, count, floor = -0.2, up = 1, wild = 0.3, reach = 1, own = 0.25 }, pick, plant) {
  const light = {
    normalAt: (p) => add(plant.normalAt(p).map((v) => v * (1 - own)), unit(sub(p, centre).map((v, k) => v / radius[k])), own),
    shadeAt: (p) => plant.shadeAt(p),
  };
  const spin = rnd() * 2 * PI;
  for (let k = 0; k < count; k++) {
    const y = 1 - ((k + 0.5) / count) * (1 - floor);
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = spin + k * 2.39996;
    const out = [cos(a) * ring, y, sin(a) * ring];
    const { box, long, wide } = pick(k);
    const size = mix(0.82, 1.18, rnd());
    const axis = unit(add(add(out, [0, 1, 0], up), [rnd() - 0.5, (rnd() - 0.5) * 0.5, rnd() - 0.5], wild * 2));
    const tip = [0, 1, 2].map((q) => centre[q] + out[q] * radius[q] * reach * mix(0.9, 1.1, rnd()));
    // on top of the bush twigs stand any way round, on its sides they face outwards, give or take
    const flat = unit(cross([cos(a) + 1e-3, 0, sin(a)], axis));
    const roll = (rnd() - 0.5) * PI * mix(0.42, 1, Math.min(1, Math.max(0, (y - 0.45) / 0.4)));
    const side = unit(add(flat.map((v) => v * cos(roll)), cross(axis, flat), sin(roll)));
    shape.twig(add(tip, axis, -long * size), axis, side, long * size, wide * size * (rnd() < 0.5 ? -1 : 1), box, light.normalAt, light.shadeAt);
  }
}

/** Far-away stand-in: photographs of the plant on two crossed cards and one lying flat for views from above. */
export function billboard(shape, { width, bottom, top, flat }, { front, side, above }) {
  const mid = (bottom + top) / 2;
  const half = (top - bottom) / 2;
  const w = width / 2;
  const round = (p) => [p[0], half * 0.9, p[2]];
  const shade = (p) => (p[1] < mid ? 0.8 : 1);
  shape.card([0, mid, 0], [w, 0, 0], [0, half, 0], front, (p) => [p[0], half * 0.9, w * 0.35], shade);
  shape.card([0, mid, 0], [0, 0, -w], [0, half, 0], side, (p) => [w * 0.35, half * 0.9, p[2]], shade);
  if (above) shape.card([0, mix(bottom, top, flat), 0], [w, 0, 0], [0, 0, -w], above, round);
}
