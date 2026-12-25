// What the things inside a cabin feel like: soft plastic with a grain, leather, cloth, rubber, metal, and seams with their stitches.
//
// All of it fits into one material, and so into one draw call, because every shape has two sets of picture coordinates:
//   - the first place a small picture of slopes, the grain, which repeats every few centimetres;
//   - the second point at one patch of a chart that says how dull, how glossy and how metallic a surface is. The upper part of the same
//     chart holds strips with stitches, which repeat along a seam.
// The colour itself stands in the corners of the shapes, as everywhere in these scripts. Only the seams have theirs on the chart.
//
//   const surfaces = new Surfaces({ dash: { rows: 2, leather: 0x2a2a2b, thread: 0x9a948a } });      the kinds of seams of this vehicle
//   const look = surfaces.material(m, 'interior');                                                 the material with its three pictures
//   surfaces.of('soft', 0x2a2a2b, dashboard, cowl)                                                 shapes with a finish and a colour
//   surfaces.seam('dash', ribbon(points, up))                                                      stitches along a line
//   weld(list)                                                                                     last of all: shares corners again
import { KHRTextureTransform } from '@gltf-transform/extensions';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../lib.mjs';
import { png, slopeToRgb, texture } from './pictures.mjs';
import { vec } from './skin.mjs';

const { cross, minus, unit } = vec;

/**
 * [how dull (1) or glossy (0), how much of a metal, how many times finer the grain is than on the picture, or 0 for none]. On Low there is no sky
 * for metal to reflect and it would turn black, so nothing is all metal.
 */
export const FINISH = {
  soft: [0.78, 0, 1], // foam under a skin with a grain: dashboard, tops of the doors
  hard: [0.62, 0, 1.6], // plain plastic parts
  smooth: [0.5, 0, 0], // switches and knobs
  leather: [0.55, 0, 0.8],
  cloth: [0.95, 0, 2.2], // headlining, pillars, visors
  carpet: [1, 0, 0.55],
  rubber: [0.88, 0, 0],
  gloss: [0.1, 0, 0], // black glass
  lacquer: [0.3, 0, 0], // black panels with a soft shine: a large one that mirrored everything would look blue with sky
  satin: [0.36, 0.55, 0], // brushed or painted metal
  chrome: [0.14, 0.7, 0],
  wood: [0.42, 0, 0],
  paper: [0.9, 0, 0],
  lens: [0.05, 0, 0], // lamps, sunglasses
};

// ---------------------------------------------------------------- grain and weave
/** The grain repeats after `size` metres. */
const GRAIN = { size: 0.064, pixels: 256 };
/** The coordinates of the grain are kept between 0 and 1, for files with small numbers: 1 stands for so many repetitions. */
const SPAN = 256;
/** Slopes are stored in steps of this size, out of 255. Nobody sees that in a grain, and the picture takes a third less room in the file. */
const COARSE = 6;
/** Pebbles of the grain along one side of the picture (each about 1.7 mm), and threads of the weave (2 mm). */
const [PEBBLES, THREADS] = [38, 32];

/** A number between 0 and 1 that looks random, for cell (i, j) of a pattern that repeats after n cells. */
function chance(i, j, n, k) {
  const wrap = (v) => ((v % n) + n) % n;
  const h = Math.sin(wrap(i) * 127.1 + wrap(j) * 311.7 + k * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

/** Turns height(u, v), 0 to 1 or so, into a picture of slopes that repeats. `steep` is what a height of 1 is in pixels. */
function relief(height, steep) {
  const { pixels: n } = GRAIN;
  const h = Float32Array.from({ length: n * n }, (_, k) => height(((k % n) + 0.5) / n, (Math.floor(k / n) + 0.5) / n));
  const at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  const out = new Uint8Array(n * n * 3);
  for (let k = 0; k < n * n; k++) {
    const [x, y] = [k % n, Math.floor(k / n)];
    // the rows of a picture run downwards
    const slope = slopeToRgb(((at(x + 1, y) - at(x - 1, y)) * steep) / 2, ((at(x, y - 1) - at(x, y + 1)) * steep) / 2);
    out.set(slope.map((v) => 128 + Math.round((v - 128) / COARSE) * COARSE), k * 3); // 128 is level
  }
  return png(n, n, 3, out);
}

/**
 * `count` places in a square that repeats, at random but none too close to another. In rows, even in crooked ones, the pebbles would show as a
 * pattern of diamonds from as far away as the other end of a dashboard.
 */
function scattered(count) {
  const apart = 0.78 / Math.sqrt(count);
  const cells = Math.floor(1 / apart);
  const grid = Array.from({ length: cells * cells }, () => []);
  const wrap = (v) => ((v % cells) + cells) % cells;
  const near = (x, y) => { // all places in the cells round one, moved to this side of the edges of the square
    const [i, j] = [Math.floor(x * cells), Math.floor(y * cells)];
    const found = [];
    for (let a = i - 2; a <= i + 2; a++) {
      for (let b = j - 2; b <= j + 2; b++) {
        for (const p of grid[wrap(b) * cells + wrap(a)]) found.push({ ...p, x: p.x + Math.floor(a / cells), y: p.y + Math.floor(b / cells) });
      }
    }
    return found;
  };
  for (let k = 0, made = 0; made < count && k < 60 * count; k++) {
    const [x, y] = [chance(k, 1, 1e6, 1), chance(k, 2, 1e6, 2)];
    if (near(x, y).some((p) => Math.hypot(p.x - x, p.y - y) < apart)) continue;
    grid[Math.floor(y * cells) * cells + Math.floor(x * cells)].push({ x, y, size: 0.85 + 0.35 * chance(k, 3, 1e6, 3), high: chance(k, 4, 1e6, 4) });
    made++;
  }
  return near;
}

/** The grain of leather and of the plastic skins that imitate it: small pebbles of different sizes with creases between them. */
const grain = () => {
  const near = scattered(PEBBLES ** 2);
  return relief((u, v) => {
    let [first, second, high] = [9, 9, 0]; // distances to the two nearest pebbles, in pebbles
    for (const p of near(u, v)) {
      const far = Math.hypot(p.x - u, p.y - v) * PEBBLES * p.size;
      if (far < first) [first, second, high] = [far, first, p.high];
      else if (far < second) second = far;
    }
    const edge = Math.min(1, (second - first) / 0.42);
    return (0.75 + 0.25 * high) * Math.sqrt(1 - (1 - edge) ** 2);
  }, 1.9);
};

/** Cloth: threads that go over and under each other by twos, which gives slanting ribs. */
const weave = () => relief((u, v) => {
  const n = THREADS;
  const [x, y] = [u * n, v * n];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const upright = (((i + j) % 4) + 4) % 4 < 2; // which of the two threads lies on top here
  const [across, along] = upright ? [x - i - 0.5, y - j - 0.5] : [y - j - 0.5, x - i - 0.5];
  const fray = 0.12 * chance(Math.floor(x * 4), Math.floor(y * 4), n * 4, 5);
  return Math.sqrt(1 - (2 * across) ** 2) * (0.8 - 0.8 * along * along) + fray;
}, 1.6);

// ---------------------------------------------------------------- the chart
/** Width of the chart, and of a patch with a finish. Pixels. */
const [WIDE, PATCH] = [256, 16];
/** Length of a stitch with the gap behind it, metres, and how many of them the chart shows. */
const STITCH = { long: 0.0046, count: 12 };
/** Rows of the chart for a seam with one or two rows of stitches, and how wide it is in reality, metres. */
const STRIP = { 1: { pixels: 24, width: 0.0065, rows: [0] }, 2: { pixels: 40, width: 0.0108, rows: [-0.0031, 0.0031] } };
/** Plain leather above and below each strip, pixels: seen from afar neighbours on the chart run into one another. */
const MARGIN = 4;

/** What a place on a seam shows, metres along it and from its middle: whether it is thread, and how bright it is. */
function stitched({ rows }, along, off) {
  const [half, thick] = [STITCH.long * 0.4, 0.00052]; // of the part of a stitch that lies on top
  const s = (along % STITCH.long) - STITCH.long / 2;
  let light = 1;
  for (const row of rows) {
    const b = off - row - 0.00014 * Math.sin((s / half) * 1.5); // the thread lies a little askew
    const d = Math.hypot(Math.max(0, Math.abs(s) - half + thick), b);
    if (d < thick) return { thread: true, light: (0.6 + 0.4 * Math.sqrt(1 - (b / thick) ** 2)) * (1 - 0.35 * (Math.abs(s) / half) ** 4) };
    light *= 1 - 0.5 * Math.max(0, 1 - (d - thick) / 0.0007); // it presses the leather in
    light *= 1 - 0.6 * Math.max(0, 1 - Math.hypot(Math.abs(s) - STITCH.long / 2, b) / 0.0006); // the hole that it comes out of
  }
  if (rows.length > 1) light *= 1 - 0.75 * Math.max(0, 1 - Math.abs(off) / 0.00055); // where the two pieces of leather meet
  return { thread: false, light };
}

/** A picture whose pixels are averaged over a grid inside each. `sample(x, y)` gets places in pixels and returns three numbers. */
function painted(wide, high, sample, sub) {
  const out = new Uint8Array(wide * high * 3);
  for (let k = 0; k < wide * high; k++) {
    const sum = [0, 0, 0];
    for (let i = 0; i < sub * sub; i++) {
      sample((k % wide) + ((i % sub) + 0.5) / sub, Math.floor(k / wide) + (Math.floor(i / sub) + 0.5) / sub).forEach((c, q) => { sum[q] += c / sub ** 2; });
    }
    out.set(sum.map(Math.round), k * 3);
  }
  return png(wide, high, 3, out);
}

const srgb = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Places across a seam, as shares of its width: it is a little hollow, because the thread pulls the leather in. */
const ACROSS = [-0.5, -0.14, 0.14, 0.5];

/**
 * `seams` names the kinds of seams of a vehicle: { name: { rows: 1 or 2, leather, thread } } with ordinary sRGB colours. `finishes` are those that its surfaces
 * may have, if not the usual ones.
 */
export class Surfaces {
  constructor(seams = {}, finishes = FINISH) {
    this.finishes = finishes;
    this.names = Object.keys(finishes);
    let from = 0;
    this.strips = new Map(Object.entries(seams).map(([name, { rows, leather, thread }]) => {
      const strip = { ...STRIP[rows], from: from + MARGIN, leather: new THREE.Color(leather).toArray(), thread: new THREE.Color(thread).toArray() };
      from += strip.pixels + 2 * MARGIN;
      return [name, strip];
    }));
    this.patches = Math.ceil(from / PATCH) * PATCH;
    this.high = 2 ** Math.ceil(Math.log2(this.patches + PATCH * Math.ceil(this.names.length / (WIDE / PATCH)))); // pixels
  }

  /** What the chart has at a pixel: a place on a seam, or the numbers of a finish. */
  at(x, y) {
    for (const strip of this.strips.values()) {
      if (y < strip.from - MARGIN || y >= strip.from + strip.pixels + MARGIN) continue;
      const { thread, light } = stitched(strip, (x / WIDE) * STITCH.count * STITCH.long, ((y - strip.from) / strip.pixels - 0.5) * strip.width);
      return { colour: strip[thread ? 'thread' : 'leather'].map((v) => srgb(v * light)), finish: thread ? [0.7, 0] : FINISH.leather };
    }
    const k = Math.floor((y - this.patches) / PATCH) * (WIDE / PATCH) + Math.floor(x / PATCH);
    return { colour: [255, 255, 255], finish: this.finishes[this.names[k]] ?? FINISH.hard };
  }

  /**
   * The material for everything inside the cabin; `m` is the Model. `cloth` gives it the weave instead of the grain, for a second material if there
   * is enough cloth to be worth one. `vertexColors` is as for Model.material(): 'small' will do if no colour is darker than 0x1b1b1b.
   */
  material(m, name, { cloth = false, vertexColors = 'fine' } = {}) {
    this.pictures ??= { colour: texture(m, 'stitches', painted(WIDE, this.high, (x, y) => this.at(x, y).colour, 4)), finish: this.chart(m, 'finishes') };
    const look = m.material(name, 0xffffff, { metallic: 1, roughness: 1, vertexColors, compact: true })
      .setNormalTexture(cloth ? texture(m, 'weave', weave()) : texture(m, 'grain', grain()))
      .setBaseColorTexture(this.pictures.colour).setMetallicRoughnessTexture(this.pictures.finish);
    look.getBaseColorTextureInfo().setTexCoord(1);
    look.getMetallicRoughnessTextureInfo().setTexCoord(1);
    look.getNormalTextureInfo().setExtension('KHR_texture_transform', m.doc.createExtension(KHRTextureTransform).createTransform().setScale([SPAN, SPAN]));
    return look;
  }

  /** A material for things outside, which need neither grain nor stitches: only the chart that says how each of them shines. */
  plain(m, name) {
    const look = m.material(name, 0xffffff, { metallic: 1, roughness: 1, vertexColors: 'small', compact: true });
    look.setMetallicRoughnessTexture(this.chart(m, `finishes of ${name}`)).getMetallicRoughnessTextureInfo().setTexCoord(1);
    return look;
  }

  /** The finishes as a picture. glTF wants roughness in green and metal in blue. */
  chart(m, name) {
    return texture(m, name, painted(WIDE, this.high, (x, y) => [255, ...this.at(x, y).finish.slice(0, 2).map((v) => 255 * v)], 1));
  }

  /**
   * Shapes with a finish and a colour (null: they have colours already). Every triangle gets the coordinates of the grain from the side it looks to
   * most, true to size; `finer` makes the grain so many times finer than usual. Takes geometries and lists of them, returns a list.
   */
  of(finish, hex, ...shapes) {
    const k = this.names.indexOf(finish);
    if (k < 0) throw new Error(`There is no finish "${finish}"`);
    const patch = [((k % (WIDE / PATCH)) + 0.5) * (PATCH / WIDE), (this.patches + (Math.floor((k * PATCH) / WIDE) + 0.5) * PATCH) / this.high];
    return shapes.flat(Infinity).map((shape) => {
      if (!shape.attributes.normal) shape.computeVertexNormals();
      const g = shape.index ? shape.toNonIndexed() : shape;
      const count = g.attributes.position.count;
      const uv1 = Float32Array.from({ length: count * 2 }, (_, i) => patch[i % 2]);
      if (hex !== null) {
        const c = new THREE.Color(hex).toArray();
        g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => c[i % 3]), 3));
      }
      g.setAttribute('uv', new THREE.BufferAttribute(unfolded(g.attributes.position.array, this.finishes[finish][2] / GRAIN.size), 2));
      g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
      return g;
    });
  }

  /** Stitches of a kind along a ribbon: see ribbon(). Where the strip on the chart begins again, the ribbon gets another line of points. */
  seam(name, rows) {
    const { from, pixels } = this.strips.get(name);
    const shape = { position: [], normal: [], uv: [], uv1: [], color: [], index: [] };
    const n = ACROSS.length;
    const add = (row, u) => {
      row.forEach(({ p, n: up }, i) => {
        shape.position.push(...p);
        shape.normal.push(...up);
        shape.uv.push(0, 0);
        shape.uv1.push(u, (from + pixels * (0.5 + ACROSS[i])) / this.high);
        shape.color.push(1, 1, 1);
      });
      return shape.position.length / 3 - n;
    };
    const between = (a, b, t) => a.map((q, i) => ({ p: q.p.map((v, k) => v + (b[i].p[k] - v) * t), n: unit(q.n.map((v, k) => v + (b[i].n[k] - v) * t)) }));
    const quads = (a, b) => { for (let i = 1; i < n; i++) shape.index.push(a + i - 1, b + i - 1, a + i, a + i, b + i - 1, b + i); };
    let [last, along] = [add(rows[0], 0), 0]; // number of the last line of points, and how much of the strip has been shown
    for (let k = 1; k < rows.length; k++) {
      let [row, left] = [rows[k - 1], Math.hypot(...minus(rows[k][1].p, rows[k - 1][1].p)) / (STITCH.count * STITCH.long)];
      while (along + left > 1) {
        row = between(row, rows[k], (1 - along) / left);
        quads(last, add(row, 1));
        last = add(row, 0);
        [along, left] = [0, along + left - 1];
      }
      along += left;
      const next = add(rows[k], along);
      quads(last, next);
      last = next;
    }
    const g = new THREE.BufferGeometry().setIndex(shape.index);
    for (const [key, size] of [['position', 3], ['normal', 3], ['uv', 2], ['uv1', 2], ['color', 3]]) {
      g.setAttribute(key, new THREE.BufferAttribute(new Float32Array(shape[key]), size));
    }
    return g;
  }

  /** How wide the seams of a kind are, metres. */
  width(name) {
    return this.strips.get(name).width;
  }
}

/**
 * Picture coordinates of loose triangles, each laid flat along the axis that it looks along most. `scale` is repetitions per metre. Without a grain they are
 * all exactly 0: any other number is blurred a little on its way through the graphics card, and what should be smooth would sparkle.
 */
function unfolded(p, scale) {
  const uv = new Float32Array((p.length / 3) * 2);
  if (!scale) return uv;
  for (let t = 0; t < p.length; t += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => [p[t + k], p[t + k + 1], p[t + k + 2]]);
    const look = cross(minus(b, a), minus(c, a)).map(Math.abs);
    const [i, j] = [[2, 1], [0, 2], [0, 1]][look.indexOf(Math.max(...look))];
    [a, b, c].forEach((q, k) => uv.set([(q[i] * scale) / SPAN + 0.5, (q[j] * scale) / SPAN + 0.5], (t / 9) * 6 + k * 2));
  }
  return uv;
}

/**
 * The ribbon for a seam that runs over a surface along `path`. `up` is the way the surface faces: one direction for all points, or one for each. The
 * ribbon lies `off` metres above the points, `width` metres wide. For a surface that is bent across the seam use `on(point)`, which
 * returns { p, n }: the nearest place on the surface and the way it faces there.
 */
export function ribbon(path, up, width, { off = 0.0004, on = null, closed = false } = {}) {
  const last = path.length - 1;
  return path.map((p, k) => {
    const n = unit(Array.isArray(up[0]) ? up[k] : up);
    const [before, after] = closed ? [path[k ? k - 1 : last - 1], path[k === last ? 1 : k + 1]] : [path[Math.max(0, k - 1)], path[Math.min(last, k + 1)]];
    const side = unit(cross(n, minus(after, before)));
    return ACROSS.map((t) => {
      const flat = p.map((v, i) => v + side[i] * t * width);
      const spot = on ? on(flat) : { p: flat, n };
      const tip = Math.abs(t) < 0.3 ? -0.3 * Math.sign(t) : 0; // hollow in the middle; at its edges it looks like the surface below
      return { p: spot.p.map((v, i) => v + spot.n[i] * off), n: unit(spot.n.map((v, i) => v + tip * side[i])) };
    });
  });
}

/** Shares corners between triangles where place, direction, colour and picture agree. */
export const weld = (list) => list.map((g) => mergeVertices(g, 1e-5));
